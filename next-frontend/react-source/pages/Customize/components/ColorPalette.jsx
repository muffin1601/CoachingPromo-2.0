import React from "react";
import "../styles/ColorPalette.css";

const ColorPalette = ({
  labels = {},
  globalPartColors = {},
  setGlobalPartColors = () => {},
}) => {
  
  const colorSet = [
    "#ffc5d6", "#ffa1bd", "#ccf11e", "#3472c1", "#ffb52c", "#8a141b",
    "#ff7331", "#fdfdfc", "#257137", "#ffd500", "#e21215",
    "#2430b9", "#d4b5cc", "#99b4d0", "#209866", "#212322", "#eca134",
    "#585757", "#989595", "#92435e", "#ebff00", "#ec4e74", "#5c3c31",
    "#aaaaa8", "#2f4340", "#dad1bc", "#663698", "#5ca5f7", "#e06d8c",
  ];

  return (
    <div className="color-palette-container">
      {Object.entries(labels).map(([part, label]) => (
        <div className="color-section" key={part}>
          <h4 className="color-section-title">{label}</h4>

          <div className="color-swatches">
            {colorSet.map((c) => (
              <button
                type="button"
                key={c}
                className={`color-swatch ${globalPartColors[part] === c ? "selected" : ""}`}
                style={{ backgroundColor: c }}
                onClick={() => setGlobalPartColors({ ...globalPartColors, [part]: c })}
                aria-label={`${label} colour ${c}`}
                aria-pressed={globalPartColors[part] === c}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
};

export default ColorPalette;
