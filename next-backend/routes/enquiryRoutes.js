const express = require("express");
const crypto = require("node:crypto");
const mongoose = require("mongoose");
const Lead = require("../models/Lead");
const Product = require("../models/product");
const User = require("../models/user");
const { protect, admin } = require("../middleware/authMiddleware");
const rateLimit = require("../network/services/rateLimit");
const { sendEnquiryEmails, EMAIL_RETRY_DELAY } = require("../utils/enquiryEmails");
const deliveries = require("../services/deliveries");
const { scrub } = require("../network/services/util");
const { protectInstitute, writableInstitute } = require("../network/services/auth");
const { discountFor, basePrice, applyDiscount } = require("../utils/institutePricing");

// Cart enquiries: registered institutes (Institute Network accounts) select
// products, review the cart and submit one enquiry. No payment is taken; the
// CoachingPromo team follows up. Store customers, admins and guests cannot
// submit: visitors use the existing quote forms instead.
//   GET    /api/enquiries/account          institute: prefill details
//   GET    /api/enquiries/mine             institute: its own enquiries (read-only status)
//   POST   /api/enquiries/validate-items   which cart products are still available (public)
//   POST   /api/enquiries                  institute: submit an enquiry (rate limited)
//   GET    /api/enquiries                  admin: search, filter, page
//   GET    /api/enquiries/team             admin: people enquiries can be assigned to
//   GET    /api/enquiries/:id              admin: full enquiry
//   PATCH  /api/enquiries/:id              admin: status / assignee
//   POST   /api/enquiries/:id/notes        admin: internal note
//   POST   /api/enquiries/:id/contact-log  admin: record a call, email or WhatsApp
//   POST   /api/enquiries/:id/resend-email admin: retry failed emails
const router = express.Router();

const SOURCE = "cart-enquiry";
const MAX_ITEMS = 50;
const MAX_QTY = 100000;
const DUPLICATE_WINDOW_MS = 5 * 60 * 1000;

// ---------- helpers ----------
const text = (value, max) => (typeof value === "string" ? value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim().slice(0, max) : "");
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Indian mobile: accepts +91 / 0 prefixes and separators, stores 10 digits.
function normaliseMobile(value) {
  let digits = String(value || "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

function profileFor(institute) {
  return {
    kind: "institute",
    instituteName: institute.name || "",
    contactName: institute.ownerName || "",
    email: institute.email || "",
    mobile: institute.phone || "",
    city: [institute.city, institute.state].filter(Boolean).join(", "),
  };
}

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function newReference(date = new Date()) {
  const ymd = date.toISOString().slice(2, 10).replace(/-/g, "");
  const bytes = crypto.randomBytes(5);
  const suffix = Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
  return `CPE-${ymd}-${suffix}`;
}

const itemKey = (item) => `${item.product}|${item.color || ""}|${item.size || ""}`;
const fingerprint = (items) => items.map((item) => `${itemKey(item)}|${item.qty}`).sort().join(";");
const publicResult = (lead, extra = {}) => ({
  success: true,
  id: lead._id,
  referenceNo: lead.referenceNo,
  emails: { institute: lead.emails?.institute?.status || "pending", admin: lead.emails?.admin?.status || "pending" },
  discountPct: lead.discount?.pct || 0,
  crm: "queued", // the page need not send the CRM copy itself
  ...extra,
});

async function findByIdempotencyKey(key) {
  return key ? Lead.findOne({ idempotencyKey: key }) : null;
}

const adminName = (user) => user?.name || user?.email || "Admin";
const validId = (req, res, next) => (mongoose.isValidObjectId(req.params.id) ? next() : res.status(400).json({ message: "Invalid enquiry id" }));

// ---------- public ----------

router.get("/account", protectInstitute, async (req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ account: profileFor(req.institute), discount: await discountFor(req.institute) });
});

