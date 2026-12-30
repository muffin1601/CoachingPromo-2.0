import React, { useRef } from "react";
import "../styles/UploadControls.css";
import { UploadCloud } from "lucide-react";

const UploadControls = ({ onUpload }) => {
  const fileInputRef = useRef(null);

  const handleUpload = (e) => {
    const file = e.target.files[0];
    e.target.value = ""; // lets the same file be chosen again
    if (file) onUpload(file);
  };

  return (
    <div className="uc-container">

      <label
        className="uc-upload-box"
        onClick={() => fileInputRef.current?.click()}
        role="button"
        tabIndex="0"
        aria-label="Upload logo by clicking or dragging an image"
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
      >
        <UploadCloud className="uc-icon" aria-hidden="true" />
        <p>Click to Upload Logo</p>
        <span className="uc-subtext">or drag & drop on the canvas</span>
      </label>

      <input
        ref={fileInputRef}
        className="uc-file-input"
        type="file"
        onChange={handleUpload}
        accept="image/*"
        aria-label="Choose image file to upload"
      />

    </div>
  );
};

export default UploadControls;
