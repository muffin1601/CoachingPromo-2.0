import React, { useEffect, useRef, useState } from "react";
import jsPDF from "jspdf";
import { toast } from "react-toastify";
import { newIdempotencyKey } from "../../../utils/enquiryApi";
import { submitLead, leadErrorMessage } from "../../../utils/submitLead";
import { renderDesign, renderDetails } from "../utils/designCanvas";
import { VIEW_HEIGHT, VIEW_WIDTH, designNotes, orderQuantity, sizeSummary } from "../utils/designRules.mjs";
import SubmitForm from "./SubmitForm";

const PHONE = "+91 87507 08222";

const buildPDF = (views, labels, details) => {
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const width = 90;
  pdf.setFontSize(11);
  views.forEach(({ image, missing }, i) => {
    const x = i % 2 ? 110 : 10;
    const y = i < 2 ? 10 : 150;
    const height = (width * VIEW_HEIGHT) / VIEW_WIDTH;
    pdf.addImage(image, "JPEG", x, y, width, height);
    pdf.text(missing ? `${labels[i]} (product photo missing)` : labels[i], x + width / 2, y + height + 7, { align: "center" });
  });
  if (details.length) {
    const { image, ratio } = renderDetails(details);
    pdf.addPage();
    pdf.setFontSize(16);
    pdf.text("Order details", 10, 18);
    pdf.addImage(image, "JPEG", 10, 26, 190, 190 * ratio);
  }
  return pdf;
};

// Returns the server's answer: 0 when there was none.
const sendDesign = async (formData) => {
  try {
    const response = await fetch(`${process.env.NEXT_PUBLIC_API_PATH || "/api"}/send-email`, { method: "POST", body: formData, signal: AbortSignal.timeout(60000) });
    if (!response.ok) console.error("Design was not accepted:", response.status);
    return response.status;
  } catch (error) {
    console.error("Design could not be sent:", error.message);
    return 0;
  }
};

// Contact form that downloads the design PDF, saves the enquiry and sends the
// PDF to the sales team. Used by both the Save panel and the preview.
// `doneRef` remembers what already succeeded, even if the form is closed, so
// trying again only repeats the rest. The ids in it let the server recognise a
// repeated request, also when its first answer got lost.
const DownloadForm = ({ isGarment, artwork, labels, design, order, setOrder, productName, colorLabels, details, doneRef, onClose }) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [missing, setMissing] = useState("");
  const busyRef = useRef(false);
  const { companyname, phone, message, sizes, material, printType } = order;
  const setField = (field) => (value) => setOrder((current) => ({ ...current, [field]: value }));

  // Leaving now could lose the enquiry: let the browser ask first.
  useEffect(() => {
    if (!loading) return undefined;
    const warn = (event) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [loading]);

  const createPDF = async () => {
    const done = doneRef.current;
    const detailsKey = JSON.stringify(details);
    if (done.design === design && done.detailsKey === detailsKey) return true;
    const views = await renderDesign({ ...artwork, design });
    const lost = views.flatMap((view, index) => (view.missing ? [labels[index]] : [])).join(", ");
    if (lost && lost !== missing) {
      setMissing(lost);
      setError(`The product photo for ${lost} could not be loaded. Close this form and try again later, or continue without the photo: your own text and images are still included.`);
      return false;
    }
    const pdf = buildPDF(views, labels, details);
    await pdf.save("customized-design.pdf", { returnPromise: true });
    Object.assign(done, { design, detailsKey, pdf: pdf.output("blob"), lost, sendId: null });
    return true;
  };

  const sendEnquiry = async () => {
    const done = doneRef.current;
    const notes = [designNotes({ message, material, printType, colors: design.colors, colorLabels }), done.lost && `Product photo missing in the PDF: ${done.lost}`].filter(Boolean).join("\n");
    const sizeText = sizeSummary(sizes);
    const quantity = orderQuantity(order);
    const lead = { companyname, phone, message: [notes, sizeText && `Sizes: ${sizeText}`, "Design PDF downloaded by the customer."].filter(Boolean).join("\n"), productInterest: productName, quantity: quantity || undefined, source: "Design customiser" };

    // Save the lead first; the PDF email below is the sales notification.
    const leadKey = JSON.stringify(lead);
    if (done.lead !== leadKey) Object.assign(done, { lead: leadKey, leadId: newIdempotencyKey(), leadSaved: false, sendId: null });
    if (!done.sendId) done.sendId = newIdempotencyKey();
    let leadError = null;
    if (!done.leadSaved) {
      try {
        await submitLead(lead, { notify: false, key: done.leadId });
        done.leadSaved = true;
      } catch (err) {
        leadError = err;
      }
    }
    const status = leadError?.response?.status;
    if (status >= 400 && status < 500 && status !== 429) return leadErrorMessage(leadError);

    const formData = new FormData();
    formData.append("pdf", new File([done.pdf], "customized-design.pdf", { type: "application/pdf" }));
    formData.append("submission", done.sendId);
    formData.append("lead", done.leadId);
    formData.append("companyname", companyname);
    formData.append("phone", phone);
    formData.append("product", productName);
    if (quantity) formData.append("quantity", String(quantity));
    formData.append("message", notes);
    formData.append("sizes", JSON.stringify(sizes));
    const answer = await sendDesign(formData);
    if (answer >= 200 && answer < 300) return "";

    if (!done.leadSaved) return `Your PDF was downloaded, but your enquiry did not reach us. Please check your connection and try again, or call us on ${PHONE}.`;
    const why = answer === 429 ? "Too many designs were sent in a short time. Please try again in a few minutes" : answer === 400 || answer === 413 ? "Our server could not accept the design file. Please try a smaller image" : "Please try again";
    return `Your PDF was downloaded and we have your details, but the design did not reach us. ${why}, or send us the PDF on WhatsApp at ${PHONE}.`;
  };

  const submit = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setLoading(true);
    setError("");
    try {
      let created = false;
      try {
        created = await createPDF();
      } catch (err) {
        console.error("PDF generation failed:", err);
        setError("We could not create your PDF. Please check your connection and try again.");
      }
      if (!created) return;
      const problem = await sendEnquiry();
      if (problem) { setError(problem); return; }
      doneRef.current = {};
      toast.success("Your PDF is downloaded and your design has reached our team. We will contact you soon.");
      onClose();
    } finally {
      busyRef.current = false;
      setLoading(false);
    }
  };

  return (
    <SubmitForm
      onSubmit={submit}
      onCancel={onClose}
      loading={loading}
      error={error}
      submitLabel={missing && error ? "Continue without the photo" : undefined}
      companyname={companyname}
      setCompanyName={setField("companyname")}
      phone={phone}
      setPhoneNumber={setField("phone")}
      message={message}
      setMessage={setField("message")}
      quantity={order.quantity}
      setQuantity={isGarment ? undefined : setField("quantity")}
    />
  );
};

export default DownloadForm;