// The institute's own enquiries. Internal notes, assignment, history and
// email diagnostics stay admin-only.
router.get("/mine", protectInstitute, async (req, res) => {
  const items = await Lead.find({ "account.institute": req.institute._id, source: SOURCE })
    .sort({ createdAt: -1 }).limit(200)
    .select("referenceNo status createdAt updatedAt items discount.pct message preferredContact")
    .lean();
  res.set("Cache-Control", "no-store");
  // Prices are returned only for items whose price is public in the catalogue.
  const publicItem = ({ name, slug, image, qty, quantityMode, color, size, priceShown, basePrice: base, unitPrice }) => ({
    name, slug, image, qty, quantityMode, color, size,
    ...(priceShown ? { basePrice: base, unitPrice } : {}),
  });
  res.json({
    items: items.map((lead) => ({ ...lead, status: lead.status || "New", discountPct: lead.discount?.pct || 0, discount: undefined, items: (lead.items || []).map(publicItem) })),
    discount: await discountFor(req.institute),
  });
});

router.post("/validate-items", rateLimit({ key: "enquiry-validate", windowMs: 60 * 1000, max: 60 }), async (req, res) => {
  const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).filter((id) => mongoose.isValidObjectId(id)).slice(0, 100);
  if (!ids.length) return res.json({ items: [] });
  try {
    const products = await Product.find({ _id: { $in: ids } }).select("name isActive catalogue.quantityMode");
    const found = new Map(products.map((product) => [String(product._id), product]));
    res.json({
      items: ids.map((id) => {
        const product = found.get(String(id));
        return { id, available: Boolean(product?.isActive), name: product?.name || null, quantityMode: product?.catalogue?.quantityMode || "quantity" };
      }),
    });
  } catch {
    res.status(500).json({ message: "Could not check your cart. Please try again." });
  }
});

