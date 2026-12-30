import React, { useState } from "react";
import "../styles/ExportButtons.css";
import { X, Boxes, FileDown, Ruler, Shirt } from "lucide-react";
import { orderQuantity, parseQuantity } from "../utils/designRules.mjs";
import useEscape from "../utils/useEscape";

const SizeChart = ({ onClose }) => {
  const dialogRef = useEscape(onClose);
  return (
    <div className="chart-overlay">
      <div ref={dialogRef} className="chart-box" role="dialog" aria-modal="true" aria-labelledby="size-chart-title">
        <div className="chart-header">
          <h2 id="size-chart-title">Size Chart</h2>

          <button
            type="button"
            className="close-btn"
            onClick={onClose}
            aria-label="Close size chart"
            autoFocus
          >
            <X />
          </button>
        </div>

        <img
          src="/size-chart.webp"
          alt="Size Chart"
          className="chart-image"
        />
      </div>
    </div>
  );
};

const ExportButtons = ({ isGarment, order, setOrder, onDownload }) => {
  const [showChart, setShowChart] = useState(false);
  const { sizes, material, printType } = order;

  const handleSizeChange = (e, size) => {
    const quantity = parseQuantity(e.target.value);
    setOrder((current) => ({ ...current, sizes: { ...current.sizes, [size]: quantity } }));
  };


  return (
    <div className="export-container">

      {!isGarment && (
        <div className="export-card">
          <h3 className="export-title">
            <Boxes className="icon" /> Order Quantity
          </h3>

          <div className="size-row">
            <label htmlFor="order-quantity">Quantity</label>
            <input
              id="order-quantity"
              type="number"
              min="0"
              value={order.quantity || ""}
              placeholder="0"
              onChange={(e) => {
                const quantity = parseQuantity(e.target.value);
                setOrder((current) => ({ ...current, quantity }));
              }}
            />
          </div>
        </div>
      )}

      {/* SIZE INPUT WRAPPER */}
      {isGarment && <>
      <div className="export-card">
        <h3 className="export-title">
          <Shirt className="icon" /> Order Sizes
        </h3>

        <div className="size-grid">
          {Object.keys(sizes).map((size) => (
            <div className="size-row" key={size}>
              <label htmlFor={`size-${size}`}>{size}</label>
              <input
                id={`size-${size}`}
                type="number"
                min="0"
                value={sizes[size] || ""}
                placeholder="0"
                onChange={(e) => handleSizeChange(e, size)}
                aria-label={`Enter quantity for size ${size}`}
              />
            </div>
          ))}

          <div className="size-row total">
            <label htmlFor="total-quantity">Total</label>
            <input
              id="total-quantity"
              type="number"
              value={orderQuantity({ sizes })}
              readOnly
              aria-label="Total quantity"
            />
          </div>
        </div>
      </div>

      {/* MATERIAL & PRINT TYPE */}
      <div className="export-card">
        <h3 className="export-title">
          <Ruler className="icon" /> Specifications
        </h3>

        <select
          className="export-dropdown"
          aria-label="Select material type"
          value={material}
          onChange={(e) => setOrder((current) => ({ ...current, material: e.target.value }))}
        >
          <option value="">Select Material Type</option>
          <option value="Cotton">Cotton</option>
          <option value="Polycotton">Polycotton</option>
          <option value="Dry Fit">Dry Fit</option>
        </select>

        <select
          className="export-dropdown"
          aria-label="Select print type"
          value={printType}
          onChange={(e) => setOrder((current) => ({ ...current, printType: e.target.value }))}
        >
          <option value="">Select Print Type</option>
          <option value="Screen Print">Screen Print</option>
          <option value="Digital Print">Digital Print</option>
          <option value="Embroidery">Embroidery</option>
        </select>
      </div>

      </>}

      {/* ACTION BUTTONS */}
      <div className="export-actions">
        {isGarment && (
          <button
            type="button"
            className="outline-btn"
            onClick={() => setShowChart(true)}
            aria-label="View size chart"
          >
            View Size Chart
          </button>
        )}

        <button
          type="button"
          className="primary-btn"
          onClick={onDownload}
          aria-label="Download design"
        >
          <FileDown className="icon" />
          Download Design
        </button>
      </div>

      {showChart && <SizeChart onClose={() => setShowChart(false)} />}
    </div>
  );
};

export default ExportButtons;
