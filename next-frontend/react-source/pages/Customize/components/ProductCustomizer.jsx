import React from "react";
import "../styles/ProductCustomizer.css";

// The fabric canvas itself is created inside `stageRef` by useDesign.
const ProductCustomizer = ({ stageRef, status, onRetry, onDropFile, onKeyDown }) => (
  <div
    className="design-stage-wrap"
    onDragOver={(e) => e.preventDefault()}
    onDrop={(e) => {
      e.preventDefault();
      if (e.dataTransfer.files.length) onDropFile(e.dataTransfer.files[0]);
    }}
  >
    <div
      ref={stageRef}
      className="design-stage"
      role="application"
      tabIndex={0}
      aria-label="Your design"
      aria-describedby="design-stage-help"
      onKeyDown={onKeyDown}
    />
    <p id="design-stage-help" className="design-stage-help">
      Keyboard: Enter selects the next item, arrow keys move it, + and - resize it, Delete removes it.
    </p>
    {status === "loading" && <p className="design-status" role="status">Loading product…</p>}
    {status === "error" && (
      <div className="design-status" role="alert">
        <p>We could not load this product view. Please check your connection.</p>
        <button type="button" className="preview-btn-top" onClick={onRetry}>Try again</button>
      </div>
    )}
  </div>
);

export default ProductCustomizer;