router.post("/", rateLimit({ key: "enquiry-submit", windowMs: 10 * 60 * 1000, max: 10, message: "Too many enquiries. Please try again in a few minutes." }), protectInstitute, writableInstitute, async (req, res) => {
  const body = req.body || {};
  // Honeypot: bots fill every field. Pretend success, save nothing.
  if (text(body.website, 200)) return res.status(201).json({ success: true, referenceNo: newReference(), emails: {} });

  const idempotencyKey = text(req.headers["idempotency-key"] || body.idempotencyKey, 80);
  if (idempotencyKey && !/^[A-Za-z0-9_-]{8,80}$/.test(idempotencyKey)) return res.status(400).json({ message: "Invalid idempotency key" });

  try {
    const repeat = await findByIdempotencyKey(idempotencyKey);
    if (repeat) return res.status(200).json(publicResult(repeat, { duplicate: true }));

    // Field validation, all server-side.
    const errors = {};
    const instituteName = text(body.instituteName, 160);
    const contactName = text(body.contactName, 120);
    const email = text(body.email, 160).toLowerCase();
    const mobile = normaliseMobile(body.mobile);
    const city = text(body.city, 120);
    const message = text(body.message, 2000);
    const preferredContact = Lead.CONTACT_METHODS.includes(body.preferredContact) ? body.preferredContact : "";
    if (instituteName.length < 2) errors.instituteName = "Please enter your institute name";
    if (contactName.length < 2) errors.contactName = "Please enter the contact person's name";
    if (!EMAIL_RE.test(email)) errors.email = "Please enter a valid email address";
    if (!mobile) errors.mobile = "Please enter a valid 10-digit mobile number";
    if (city.length < 2) errors.city = "Please enter your city or location";

    // Items: merge duplicates, bound quantities.
    const merged = new Map();
    for (const raw of (Array.isArray(body.items) ? body.items : []).slice(0, MAX_ITEMS * 2)) {
      if (!mongoose.isValidObjectId(raw?.product)) continue;
      const item = { product: String(raw.product), color: text(raw.color, 60), size: text(raw.size, 30) };
      const qty = Math.floor(Number(raw.qty));
      const units = Number.isFinite(qty) && qty > 0 ? Math.min(qty, MAX_QTY) : 1;
      const existing = merged.get(itemKey(item));
      if (existing) existing.qty = Math.min(existing.qty + units, MAX_QTY);
      else merged.set(itemKey(item), { ...item, qty: units });
    }
    const requested = [...merged.values()];
    if (!requested.length) errors.items = "Your cart is empty. Please add at least one product or service.";
    if (requested.length > MAX_ITEMS) errors.items = `Please send at most ${MAX_ITEMS} different products in one enquiry.`;
    if (Object.keys(errors).length) return res.status(400).json({ message: Object.values(errors)[0], errors });

    // Products must exist and be active. Names and images come from the database.
    const products = await Product.find({ _id: { $in: [...new Set(requested.map((item) => item.product))] } }).select("name slug images isActive price salePrice catalogue.quantityMode catalogue.showPrice");
    const byId = new Map(products.map((product) => [String(product._id), product]));
    const unavailable = requested.filter((item) => !byId.get(item.product)?.isActive).map((item) => item.product);
    if (unavailable.length) {
      return res.status(409).json({ code: "unavailable_items", message: "Some products in your cart are no longer available. Please remove them and try again.", unavailable: [...new Set(unavailable)] });
    }
    const discount = await discountFor(req.institute);
    const items = requested.map((item) => {
      const product = byId.get(item.product);
      const json = product.toJSON();
      const image = (json.images || []).find((media) => media?.type !== "video") || json.images?.[0];
      const quantityMode = product.catalogue?.quantityMode === "selection" ? "selection" : "quantity";
      return {
        product: product._id, name: product.name, slug: product.slug, image: image?.url || "",
        qty: quantityMode === "selection" ? 1 : item.qty, quantityMode,
        color: item.color, size: item.size,
        basePrice: basePrice(product), unitPrice: applyDiscount(basePrice(product), discount.pct),
        priceShown: product.catalogue?.showPrice === true,
      };
    });

    // A second submit of the same enquiry (no key, e.g. a new tab) within a few minutes is the same enquiry.
    const recent = await Lead.find({ source: SOURCE, "account.institute": req.institute._id, createdAt: { $gte: new Date(Date.now() - DUPLICATE_WINDOW_MS) } }).sort({ createdAt: -1 }).limit(5);
    const sameItems = recent.find((lead) => fingerprint(lead.items.map((item) => ({ product: String(item.product), color: item.color, size: item.size, qty: item.qty }))) === fingerprint(items.map((item) => ({ ...item, product: String(item.product) }))));
    if (sameItems) return res.status(200).json(publicResult(sameItems, { duplicate: true }));

    const units = items.reduce((sum, item) => sum + (item.quantityMode === "selection" ? 0 : item.qty), 0);
    let lead;
    for (let attempt = 0; attempt < 5 && !lead; attempt += 1) {
      const referenceNo = newReference();
      const crmLines = [`Enquiry ${referenceNo}`, ...items.map((item) => { const variant = [item.color, item.size].filter((value) => value && value !== "Default").join(", "); return `- ${item.quantityMode === "selection" ? "Selected" : `${item.qty} x`} ${item.name}${variant ? ` (${variant})` : ""}`; }), message && `Notes: ${message}`];
      try {
        lead = await Lead.create({
          referenceNo,
          // The CRM copy, saved with the enquiry and sent in the background.
          outbox: [deliveries.crmMessage({ name: contactName, email, phone: mobile, companyname: instituteName, location: city, message: crmLines.filter(Boolean).join("\n").slice(0, 5000), formName: "Institute cart enquiry", externalId: `enquiry-${referenceNo}` })],
          emailRetryAt: new Date(Date.now() + EMAIL_RETRY_DELAY),
          source: SOURCE,
          name: contactName,
          companyname: instituteName,
          email,
          mobile,
          location: city,
          message,
          preferredContact,
          productInterest: `Cart enquiry: ${items.length} item${items.length === 1 ? "" : "s"}${units ? `, ${units} units` : ""}`.slice(0, 300),
          items,
          discount,
          status: "New",
          account: { kind: "institute", institute: req.institute._id },
          ...(idempotencyKey ? { idempotencyKey } : {}),
          history: [{ action: "submitted", to: "New", byName: contactName }],
          emails: { institute: { status: "pending" }, admin: { status: "pending" } },
        });
      } catch (error) {
        if (error?.code !== 11000) throw error;
        // A concurrent request with the same key won: return its enquiry.
        if (error.keyPattern?.idempotencyKey) {
          const winner = await findByIdempotencyKey(idempotencyKey);
          if (winner) return res.status(200).json(publicResult(winner, { duplicate: true }));
        }
        // Otherwise a reference number collided: try another.
      }
    }
    if (!lead) return res.status(500).json({ message: "Could not save your enquiry. Please try again." });

    // The enquiry is saved. Email failures are recorded and retried.
    deliveries.sendOutbox(lead);
    try { await sendEnquiryEmails(lead); } catch (error) { console.error(`[enquiry ${lead.referenceNo}] email step failed:`, error.message); }
    return res.status(201).json(publicResult(lead));
  } catch (error) {
    console.error("Enquiry submission failed:", scrub(error.message));
    return res.status(500).json({ message: "Could not save your enquiry. Please try again, or call us on +91 87507 08222." });
  }
});

