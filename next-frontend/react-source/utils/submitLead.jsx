import axios from "axios";

const apiPath = process.env.NEXT_PUBLIC_API_PATH || "/api";

// Labels for extra answers some forms collect (e.g. the chatbot), so they reach
// the sales team as readable notes rather than being dropped.
const EXTRA_FIELDS = [
  ["requirement", "Requirement"], ["productType", "Product"], ["quantity", "Quantity"],
  ["budgetRange", "Budget"], ["branding", "Branding"], ["targetDate", "Required by"],
];

// Every website lead goes through here.
// 1. It is saved to CoachingPromo's database (Admin → Enquiries), and the sales
//    team is emailed from there.
// 2. It is sent to the central CRM (source "CoachingPromo") — also when step 1
//    has a server outage. The form only reports failure when neither stored it.
// Pass `notify: false` when the caller sends its own email (e.g. with a PDF).
export async function submitLead(data, { notify = true } = {}) {
  const phone = String(data.phone || data.mobile || "").trim();
  const email = String(data.email || "").trim();
  const extras = EXTRA_FIELDS.filter(([key]) => data[key]).map(([key, label]) => `${label}: ${data[key]}`);
  const message = [data.message, ...extras].filter(Boolean).join("\n");
  const name = String(data.name || "").trim() || String(data.companyname || "").trim() || `${data.source || "Website"} visitor`;

  const source = data.source || "Website";
  let saved = null;
  let saveError = null;
  try {
    const { data: result } = await axios.post(`${apiPath}/leads`, {
      name, email, mobile: phone,
      companyname: data.companyname || "",
      location: data.location || "",
      message,
      productInterest: data.productInterest || data.requirement || data.productType || data.source || "Website enquiry",
      source,
      items: data.items,
      notify,
    });
    saved = result;
  } catch (error) {
    saveError = error;
  }
  // A validation error from our own backend is the visitor's to fix: show it and send nothing.
  const status = saveError?.response?.status;
  if (saveError && status && status < 500 && status !== 429) throw saveError;

  // The central CRM receives every lead, including when our own backend is down.
  const crmPayload = {
    name, email, phone, companyname: data.companyname || "", location: data.location || "", message, source,
    formName: source,
    productName: data.productInterest || data.productType || undefined,
    quantity: data.quantity || undefined,
    pageUrl: typeof window !== "undefined" ? window.location.href : undefined,
    externalId: saved?.lead?._id ? `lead-${saved.lead._id}` : undefined,
  };
  let crmOk = false;
  try {
    const res = await axios.post("/api/crm", crmPayload, { headers: { "Content-Type": "application/json" } });
    crmOk = res.status >= 200 && res.status < 300;
  } catch (error) {
    console.error("CRM lead submission failed", error?.response?.status ?? error?.message);
  }
  // Only fail the form if the lead reached neither our database nor the CRM.
  if (saveError && !crmOk) throw saveError;
}

export const leadErrorMessage = (error) => error?.response?.data?.message || "Something went wrong. Please try again, or call us on +91 87507 08222.";
