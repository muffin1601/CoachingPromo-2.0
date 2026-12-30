import React, { useEffect, useState } from "react";
import "../styles/PreviewModal.css";
import { X, Download, Eye } from "lucide-react";
import { renderDesign } from "../utils/designCanvas";
import { VIEW_HEIGHT, VIEW_WIDTH } from "../utils/designRules.mjs";
import useEscape from "../utils/useEscape";

// Mounted only while open, so it always shows the current design.
const PreviewModal = ({ artwork, labels, design, details, onClose, onDownload }) => {
  const [views, setViews] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const dialogRef = useEscape(onClose);

  useEffect(() => {
    let current = true;
    setFailed(false);
    setViews(null);
    renderDesign({ ...artwork, design }).then(
      (result) => { if (current) setViews(result); },
      (error) => { console.error("Preview failed:", error); if (current) setFailed(true); }
    );
    return () => { current = false; };
  }, [artwork, design, attempt]);

  const missing = (views || []).flatMap((view, index) => (view.missing ? [labels[index]] : []));

  return (
    <div className="preview-overlay">
      <div ref={dialogRef} className="preview-modal" role="dialog" aria-modal="true" aria-labelledby="preview-title">

        <button
          type="button"
          className="preview-close-btn"
          onClick={onClose}
          aria-label="Close preview"
          autoFocus
        >
          <X size={22} />
        </button>

        <h2 id="preview-title" className="preview-title">
          <Eye className="icon" /> Preview Design
        </h2>

        <button
          type="button"
          className="download-btn"
          onClick={onDownload}
          aria-label="Download design"
        >
          <Download className="icon" /> Download Design
        </button>

        {failed && (
          <div role="alert">
            <p>We could not create the preview. Please check your connection.</p>
            <button type="button" className="download-btn" onClick={() => setAttempt(attempt + 1)}>Try again</button>
          </div>
        )}
        {!failed && !views && <p role="status">Loading preview…</p>}

        {!failed && missing.length > 0 && (
          <div role="alert">
            <p>The product photo for {missing.join(", ")} could not be loaded, so only your own text and images are shown there.</p>
            <button type="button" className="download-btn" onClick={() => setAttempt(attempt + 1)}>Try again</button>
          </div>
        )}

        {!failed && views && (
          <div className="preview-grid">
            {views.map(({ image, missing: noPhoto }, idx) => (
              <div key={idx} className="preview-card">
                <img
                  src={image}
                  width={VIEW_WIDTH}
                  height={VIEW_HEIGHT}
                  className="preview-canvas"
                  alt={`Your design, ${labels[idx].toLowerCase()}`}
                />
                <p className="preview-label">{labels[idx]}{noPhoto && " (product photo missing)"}</p>
              </div>
            ))}
          </div>
        )}

        {details.length > 0 && (
          <dl className="preview-details" aria-label="Your order details">
            {details.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
        )}
      </div>
    </div>
  );
};

export default PreviewModal;
