import { fabric } from "fabric";
import { VIEW_WIDTH, VIEW_HEIGHT } from "./designRules.mjs";

// The product art and the customer's text/images are kept apart: only the
// latter is ever saved. The editor, the preview and the PDF all draw a view
// with the functions below, so they always match.

// Fabric saves two decimals by default. A 1600 px logo is shown at a scale like
// 0.1237, so that would shift and resize it by several units in the preview.
fabric.Object.NUM_FRACTION_DIGITS = 6;

const EXTRA_PROPS = ["designRole"];
const MAX_IMAGE_SIDE = 1600;
const LARGE_PNG = 700000; // characters
const LOAD_TIMEOUT = 20000;

// A stalled connection must end in an error the customer can act on.
const withTimeout = (promise) => {
  let timer;
  const timeout = new Promise((resolve, reject) => { timer = setTimeout(() => reject(new Error("Loading took too long")), LOAD_TIMEOUT); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
};

/* ---------------- PRODUCT ART ---------------- */
const svgCache = new Map();
const fetchSVG = (url) => {
  if (!svgCache.has(url)) {
    const request = fetch(url).then((response) => {
      if (!response.ok) throw new Error(`Product art returned ${response.status}`);
      return response.text();
    });
    request.catch(() => svgCache.delete(url)); // allow a retry
    svgCache.set(url, request);
  }
  return svgCache.get(url);
};

const loadSVG = async (url, partMap) => {
  const svgText = await fetchSVG(url);
  return new Promise((resolve, reject) => {
    fabric.loadSVGFromString(svgText, (objects, options) => {
      if (!objects?.length) return reject(new Error("Product art is empty"));
      objects.forEach((object) => {
        const part = Object.keys(partMap).find((name) => partMap[name].includes(object.id));
        if (part) object.customPart = part;
      });
      const group = new fabric.Group(objects, options);
      const rect = group.getBoundingRect();
      group.scale(Math.min((VIEW_WIDTH * 0.9) / rect.width, (VIEW_HEIGHT * 0.9) / rect.height));
      resolve(group);
    });
  });
};

export const loadImage = (url) => new Promise((resolve, reject) => {
  fabric.Image.fromURL(url, (image, failed) => (failed || !image?.width ? reject(new Error("Image could not be loaded")) : resolve(image)), { crossOrigin: "anonymous" });
});

export const loadBase = async (url, partMap = {}) => {
  let base;
  if (url.toLowerCase().endsWith(".svg")) {
    base = await withTimeout(loadSVG(url, partMap));
  } else {
    base = await withTimeout(loadImage(url));
    base.scale(Math.min(VIEW_WIDTH / base.width, VIEW_HEIGHT / base.height));
  }
  base.set({
    originX: "center", originY: "center", left: VIEW_WIDTH / 2, top: VIEW_HEIGHT / 2,
    selectable: false, evented: false, excludeFromExport: true,
  });
  return base;
};

export const applyColors = (base, colors) => {
  base?._objects?.forEach((object) => {
    if (!object.customPart) return;
    if (object.originalFill === undefined) object.originalFill = object.fill;
    object.set("fill", colors[object.customPart] || object.originalFill);
  });
};

/* ---------------- CUSTOMER'S TEXT AND IMAGES ---------------- */
// The product art is excluded from export, so this is the customer's work only.
export const readObjects = (canvas) => canvas.toObject(EXTRA_PROPS).objects;

// Fails when anything is lost: a design with a logo missing must not look complete.
export const reviveObjects = (saved) => new Promise((resolve, reject) => {
  if (!saved.length) return resolve([]);
  fabric.util.enlivenObjects(saved, (objects) => {
    const revived = objects.filter(Boolean);
    if (revived.length === saved.length) resolve(revived);
    else reject(new Error("Part of the design could not be loaded"));
  });
});

const renderDeleteIcon = (ctx, left, top) => {
  ctx.save();
  ctx.translate(left, top);
  ctx.beginPath();
  ctx.arc(0, 0, 10, 0, Math.PI * 2, true);
  ctx.fillStyle = "#d81212";
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-5, -5);
  ctx.lineTo(5, 5);
  ctx.moveTo(5, -5);
  ctx.lineTo(-5, 5);
  ctx.strokeStyle = "white";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
};

const deleteControl = new fabric.Control({
  x: 0.5,
  y: -0.5,
  offsetY: -14,
  offsetX: 14,
  cursorStyle: "pointer",
  mouseUpHandler: (eventData, { target }) => {
    const { canvas } = target;
    canvas.remove(target);
    canvas.discardActiveObject();
    canvas.requestRenderAll();
    return true;
  },
  render: renderDeleteIcon,
  cornerSize: 24,
  touchSizeX: 36,
  touchSizeY: 36,
});

// On touch screens the side handles would cover a small object completely, so
// a drag would stretch it instead. Leave them out until there is room.
const SIDE_CONTROLS = ["ml", "mr", "mt", "mb"];
const roomySideControl = (control) => Object.assign(Object.create(control), {
  getVisibility(object, key) {
    const zoom = object.canvas?.getZoom() || 1;
    return Math.min(object.getScaledWidth(), object.getScaledHeight()) * zoom > 60 && control.getVisibility(object, key);
  },
});

export const makeEditable = (object) => {
  object.set({ selectable: true, evented: true, hasControls: true, cornerStyle: "circle" });
  // A copy: fabric shares one `controls` object between every object of a class.
  object.controls = { ...object.controls, deleteControl };
  if (window.matchMedia("(pointer: coarse)").matches) {
    object.padding = 12;
    SIDE_CONTROLS.forEach((key) => { object.controls[key] = roomySideControl(object.controls[key]); });
  }
  return object;
};

/* ---------------- UPLOADS ---------------- */
// Checks the file really is an image the browser can draw, and shrinks camera
// sized photos so undo, saving and the PDF stay fast.
export const readUpload = async (file) => {
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("Unreadable image"));
      element.src = url;
    });
    // An SVG without a size reports 0 in some browsers.
    const width = image.naturalWidth || 600;
    const height = image.naturalHeight || 600;
    const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    if (file.type === "image/jpeg") return canvas.toDataURL("image/jpeg", 0.9);
    const png = canvas.toDataURL("image/png");
    if (png.length < LARGE_PNG) return png;
    // A photo saved as PNG would not fit in the storage that survives a refresh.
    // WebP keeps transparency; a browser that cannot write it answers with PNG.
    return canvas.toDataURL("image/webp", 0.92);
  } finally {
    URL.revokeObjectURL(url);
  }
};

