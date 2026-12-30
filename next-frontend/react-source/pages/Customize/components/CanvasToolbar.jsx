import React from "react";
import "../styles/CanvasToolbar.css";

import {
  ZoomIn,
  ZoomOut,
  RotateCcw,
  RotateCw,
  Trash2
} from "lucide-react";

const CanvasToolbar = ({ zoomIn, zoomOut, onUndo, onRedo, canUndo, canRedo, onClear }) => {
  return (
    <div className="canvas-toolbar">

      <button
        type="button"
        className="toolbar-btn"
        onClick={zoomIn}
        aria-label="Zoom in canvas"
      >
        <ZoomIn className="toolbar-icon" />
        <span>Zoom In</span>
      </button>

      <button
        type="button"
        className="toolbar-btn"
        onClick={zoomOut}
        aria-label="Zoom out canvas"
      >
        <ZoomOut className="toolbar-icon" />
        <span>Zoom Out</span>
      </button>

      <button
        type="button"
        className="toolbar-btn"
        onClick={onUndo}
        disabled={!canUndo}
        aria-label="Undo last action"
      >
        <RotateCcw className="toolbar-icon" />
        <span>Undo</span>
      </button>

      <button
        type="button"
        className="toolbar-btn"
        onClick={onRedo}
        disabled={!canRedo}
        aria-label="Redo last action"
      >
        <RotateCw className="toolbar-icon" />
        <span>Redo</span>
      </button>

      <button
        type="button"
        className="toolbar-btn danger"
        onClick={onClear}
        aria-label="Clear all text and images from this view"
      >
        <Trash2 className="toolbar-icon" />
        <span>Clear All</span>
      </button>

    </div>
  );
};

export default CanvasToolbar;
