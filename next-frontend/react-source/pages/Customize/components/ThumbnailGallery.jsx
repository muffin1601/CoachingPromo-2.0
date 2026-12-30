import React from "react";
import "../styles/ThumbnailGallery.css";
import {
  Shirt,
  RotateCcw,
  ArrowLeftCircle,
  ArrowRightCircle,
  Image
} from "lucide-react";

const GARMENT_ICONS = [Shirt, RotateCcw, ArrowLeftCircle, ArrowRightCircle];

const ThumbnailGallery = ({ labels, isGarment, activeIndex, onThumbnailClick }) => {
  return (
    <div className="tg-container">
      <div className="tg-buttons">

        {labels.map((label, index) => {
          const Icon = isGarment ? GARMENT_ICONS[index] : Image;
          return (
          <button
            key={label}
            className={`tg-btn ${index === activeIndex ? "tg-active" : ""}`}
            onClick={() => onThumbnailClick(index)}
            aria-label={`Switch to ${label.toLowerCase()}`}
            aria-pressed={index === activeIndex}
          >
            <Icon size={18} className="tg-icon" aria-hidden="true" />
            {label}
          </button>
          );
        })}

      </div>
    </div>
  );
};

export default ThumbnailGallery;
