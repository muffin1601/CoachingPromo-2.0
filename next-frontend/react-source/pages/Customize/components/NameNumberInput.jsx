import React, { useState } from "react";
import { fabric } from "fabric";
import "../styles/NameNumberInput.css";
import { Type, Hash } from "lucide-react";
import { toast } from "react-toastify";

const fonts = [
  "Arial",
  "Times New Roman",
  "Courier New",
  "Georgia",
  "Comic Sans MS",
  "Impact",
  "Verdana",
  "Trebuchet MS",
  "Tahoma",
  "Lucida Console",
];

const NameNumberInput = ({ addObjects }) => {
  const [name, setName] = useState("");
  const [number, setNumber] = useState("");
  const [color, setColor] = useState("#000000");
  const [font, setFont] = useState(fonts[0]);

  /* ---------------- ADD NAME + NUMBER ---------------- */
  // `designRole` makes a new name or number replace the previous one.
  const addNameAndNumber = () => {
    const style = { left: 250, fill: color, fontWeight: "bold", fontFamily: font };
    const objects = [];
    if (name.trim()) objects.push(new fabric.Text(name.trim(), { ...style, top: 400, fontSize: 20, designRole: "name" }));
    if (number.trim()) objects.push(new fabric.Text(number.trim(), { ...style, top: 430, fontSize: 28, designRole: "number" }));
    if (!objects.length) {
      toast.info("Please enter a name or number first.");
      return;
    }
    if (addObjects(objects)) {
      setName("");
      setNumber("");
    }
  };

  /* ---------------- UI ---------------- */
  return (
    <div className="nn-container">

      <h3 className="nn-title">Add Name & Number</h3>

      <div className="nn-grid">

        {/* Name input */}
        <div className="nn-field">
          <label className="nn-label" htmlFor="nn-name">
            <Type className="nn-icon" /> Name
          </label>
          <input
            id="nn-name"
            className="nn-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Enter name"
            maxLength={60}
            aria-label="Enter name to add to design"
          />
        </div>

        {/* Number input */}
        <div className="nn-field">
          <label className="nn-label" htmlFor="nn-number">
            <Hash className="nn-icon" /> Number
          </label>
          <input
            id="nn-number"
            className="nn-input"
            value={number}
            onChange={(e) => setNumber(e.target.value)}
            placeholder="Enter number"
            maxLength={20}
            aria-label="Enter number to add to design"
          />
        </div>

        {/* Color picker */}
        <div className="nn-field">
          <label className="nn-label" htmlFor="nn-color">
            Color
          </label>
          <input
            id="nn-color"
            type="color"
            className="nn-color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            aria-label="Select color for name and number"
          />
        </div>

        {/* Font selector */}
        <div className="nn-field">
          <label className="nn-label" htmlFor="nn-font">
            Font
          </label>
          <select
            id="nn-font"
            className="nn-select"
            value={font}
            onChange={(e) => setFont(e.target.value)}
            aria-label="Select font style for name and number"
          >
            {fonts.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </div>

      </div>

      {/* Add button */}
      <button
        className="nn-btn"
        onClick={addNameAndNumber}
        aria-label="Add name and number to canvas design"
      >
        Add to Design
      </button>

    </div>
  );
};

export default NameNumberInput;
