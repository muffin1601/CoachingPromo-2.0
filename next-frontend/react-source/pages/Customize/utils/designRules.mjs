// Rules for the design customiser that need neither React nor a canvas, so
// they can be unit tested (test/design-rules.test.mjs).

// Every design is stored in these units whatever the screen size; the canvas
// is zoomed to fit. A design made on a phone therefore prints the same.
export const VIEW_WIDTH = 550;
export const VIEW_HEIGHT = 580;
// Products with their own T-shirt designer at /customize/<type>.
export const GARMENT_TYPES = ["polotshirt", "roundneck"];
const GARMENT_VIEWS = ["Front View", "Back View", "Left View", "Right View"];
// Product photos come in any order, so they must not be called front or back.
export const viewLabels = (isGarment, count) => Array.from({ length: count }, (_, index) => (isGarment ? GARMENT_VIEWS[index] : `Photo ${index + 1}`));

const MAX_HISTORY = 30;
const MAX_QUANTITY = 100000;
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/* ---------------- UNDO / REDO ---------------- */
// `present` is { views: [userObjects, ...], colors: { part: hex }, view: index of the view last changed }
export const newHistory = (viewCount, saved) => ({
  past: [],
  present: Array.isArray(saved?.views) && saved.views.length === viewCount && saved.views.every(Array.isArray)
    ? { views: saved.views, colors: saved.colors || {}, view: 0 }
    : { views: Array.from({ length: viewCount }, () => []), colors: {}, view: 0 },
  future: [],
});
export const pushHistory = (history, change) => ({
  past: [...history.past, history.present].slice(-MAX_HISTORY),
  present: { ...history.present, ...change },
  future: [],
});
// Both return the view to show, so the customer sees what was undone or redone.
export const undoHistory = ({ past, present, future }) => past.length
  ? { history: { past: past.slice(0, -1), present: past[past.length - 1], future: [present, ...future] }, view: present.view }
  : null;
export const redoHistory = ({ past, present, future }) => future.length
  ? { history: { past: [...past, present], present: future[0], future: future.slice(1) }, view: future[0].view }
  : null;

/* ---------------- FORM VALUES ---------------- */
export const parseQuantity = (value) => Math.min(Math.max(Number.parseInt(value, 10) || 0, 0), MAX_QUANTITY);

// Accepts numbers typed or pasted as "+91 98765 43210" or "098765 43210". Extra
// digits are kept, not cut off, so the form reports a wrong number.
export const normalizePhone = (value) => {
  const digits = String(value || "").replace(/\D/g, "").replace(/^0+/, "");
  return (digits.length === 12 ? digits.replace(/^91/, "") : digits).slice(0, 12);
};

export const uploadProblem = (file) => {
  if (!file) return "Please choose an image.";
  if (!String(file.type).startsWith("image/")) return "Please upload an image file, such as PNG, JPG or SVG.";
  if (!file.size) return "That image file is empty. Please choose another one.";
  if (file.size > MAX_UPLOAD_BYTES) return "Please upload an image of 10 MB or less.";
  return null;
};

export const sizeSummary = (sizes = {}) => Object.entries(sizes).filter(([, qty]) => qty > 0).map(([size, qty]) => `${size}: ${qty}`).join(", ");

// Garments are ordered per size; other products have one quantity.
export const orderQuantity = ({ sizes = {}, quantity = 0 }) => quantity || Object.values(sizes).reduce((sum, qty) => sum + qty, 0);

// What the customer chose, as shown in the preview and printed in the PDF.
export const orderDetails = ({ productName, order = {}, colors = {}, colorLabels = {} }) => [
  ["Product", productName],
  ["Company", order.companyname],
  ["Quantity", orderQuantity(order) || ""],
  ["Sizes", sizeSummary(order.sizes)],
  ["Material", order.material],
  ["Print type", order.printType],
  ["Colours", Object.entries(colors).map(([part, color]) => `${colorLabels[part] || part} ${color}`).join(", ")],
  ["Requirement", String(order.message || "").trim()],
].filter(([, value]) => value).map(([label, value]) => [label, String(value)]);

// The order choices kept for a refresh. Contact details are left out on purpose.
export const orderToSave = ({ sizes, quantity, material, printType }, initialQuantity) => ({ sizes, quantity, material, printType, initialQuantity });
// A new quantity chosen on the product page replaces the saved one.
export const restoreOrder = (empty, saved, initialQuantity) => {
  const order = { ...empty, quantity: initialQuantity };
  if (!saved || typeof saved !== "object") return order;
  const text = (value) => (typeof value === "string" ? value.slice(0, 60) : "");
  return {
    ...order,
    sizes: Object.fromEntries(Object.keys(empty.sizes).map((size) => [size, parseQuantity(saved.sizes?.[size])])),
    quantity: saved.initialQuantity === initialQuantity ? parseQuantity(saved.quantity) : initialQuantity,
    material: text(saved.material),
    printType: text(saved.printType),
  };
};

// Everything the sales team needs besides sizes, one item per line.
export const designNotes = ({ message, material, printType, colors = {}, colorLabels = {} }) => {
  const colorSummary = Object.entries(colors).map(([part, color]) => `${colorLabels[part] || part} ${color}`).join(", ");
  return [
    String(message || "").trim(),
    material && `Material: ${material}`,
    printType && `Print type: ${printType}`,
    colorSummary && `Colours: ${colorSummary}`,
  ].filter(Boolean).join("\n");
};
