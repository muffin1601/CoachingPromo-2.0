import React, { useState } from "react";
import { fabric } from "fabric";
import "../styles/TextControls.css";
import { Type } from "lucide-react";
import { toast } from "react-toastify";

const TextControls = ({ addObjects }) => {
  const [text, setText] = useState("");
  const [font, setFont] = useState("Arial");
  const [color, setColor] = useState("#000000");

  /* ---------------- ADD TEXT ---------------- */
  const addText = () => {
    const value = text.trim();
    if (!value) {
      toast.info("Please enter some text first.");
      return;
    }
    const style = { left: 150, top: 150, fontFamily: font, fill: color, fontSize: 24 };
    // A Textbox without a width breaks after every word.
    const width = Math.min(new fabric.Text(value, style).width + 2, 300);
    if (addObjects([new fabric.Textbox(value, { ...style, width })])) setText("");
  };

  /* ---------------- UI ---------------- */
  return (
    <div className="tc-container">

      <h3 className="tc-title">
        <Type className="tc-icon" /> Add Text
      </h3>

      <div className="tc-grid">

        {/* TEXT INPUT */}
        <div className="tc-field">
          <label htmlFor="tc-text">Text</label>
          <input
            id="tc-text"
            className="tc-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Enter text..."
            maxLength={200}
            style={{ fontFamily: font }}
            aria-label="Enter custom text"
          />
        </div>

        {/* FONT SELECT */}
        <div className="tc-field">
          <label htmlFor="tc-font">Font</label>
          <select
            id="tc-font"
            className="tc-select"
            value={font}
            onChange={(e) => setFont(e.target.value)}
            aria-label="Select font style"
            style={{ fontFamily: font }}
          >
            <option style={{ fontFamily: "Arial" }}>Arial</option>
            <option style={{ fontFamily: "Georgia" }}>Georgia</option>
            <option style={{ fontFamily: "Courier" }}>Courier</option>
            <option style={{ fontFamily: "Impact" }}>Impact</option>
            <option style={{ fontFamily: "Times New Roman" }}>Times New Roman</option>
            <option style={{ fontFamily: "Verdana" }}>Verdana</option>
            <option style={{ fontFamily: "Trebuchet MS" }}>Trebuchet MS</option>
            <option style={{ fontFamily: "Tahoma" }}>Tahoma</option>
          </select>
        </div>

        {/* COLOR PICKER */}
        <div className="tc-field">
          <label htmlFor="tc-color">Color</label>
          <input
            id="tc-color"
            type="color"
            className="tc-color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            aria-label="Select text color"
          />
        </div>
      </div>

      <button
        className="tc-btn"
        onClick={addText}
        aria-label="Add text to design"
      >
        Add Text
      </button>

    </div>
  );
};

export default TextControls;