// ---------- admin ----------

router.get("/team", protect, admin, async (req, res) => {
  const team = await User.find({ role: "admin" }).select("name email").sort({ name: 1 });
  res.json({ team });
});

router.get("/", protect, admin, async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 25));
    const base = {};
    if (req.query.type === "cart") base.source = SOURCE;
    if (req.query.type === "other") base.source = { $ne: SOURCE };
    if (req.query.assigned === "unassigned") base.assignedTo = { $exists: false };
    else if (req.query.assigned === "me") base.assignedTo = req.user._id;
    else if (mongoose.isValidObjectId(req.query.assigned)) base.assignedTo = new mongoose.Types.ObjectId(String(req.query.assigned));
    const from = req.query.from ? new Date(req.query.from) : null;
    const to = req.query.to ? new Date(req.query.to) : null;
    if ((from && !Number.isNaN(from.getTime())) || (to && !Number.isNaN(to.getTime()))) {
      base.createdAt = {};
      if (from && !Number.isNaN(from.getTime())) base.createdAt.$gte = from;
      if (to && !Number.isNaN(to.getTime())) base.createdAt.$lte = new Date(to.getTime() + 24 * 60 * 60 * 1000 - 1);
    }
    const term = text(req.query.q, 100);
    if (term) {
      const pattern = new RegExp(escapeRegex(term), "i");
      base.$or = ["referenceNo", "name", "companyname", "email", "mobile", "location", "productInterest", "items.name"].map((field) => ({ [field]: pattern }));
    }
    const query = { ...base };
    const status = text(req.query.status, 40);
    // Leads created before the status field existed count as New.
    if (status && Lead.STATUSES.includes(status)) Object.assign(query, status === "New" ? { $and: [{ $or: [{ status: "New" }, { status: { $exists: false } }] }] } : { status });

    const [items, total, statusCounts] = await Promise.all([
      Lead.find(query).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit)
        .select("referenceNo source name companyname email mobile location productInterest items status assignedTo createdAt emails message notes discount")
        .populate("assignedTo", "name email").lean(),
      Lead.countDocuments(query),
      Lead.aggregate([{ $match: base }, { $group: { _id: { $ifNull: ["$status", "New"] }, count: { $sum: 1 } } }]),
    ]);
    const counts = Object.fromEntries(Lead.STATUSES.map((value) => [value, 0]));
    for (const row of statusCounts) counts[row._id] = (counts[row._id] || 0) + row.count;
    res.json({
      items: items.map(({ notes, ...lead }) => ({ ...lead, status: lead.status || "New", notesCount: notes?.length || 0 })),
      page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)), counts, statuses: Lead.STATUSES,
    });
  } catch (error) {
    console.error("Enquiry list failed:", scrub(error.message));
    res.status(500).json({ message: "Could not load enquiries" });
  }
});

async function loadDetail(id) {
  const lead = await Lead.findById(id)
    .populate("assignedTo", "name email")
    .populate("account.user", "name email")
    .populate("account.institute", "name slug city state type status email phone ownerName")
    .populate({ path: "items.product", select: "name slug isActive category subcategory", populate: [{ path: "category", select: "slug" }, { path: "subcategory", select: "slug" }] })
    .lean();
  if (lead) lead.status = lead.status || "New";
  return lead;
}

router.get("/:id", protect, admin, validId, async (req, res) => {
  const lead = await loadDetail(req.params.id);
  if (!lead) return res.status(404).json({ message: "Enquiry not found" });
  res.json({ enquiry: lead, statuses: Lead.STATUSES });
});