/* ---------------- PREVIEW AND PDF ---------------- */
// Returns { image, missing }. `missing`: the product picture could not be loaded
// (deleted, or on a site that does not allow it to be used), so the image shows
// only the customer's own text and pictures. Callers must tell the customer.
export const renderView = async ({ source, partMap, colors, objects, multiplier = 2 }) => {
  const [base, revived] = await Promise.all([
    loadBase(source, partMap).catch((error) => { console.error("Product picture failed to load:", error); return null; }),
    reviveObjects(objects),
  ]);
  const canvas = new fabric.StaticCanvas(null, { width: VIEW_WIDTH, height: VIEW_HEIGHT, backgroundColor: "#ffffff", renderOnAddRemove: false });
  try {
    applyColors(base, colors);
    canvas.add(...(base ? [base] : []), ...revived);
    canvas.renderAll();
    return { image: canvas.toDataURL({ format: "jpeg", quality: 0.92, multiplier }), missing: !base };
  } finally {
    canvas.dispose();
  }
};

export const renderDesign = ({ sources, partMap, design, multiplier }) => Promise.all(
  sources.map((source, index) => renderView({ source, partMap, colors: design.colors, objects: design.views[index], multiplier }))
);

// A page of label/value lines as a picture, so names and notes in any script
// print correctly (the PDF's built-in fonts only cover English).
export const renderDetails = (details) => {
  const width = 1140;
  const labelWidth = 220;
  const lineHeight = 36;
  const maxLines = 44;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  const font = "24px Outfit, Arial, sans-serif";
  context.font = font;
  const room = width - labelWidth;
  const wrap = (paragraph) => {
    const lines = [""];
    for (const word of paragraph.split(/(\s+)/)) {
      if (context.measureText(lines[lines.length - 1] + word).width <= room) { lines[lines.length - 1] += word; continue; }
      if (word.trim()) lines.push("");
      for (const character of word.trim()) {
        if (context.measureText(lines[lines.length - 1] + character).width > room) lines.push("");
        lines[lines.length - 1] += character;
      }
    }
    return lines;
  };
  let rows = details.flatMap(([label, value]) => value.split(/\r?\n/).flatMap(wrap).map((text, index) => [index ? "" : label, text]));
  if (rows.length > maxLines) rows = [...rows.slice(0, maxLines - 1), ["", "… (continued in the enquiry)"]];
  canvas.width = width;
  canvas.height = rows.length * lineHeight + 12;
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  rows.forEach(([label, text], index) => {
    const y = (index + 1) * lineHeight - 8;
    context.fillStyle = "#555555";
    context.font = `600 ${font}`;
    context.fillText(label, 0, y);
    context.fillStyle = "#111111";
    context.font = font;
    context.fillText(text, labelWidth, y);
  });
  return { image: canvas.toDataURL("image/jpeg", 0.92), ratio: canvas.height / canvas.width };
};
