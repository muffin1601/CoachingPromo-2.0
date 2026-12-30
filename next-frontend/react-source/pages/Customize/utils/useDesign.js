import { useCallback, useEffect, useRef, useState } from "react";
import { fabric } from "fabric";
import { toast } from "react-toastify";
import { applyColors, loadBase, loadImage, makeEditable, readObjects, readUpload, reviveObjects } from "./designCanvas";
import { VIEW_HEIGHT, VIEW_WIDTH, newHistory, pushHistory, redoHistory, undoHistory, uploadProblem } from "./designRules.mjs";

const readSaved = (key) => {
  try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; }
};
const writeSaved = (key, { views, colors }) => {
  try {
    sessionStorage.setItem(key, JSON.stringify({ views, colors }));
  } catch {
    // Too large for the browser's storage: better no saved copy than an old one.
    try { sessionStorage.removeItem(key); } catch { /* storage is unavailable */ }
    toast.warn("This design is too large to keep if you refresh or close the page. Please download it before you leave.", { toastId: "design-not-kept" });
  }
};

// Owns the fabric canvas and the design. `sources` and `partMap` must not
// change while mounted; give the component a `key` to start another product.
// The design is kept for the browser tab, so a refresh does not lose it.
export default function useDesign({ sources, partMap, storageKey }) {
  const stageRef = useRef(null);
  const canvasRef = useRef(null);
  const baseRef = useRef(null);
  const loadRef = useRef(0);
  const readyRef = useRef(false);
  const viewRef = useRef(0);
  const zoomRef = useRef(1);

  const [history, setHistory] = useState(() => newHistory(sources.length, readSaved(storageKey)));
  const historyRef = useRef(history);
  const [activeIndex, setActiveIndex] = useState(0);
  const [status, setStatus] = useState("loading");

  const updateHistory = useCallback((next) => {
    historyRef.current = next;
    setHistory(next);
    writeSaved(storageKey, next.present);
  }, [storageKey]);

  /* ---------------- RECORD A CHANGE ON THE CANVAS ---------------- */
  const record = useCallback(() => {
    if (!readyRef.current) return; // the canvas is being filled, not edited
    const view = viewRef.current;
    const views = [...historyRef.current.present.views];
    views[view] = readObjects(canvasRef.current);
    updateHistory(pushHistory(historyRef.current, { views, view }));
  }, [updateHistory]);

  // Text still being typed on the canvas is only recorded when editing ends.
  const finishEditing = useCallback(() => {
    const active = canvasRef.current?.getActiveObject();
    if (active?.isEditing) active.exitEditing();
  }, []);

  /* ---------------- SHOW A VIEW ---------------- */
  const showView = useCallback(async (index) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const load = ++loadRef.current;
    readyRef.current = false;
    viewRef.current = index;
    setActiveIndex(index);
    setStatus("loading");
    canvas.discardActiveObject();
    canvas.clear();
    try {
      const [base, objects] = await Promise.all([loadBase(sources[index], partMap), reviveObjects(historyRef.current.present.views[index])]);
      if (load !== loadRef.current) return; // another view was opened meanwhile
      applyColors(base, historyRef.current.present.colors);
      baseRef.current = base;
      canvas.add(base, ...objects.map(makeEditable));
      canvas.requestRenderAll();
      readyRef.current = true;
      setStatus("ready");
    } catch (error) {
      if (load !== loadRef.current) return;
      console.error("Product view failed to load:", error);
      setStatus("error");
    }
  }, [sources, partMap]);

  /* ---------------- CANVAS SIZE ---------------- */
  const fitCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const available = stageRef.current?.clientWidth;
    if (!canvas || !available) return;
    const scale = Math.min(1, available / VIEW_WIDTH) * zoomRef.current;
    canvas.setDimensions({ width: Math.floor(VIEW_WIDTH * scale), height: Math.floor(VIEW_HEIGHT * scale) });
    canvas.setZoom(scale);
    // When zoomed in, dragging an empty area moves the view instead of selecting.
    canvas.selection = zoomRef.current <= 1;
  }, []);

  const zoomBy = (factor) => {
    zoomRef.current = Math.min(Math.max(zoomRef.current * factor, 0.5), 3);
    if (Math.abs(zoomRef.current - 1) < 0.01) zoomRef.current = 1;
    fitCanvas();
  };

  useEffect(() => {
    const stage = stageRef.current;
    const element = document.createElement("canvas");
    element.className = "product-customizer-canvas";
    stage.appendChild(element);
    const canvas = new fabric.Canvas(element, { width: VIEW_WIDTH, height: VIEW_HEIGHT, preserveObjectStacking: true });
    element.fabricCanvas = canvas;
    canvasRef.current = canvas;

    canvas.on("object:modified", record);
    canvas.on("object:removed", record);

    let pan = null;
    const point = (e) => e.touches?.[0] || e;
    canvas.on("mouse:down", ({ e, target }) => {
      if (target || zoomRef.current <= 1) return;
      const area = stage.closest(".canvas-area");
      const { clientX, clientY } = point(e);
      if (area) pan = { area, x: clientX + area.scrollLeft, y: clientY + area.scrollTop };
    });
    canvas.on("mouse:move", ({ e }) => {
      if (!pan) return;
      const { clientX, clientY } = point(e);
      pan.area.scrollLeft = pan.x - clientX;
      pan.area.scrollTop = pan.y - clientY;
    });
    canvas.on("mouse:up", () => { pan = null; });

    fitCanvas();
    const observer = new ResizeObserver(fitCanvas);
    observer.observe(stage);
    showView(viewRef.current);
    // A refresh must not lose text that is still being typed on the canvas.
    window.addEventListener("pagehide", finishEditing);

    return () => {
      window.removeEventListener("pagehide", finishEditing);
      loadRef.current += 1;
      readyRef.current = false;
      observer.disconnect();
      canvasRef.current = null;
      canvas.dispose();
      stage.replaceChildren();
    };
  }, [finishEditing, fitCanvas, record, showView]);

  /* ---------------- ACTIONS ---------------- */
  const selectView = (index) => {
    if (index === viewRef.current) return;
    finishEditing();
    showView(index);
  };

  // Adds objects as one undoable step. An object with a `designRole` replaces
  // the one with the same role, e.g. the player name.
  const addObjects = (objects) => {
    const canvas = canvasRef.current;
    if (!canvas || !readyRef.current) {
      toast.info("Please wait for the product to finish loading.");
      return false;
    }
    finishEditing();
    readyRef.current = false;
    const roles = objects.map((object) => object.designRole).filter(Boolean);
    canvas.remove(...canvas.getObjects().filter((object) => roles.includes(object.designRole)));
    objects.forEach((object) => {
      // Do not hide the new object exactly on top of an earlier one.
      while (canvas.getObjects().some((other) => other !== baseRef.current && Math.abs(other.left - object.left) < 5 && Math.abs(other.top - object.top) < 5)) {
        object.set({ left: object.left + 20, top: object.top + 30 });
      }
      canvas.add(makeEditable(object));
    });
    canvas.setActiveObject(objects[objects.length - 1]);
    canvas.requestRenderAll();
    readyRef.current = true;
    record();
    return true;
  };

  const addUpload = async (file) => {
    const problem = uploadProblem(file);
    if (problem) { toast.error(problem); return; }
    const view = viewRef.current;
    let image;
    try {
      image = await loadImage(await readUpload(file));
    } catch {
      toast.error("We could not read that image. Please try a PNG or JPG file.");
      return;
    }
    if (view !== viewRef.current) { toast.info("The view changed while your image was loading. Please upload it again."); return; }
    image.scale(Math.min(0.5, 200 / Math.max(image.width, image.height)));
    image.set({ left: 120, top: 120 });
    addObjects([image]);
  };

  const clearView = () => {
    const canvas = canvasRef.current;
    if (!canvas || !readyRef.current) return;
    finishEditing();
    const objects = canvas.getObjects().filter((object) => object !== baseRef.current);
    if (!objects.length) return;
    readyRef.current = false;
    canvas.discardActiveObject();
    canvas.remove(...objects);
    canvas.requestRenderAll();
    readyRef.current = true;
    record();
  };

  // Keyboard equivalent of the mouse: choose, move, resize and remove.
  const onKeyDown = (event) => {
    const canvas = canvasRef.current;
    if (!canvas || !readyRef.current || event.target !== stageRef.current || event.ctrlKey || event.metaKey || event.altKey) return;
    const { key } = event;
    const objects = canvas.getObjects().filter((object) => object !== baseRef.current);
    const active = canvas.getActiveObject();
    const step = event.shiftKey ? 20 : 4;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if ((key === "Enter" || key === " ") && objects.length) {
      canvas.setActiveObject(objects[(objects.indexOf(active) + 1) % objects.length]);
    } else if (key === "Escape" && active) {
      canvas.discardActiveObject();
    } else if (active && moves[key]) {
      const { x, y } = active.getCenterPoint();
      const within = (value, max) => Math.min(Math.max(value, 0), max);
      active.setPositionByOrigin(new fabric.Point(within(x + moves[key][0], VIEW_WIDTH), within(y + moves[key][1], VIEW_HEIGHT)), "center", "center");
      active.setCoords();
      canvas.fire("object:modified", { target: active });
    } else if (active && ["+", "=", "-"].includes(key)) {
      const center = active.getCenterPoint();
      const factor = key === "-" ? 1 / 1.1 : 1.1;
      if (Math.max(active.getScaledWidth(), active.getScaledHeight()) * factor > VIEW_WIDTH * 2 || active.getScaledHeight() * factor < 6) return;
      active.set({ scaleX: active.scaleX * factor, scaleY: active.scaleY * factor });
      active.setPositionByOrigin(center, "center", "center");
      active.setCoords();
      canvas.fire("object:modified", { target: active });
    } else if (active && (key === "Delete" || key === "Backspace")) {
      const removed = active.type === "activeSelection" ? active.getObjects() : [active];
      readyRef.current = false;
      canvas.discardActiveObject();
      canvas.remove(...removed);
      readyRef.current = true;
      record();
    } else return;
    event.preventDefault();
    canvas.requestRenderAll();
  };

  const setColors = (colors) => {
    updateHistory(pushHistory(historyRef.current, { colors, view: viewRef.current }));
    if (!readyRef.current) return; // applied when the view finishes loading
    applyColors(baseRef.current, colors);
    canvasRef.current.requestRenderAll();
  };

  const travel = (step) => {
    finishEditing();
    const result = step(historyRef.current);
    if (!result) return;
    updateHistory(result.history);
    showView(result.view);
  };

  return {
    stageRef, status, activeIndex, sources, partMap,
    design: history.present,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    undo: () => travel(undoHistory),
    redo: () => travel(redoHistory),
    retry: () => showView(viewRef.current),
    zoomIn: () => zoomBy(1.1),
    zoomOut: () => zoomBy(1 / 1.1),
    selectView, addObjects, addUpload, clearView, setColors, finishEditing, onKeyDown,
  };
}
