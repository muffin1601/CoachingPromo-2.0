import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import useDesign from "../utils/useDesign";
import { orderDetails, orderToSave, restoreOrder, viewLabels } from "../utils/designRules.mjs";
import ProductCustomizer from "./ProductCustomizer";
import CanvasToolbar from "./CanvasToolbar";
import ThumbnailGallery from "./ThumbnailGallery";
import VerticalToolbar from "./VerticalToolbar";
import VerticalToolbarPNG from "./VerticalToolbarPNG";
import UploadControls from "./UploadControls";
import "../styles/CustomizerSVG.css";

/* ---------------- LAZY LOAD WHAT IS NOT VISIBLE AT FIRST ---------------- */
const TextControls = lazy(() => import("./TextControls"));
const ColorPalette = lazy(() => import("./ColorPalette"));
const NameNumberInput = lazy(() => import("./NameNumberInput"));
const ExportButtons = lazy(() => import("./ExportButtons"));
const PreviewModal = lazy(() => import("./PreviewModal"));
const DownloadForm = lazy(() => import("./DownloadForm"));

const NO_PARTS = {};
const EMPTY_ORDER = {
  sizes: { M: 0, L: 0, XL: 0, XXL: 0, "3XL": 0, "4XL": 0, "5XL": 0, "6XL": 0, "7XL": 0 },
  quantity: 0, material: "", printType: "", companyname: "", phone: "", message: "",
};

const readOrder = (key) => {
  try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; }
};

// The design screen shared by the T-shirt designer (SVG art with colours,
// names and sizes) and the product photo designer. Pass a `key` per product.
const Designer = ({ title, productName, sources, partMap, colorLabels, storageKey, initialQuantity = 0 }) => {
  const isGarment = Boolean(partMap);
  const artwork = useMemo(() => ({ sources, partMap: partMap || NO_PARTS }), [sources, partMap]);
  const labels = viewLabels(isGarment, sources.length);
  const design = useDesign({ ...artwork, storageKey });
  const [activeTool, setActiveTool] = useState(isGarment ? "color" : "upload");
  const [order, setOrder] = useState(() => restoreOrder(EMPTY_ORDER, readOrder(`${storageKey}:order`), initialQuantity));
  useEffect(() => {
    try { sessionStorage.setItem(`${storageKey}:order`, JSON.stringify(orderToSave(order, initialQuantity))); } catch { /* storage is unavailable */ }
  }, [order, storageKey, initialQuantity]);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const doneRef = useRef({});
  const details = orderDetails({ productName, order, colors: design.design.colors, colorLabels });

  const openPreview = () => { design.finishEditing(); setIsPreviewOpen(true); };
  const openForm = () => { design.finishEditing(); setIsFormOpen(true); };
  const selectTool = (tool) => (tool === "preview" ? openPreview() : setActiveTool(tool));

  const views = (
    <ThumbnailGallery
      labels={labels}
      isGarment={isGarment}
      activeIndex={design.activeIndex}
      onThumbnailClick={design.selectView}
    />
  );

  return (
    <div className="customizer-page">
      {/* HEADER */}
      <div className="customizer-header">
        <h2>{title}</h2>
        <button type="button" className="preview-btn-top" onClick={openPreview}>
          Preview
        </button>
      </div>

      {/* TOP TOOLBAR */}
      <div className="top-tools-bar">
        <CanvasToolbar
          zoomIn={design.zoomIn}
          zoomOut={design.zoomOut}
          onUndo={design.undo}
          onRedo={design.redo}
          canUndo={design.canUndo}
          canRedo={design.canRedo}
          onClear={design.clearView}
        />
        {isGarment ? views : <div className="thumbnail-bar">{views}</div>}
      </div>

      <div className="customizer-body">
        {/* LEFT TOOLBAR */}
        <aside className="left-toolbar">
          {isGarment
            ? <VerticalToolbar onSelectTool={selectTool} activeTool={activeTool} flag={true} />
            : <VerticalToolbarPNG onSelectTool={selectTool} activeTool={activeTool} />}
        </aside>

        {/* RIGHT SIDEBAR TOOLS */}
        <aside className="right-sidebar">
          <Suspense fallback={<div />}>
            {activeTool === "upload" && <UploadControls onUpload={design.addUpload} />}
            {activeTool === "text" && <TextControls addObjects={design.addObjects} />}
            {activeTool === "color" && (
              <ColorPalette
                labels={colorLabels}
                globalPartColors={design.design.colors}
                setGlobalPartColors={design.setColors}
              />
            )}
            {activeTool === "name" && <NameNumberInput addObjects={design.addObjects} />}
            {activeTool === "export" && <ExportButtons isGarment={isGarment} order={order} setOrder={setOrder} onDownload={openForm} />}
          </Suspense>
        </aside>

        {/* MAIN CANVAS */}
        <div className="canvas-area">
          <div className="canvas-container">
            <ProductCustomizer
              stageRef={design.stageRef}
              status={design.status}
              onRetry={design.retry}
              onDropFile={design.addUpload}
              onKeyDown={design.onKeyDown}
            />
          </div>
        </div>
      </div>

      <Suspense fallback={null}>
        {isPreviewOpen && (
          <PreviewModal
            artwork={artwork}
            labels={labels}
            design={design.design}
            details={details}
            onClose={() => setIsPreviewOpen(false)}
            onDownload={openForm}
          />
        )}
      </Suspense>
      <Suspense fallback={null}>
        {isFormOpen && (
          <DownloadForm
            isGarment={isGarment}
            artwork={artwork}
            labels={labels}
            design={design.design}
            order={order}
            setOrder={setOrder}
            productName={productName}
            colorLabels={colorLabels}
            details={details}
            doneRef={doneRef}
            onClose={() => setIsFormOpen(false)}
          />
        )}
      </Suspense>
    </div>
  );
};

export default Designer;
