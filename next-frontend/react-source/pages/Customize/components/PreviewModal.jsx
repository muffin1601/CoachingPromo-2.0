import React, { useEffect, useRef, useState } from "react";
import { submitLead } from "../../../utils/submitLead";
import { fabric } from "fabric";
import jsPDF from "jspdf";
import "../styles/PreviewModal.css";
import { toast } from "react-toastify";
import SubmitForm from "./SubmitForm";
import { X, Download, Eye } from "lucide-react";

const PreviewModal = ({ isOpen, onClose, viewStates, globalPartColors = {} }) => {
  const canvasRefs = useRef([React.createRef(), React.createRef(), React.createRef(), React.createRef()]);
  const fabricCanvasRefs = useRef([null, null, null, null]);
  const [showForm, setShowForm] = useState(false);
  const [companyname, setCompanyName] = useState("");
  const [phone, setPhoneNumber] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [sizes] = useState({});

  const applyGlobalColorsToCanvas = (canvas, colors) => {
    if (!canvas) return;
    const applyColor = (obj) => {
      if (obj.customPart && colors[obj.customPart] && obj.isPartOfGroup) {
        obj.set("fill", colors[obj.customPart]);
        obj.dirty = true;
        obj.setCoords();
      }
      if (obj._objects) obj._objects.forEach(applyColor);
    };
    canvas.getObjects().forEach(applyColor);
    canvas.requestRenderAll();
  };

  useEffect(() => {
    if (!isOpen) return;

    canvasRefs.current.forEach((ref, index) => {
      const canvasEl = ref?.current;
      const state = viewStates[index];
      if (!canvasEl || !state) return;

      if (fabricCanvasRefs.current[index]) fabricCanvasRefs.current[index].dispose();

      const canvas = new fabric.StaticCanvas(canvasEl, { width: 300, height: 300 });
      fabricCanvasRefs.current[index] = canvas;

      canvas.loadFromJSON(state, () => {
        applyGlobalColorsToCanvas(canvas, globalPartColors);

        if (state.backgroundImageUrl) {
          fabric.Image.fromURL(state.backgroundImageUrl, (img) => {
            img.set({
              originX: "left",
              originY: "top",
              left: 0,
              top: 0,
              scaleX: canvas.width / img.width,
              scaleY: canvas.height / img.height,
              selectable: false,
              evented: false,
            });
            canvas.setBackgroundImage(img, () => {
              canvas.renderAll();
              scaleObjects(canvas);
            });
          });
        } else {
          canvas.renderAll();
          scaleObjects(canvas);
        }
      });
    });

    return () => {
      fabricCanvasRefs.current.forEach((canvas) => canvas?.dispose());
      fabricCanvasRefs.current = [null, null, null, null];
    };
  }, [isOpen, viewStates, globalPartColors]);

  const scaleObjects = (canvas) => {
    const objects = canvas.getObjects();
    if (!objects.length) return;

    const bounds = objects.reduce(
      (acc, obj) => {
        const { left, top, width, height } = obj.getBoundingRect(true);
        acc.minX = Math.min(acc.minX, left);
        acc.minY = Math.min(acc.minY, top);
        acc.maxX = Math.max(acc.maxX, left + width);
        acc.maxY = Math.max(acc.maxY, top + height);
        return acc;
      },
      { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
    );

    const contentWidth = bounds.maxX - bounds.minX;
    const contentHeight = bounds.maxY - bounds.minY;
    const scale = Math.min(canvas.width / contentWidth, canvas.height / contentHeight);

    objects.forEach((obj) => {
      obj.scaleX *= scale;
      obj.scaleY *= scale;
      obj.left = (obj.left - bounds.minX) * scale;
      obj.top = (obj.top - bounds.minY) * scale;
      obj.setCoords();
    });

    canvas.renderAll();
  };

  /* ---------------- PDF LOGIC (UNCHANGED) ---------------- */
  const generatePDF = async () => {
    if (!phone.trim()) {
      toast.error("Please fill in all required fields.");
      return;
    }

    setLoading(true);

    const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    const imageWidth = 90;
    const imageHeight = 130;

    const positions = [
      { x: 10, y: 10 },
      { x: 110, y: 10 },
      { x: 10, y: 150 },
      { x: 110, y: 150 }
    ];

    try {
      for (let i = 0; i < viewStates.length; i++) {
        const state = viewStates[i];
        if (!state) continue;

        const tempCanvasEl = document.createElement("canvas");
        tempCanvasEl.width = 900;
        tempCanvasEl.height = 900;
        const tempCanvas = new fabric.StaticCanvas(tempCanvasEl);

        await new Promise((resolve, reject) => {
          tempCanvas.loadFromJSON(state, () => {
            applyGlobalColorsToCanvas(tempCanvas, globalPartColors);

            const render = () => {
              tempCanvas.renderAll();
              const dataUrl = tempCanvas.toDataURL({ format: "png", multiplier: 2 });
              const pos = positions[i] || { x: 10, y: 10 };
              pdf.addImage(dataUrl, "PNG", pos.x, pos.y, imageWidth, imageHeight);
              resolve();
            };

            if (state.backgroundImageUrl) {
              fabric.Image.fromURL(state.backgroundImageUrl, (img) => {
                img.set({
                  originX: "left",
                  originY: "top",
                  left: 0,
                  top: 0,
                  scaleX: tempCanvas.width / img.width,
                  scaleY: tempCanvas.height / img.height,
                  selectable: false,
                  evented: false,
                });
                tempCanvas.setBackgroundImage(img, render);
              });
            } else {
              render();
            }
          });

          setTimeout(() => reject(new Error("Timeout rendering canvas")), 5000);
        });
      }

      const blob = pdf.output("blob");
      const file = new File([blob], "customized-design.pdf", { type: "application/pdf" });
      pdf.save("customized-design.pdf");

      if (phone !== "9990590321") {
        const formData = new FormData();
        formData.append("pdf", file);
        formData.append("companyname", companyname);
        formData.append("phone", phone);
        formData.append("message", message);
        formData.append("sizes", JSON.stringify(sizes || {}));

        // Save the lead first; the PDF email below is the sales notification.

        const sizeSummary = Object.entries(sizes || {}).filter(([, qty]) => qty > 0).map(([size, qty]) => `${size}: ${qty}`).join(", ");

        await submitLead({ companyname, phone, message: [message, sizeSummary && `Sizes: ${sizeSummary}`, "Design PDF downloaded by the customer."].filter(Boolean).join("\n"), productInterest: "Custom design", source: "Design customiser" }, { notify: false });

        const emailResponse = await fetch(`${process.env.NEXT_PUBLIC_API_PATH || "/api"}/send-email`, { method: "POST", body: formData });

        if (!emailResponse.ok) console.error("Design email failed:", emailResponse.status);
      }

      toast.success("PDF downloaded successfully!");
      setShowForm(false);
    } catch (error) {
      console.error("PDF generation failed:", error);
      toast.error("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  /* ---------------- RENDER UI ---------------- */
  if (!isOpen) return null;

  const labels = ["Front View", "Back View", "Left View", "Right View"];

  return (
    <div className="preview-overlay">

      <div className="preview-modal">

        <button
          className="preview-close-btn"
          onClick={onClose}
          aria-label="Close preview"
        >
          <X size={22} />
        </button>

        <h2 className="preview-title">
          <Eye className="icon" /> Preview Design
        </h2>

        <button
          className="download-btn"
          onClick={() => setShowForm(true)}
          aria-label="Download design"
        >
          <Download className="icon" /> Download Design
        </button>

        <div className="preview-grid">
          {canvasRefs.current.map((ref, idx) => (
            <div key={idx} className="preview-card">
              <canvas
                ref={ref}
                width={200}
                height={200}
                className="preview-canvas"
                aria-label={`Preview view ${labels[idx]}`}
              />
              <p className="preview-label">{labels[idx]}</p>
            </div>
          ))}
        </div>
      </div>

      {showForm && (
        <SubmitForm
          onSubmit={generatePDF}
          onCancel={() => setShowForm(false)}
          loading={loading}
          companyname={companyname}
          setCompanyName={setCompanyName}
          phone={phone}
          setPhoneNumber={setPhoneNumber}
          message={message}
          setMessage={setMessage}
        />
      )}
    </div>
  );
};

export default PreviewModal;