router.patch("/:id", protect, admin, validId, async (req, res) => {
  try {
    const lead = await Lead.findById(req.params.id).populate("assignedTo", "name email");
    if (!lead) return res.status(404).json({ message: "Enquiry not found" });
    const by = { by: req.user._id, byName: adminName(req.user) };
    const { status, assignedTo } = req.body || {};
    let changed = false;
    if (status !== undefined) {
      if (!Lead.STATUSES.includes(status)) return res.status(400).json({ message: `Status must be one of: ${Lead.STATUSES.join(", ")}` });
      const previous = lead.status || "New";
      if (status !== previous) { lead.status = status; lead.history.push({ action: "status", from: previous, to: status, ...by }); changed = true; }
    }
    if (assignedTo !== undefined) {
      const previous = lead.assignedTo ? adminName(lead.assignedTo) : "Unassigned";
      if (assignedTo === null || assignedTo === "") {
        if (lead.assignedTo) { lead.assignedTo = undefined; lead.history.push({ action: "assigned", from: previous, to: "Unassigned", ...by }); changed = true; }
      } else {
        if (!mongoose.isValidObjectId(assignedTo)) return res.status(400).json({ message: "Invalid team member" });
        const member = await User.findOne({ _id: assignedTo, role: "admin" }).select("name email");
        if (!member) return res.status(400).json({ message: "Enquiries can only be assigned to admin team members" });
        if (String(lead.assignedTo?._id || lead.assignedTo || "") !== String(member._id)) {
          lead.assignedTo = member._id; lead.history.push({ action: "assigned", from: previous, to: adminName(member), ...by }); changed = true;
        }
      }
    }
    if (changed) await lead.save();
    res.json({ enquiry: await loadDetail(lead._id) });
  } catch (error) {
    console.error("Enquiry update failed:", scrub(error.message));
    res.status(500).json({ message: "Could not update the enquiry" });
  }
});

router.post("/:id/notes", protect, admin, validId, async (req, res) => {
  const note = text(req.body?.text, 2000);
  if (!note) return res.status(400).json({ message: "Please write a note" });
  const lead = await Lead.findById(req.params.id);
  if (!lead) return res.status(404).json({ message: "Enquiry not found" });
  lead.notes.push({ text: note, author: req.user._id, authorName: adminName(req.user) });
  lead.history.push({ action: "note", by: req.user._id, byName: adminName(req.user) });
  await lead.save();
  res.status(201).json({ enquiry: await loadDetail(lead._id) });
});

const CONTACT_CHANNELS = { email: "Email", whatsapp: "WhatsApp", phone: "Phone call" };
router.post("/:id/contact-log", protect, admin, validId, async (req, res) => {
  const channel = req.body?.channel;
  if (!CONTACT_CHANNELS[channel]) return res.status(400).json({ message: "Unknown contact channel" });
  const lead = await Lead.findById(req.params.id);
  if (!lead) return res.status(404).json({ message: "Enquiry not found" });
  lead.history.push({ action: "contacted", to: CONTACT_CHANNELS[channel], by: req.user._id, byName: adminName(req.user) });
  await lead.save();
  res.status(201).json({ enquiry: await loadDetail(lead._id) });
});

router.post("/:id/resend-email", protect, admin, validId, rateLimit({ key: "enquiry-resend", windowMs: 60 * 1000, max: 10 }), async (req, res) => {
  const lead = await Lead.findById(req.params.id);
  if (!lead) return res.status(404).json({ message: "Enquiry not found" });
  if (lead.source !== SOURCE || !lead.referenceNo) return res.status(400).json({ message: "Only cart enquiries send confirmation emails" });
  const requested = Array.isArray(req.body?.targets) ? req.body.targets.filter((target) => ["institute", "admin"].includes(target)) : [];
  const targets = requested.length ? requested : ["institute", "admin"].filter((target) => lead.emails?.[target]?.status !== "sent");
  if (!targets.length) return res.json({ results: {}, enquiry: await loadDetail(lead._id), message: "Both emails have already been sent" });
  // A retry may send again even if the previous attempt was recorded as sent, when explicitly requested.
  const again = requested.some((target) => lead.emails?.[target]?.status === "sent") ? `:${Date.now()}` : "";
  for (const target of requested) if (lead.emails?.[target]) lead.emails[target].status = "pending";
  const results = await sendEnquiryEmails(lead, targets, again);
  lead.history.push({ action: "email-retry", to: Object.entries(results).map(([target, status]) => `${target}: ${status}`).join(", "), by: req.user._id, byName: adminName(req.user) });
  await lead.save();
  res.json({ results, enquiry: await loadDetail(lead._id) });
});

module.exports = router;
module.exports.normaliseMobile = normaliseMobile;
module.exports.newReference = newReference;
