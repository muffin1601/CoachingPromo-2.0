const express = require("express");
const router = express.Router();
const { protect, admin } = require("../middleware/authMiddleware");
const Lead = require("../models/Lead");
const mongoose = require("mongoose");
const rateLimit = require("../network/services/rateLimit");
const deliveries = require("../services/deliveries");
const { scrub } = require("../network/services/util");

// New enquiry email for the sales team.
const salesText = (lead, items, closing = "Please follow up with the lead.") => `
            New lead from the CoachingPromo website${lead.source ? ` (${lead.source})` : ""}:

            Name: ${lead.name}
            Email: ${lead.email || "-"}
            Mobile: ${lead.mobile || "-"}
            Interest: ${lead.productInterest || "General enquiry"}
            ${lead.companyname ? `Institute: ${lead.companyname}` : ""}
            ${lead.location ? `City: ${lead.location}` : ""}
            ${items.length ? `Products:\n${items.map((item) => `  - ${item.qty} x ${item.name}${item.color && item.color !== "Default" ? `, ${item.color}` : ""}${item.size && item.size !== "Default" ? `, ${item.size}` : ""}`).join("\n")}` : ""}
            ${lead.message ? `Notes: ${lead.message}` : ""}

            ${closing}
          `;
const DESIGN_WAIT = 15 * 60 * 1000;

// @desc    Create a new lead (enquiry)
// @route   POST /api/leads
// @access  Public
// The lead is saved together with the messages it causes (sales email, CRM
// copy), which are then sent and retried in the background. An Idempotency-Key
// header makes a repeated request return the first lead.
// `crm: "queued"` tells the page that it need not send the CRM copy itself.
router.post("/", rateLimit({ key: "lead", windowMs: 10 * 60 * 1000, max: 10, message: "Too many enquiries. Please try again in a few minutes." }), async (req, res) => {
  try {
    const { name, email, mobile, productInterest } = req.body;

    // A lead needs a name and at least one way to reach the person.
    if (!name || (!email && !mobile)) {
      return res.status(400).json({ message: "Please share your name and a phone number or email" });
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email))) {
      return res.status(400).json({ message: "Please enter a valid email" });
    }
    if (mobile && String(mobile).replace(/\D/g, "").length < 10) {
      return res.status(400).json({ message: "Please enter a valid phone number" });
    }

    // Optional quote details from the cart. Only names, quantities and options
    // are kept: no prices, since quotes are prepared by the sales team.
    const text = (value, max) => (typeof value === "string" ? value.trim().slice(0, max) : "");
    const items = (Array.isArray(req.body.items) ? req.body.items : []).slice(0, 100).map((item) => ({
      product: mongoose.isValidObjectId(item?.product) ? item.product : undefined,
      name: text(item?.name, 200),
      qty: Number.isInteger(Number(item?.qty)) && Number(item.qty) > 0 ? Math.min(Number(item.qty), 1000000) : 1,
      color: text(item?.color, 60),
      size: text(item?.size, 30),
    })).filter((item) => item.name);

    const requestKey = text(req.headers["idempotency-key"], 80);
    if (requestKey && !/^[A-Za-z0-9_-]{8,70}$/.test(requestKey)) return res.status(400).json({ message: "Invalid idempotency key" });
    const idempotencyKey = requestKey ? `lead:${requestKey}` : undefined;
    const reply = (lead, status) => res.status(status).json({ success: true, lead: { _id: lead._id }, crm: "queued" });
    const existing = idempotencyKey && await Lead.findOne({ idempotencyKey }).select("_id").lean();
    if (existing) return reply(existing, 200);

    const lead = new Lead({
      name: text(name, 120),
      email: text(email, 160),
      mobile: text(mobile, 20),
      productInterest: text(productInterest, 300) || undefined,
      source: text(req.body.source, 40),
      companyname: text(req.body.companyname, 160),
      location: text(req.body.location, 120),
      message: text(req.body.message, 3000),
      items,
      idempotencyKey,
    });

    const contact = { replyTo: lead.email || undefined };
    lead.outbox = [];
    // Callers that send their own email (the design PDF) pass notify: false. If
    // that email never arrives, sales still hear about the lead.
    if (req.body.notify !== false) {
      lead.outbox.push({ key: `lead-email:${lead._id}`, kind: "email", label: "Sales email", payload: { ...contact, subject: items.length ? "New Quote Request - CoachingPromo" : `New Enquiry${lead.source ? ` (${lead.source})` : ""} - CoachingPromo`, text: salesText(lead, items) } });
    } else if (requestKey) {
      lead.outbox.push({ key: `design-missing:${requestKey}`, kind: "email", label: "Sales email (design not received)", delay: DESIGN_WAIT, payload: { ...contact, subject: "New Enquiry (design not received) - CoachingPromo", text: salesText(lead, items, "The customer made a design, but the PDF did not reach us. Please ask them to send the PDF they downloaded.") } });
    }
    // Stored even if the CRM settings are missing: it waits until they are set.
    lead.outbox.push(deliveries.crmMessage({
      name: lead.name, companyname: lead.companyname, email: lead.email, phone: lead.mobile, location: lead.location,
      message: [lead.message, ...items.map((item) => `- ${item.qty} x ${item.name}`)].filter(Boolean).join("\n").slice(0, 5000),
      productName: lead.productInterest, quantity: text(String(req.body.quantity ?? ""), 50) || undefined,
      pageUrl: text(req.body.pageUrl, 1000) || undefined, formName: lead.source || "Website",
      // The page uses the same id if it has to send the copy itself.
      externalId: requestKey ? `web-${requestKey}` : `lead-${lead._id}`,
    }));

    try {
      await lead.save();
    } catch (error) {
      // The same request arrived twice at once: the other one saved it.
      const winner = error?.code === 11000 && idempotencyKey && await Lead.findOne({ idempotencyKey }).select("_id").lean();
      if (winner) return reply(winner, 200);
      throw error;
    }
    deliveries.sendOutbox(lead);
    // Only the id is echoed back to the (public) caller.
    return reply(lead, 201);
  } catch (err) {
    console.error("Lead not saved:", scrub(err.message));
    res.status(500).json({ message: "Your enquiry could not be saved. Please try again." });
  }
});

// @desc    Get all leads (admin potentially)
// @route   GET /api/leads
// @access  Private/Admin
router.get("/", protect, admin, async (req, res) => {
  try {
    const leads = await Lead.find({}).sort({ createdAt: -1 });
    res.json(leads);
  } catch (err) {
    res.status(500).json({ message: "Server error", error: err.message });
  }
});

// @desc    Update an enquiry's follow-up status (New / Contacted / Closed)
// @route   PATCH /api/leads/:id/status
// @access  Private/Admin
const LEAD_STATUSES = Lead.schema.path("status").enumValues;
router.patch("/:id/status", protect, admin, async (req, res) => {
  const { status } = req.body || {};
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: "Invalid enquiry id" });
  if (!LEAD_STATUSES.includes(status)) return res.status(400).json({ message: `Status must be one of: ${LEAD_STATUSES.join(", ")}` });
  try {
    const lead = await Lead.findById(req.params.id);
    if (!lead) return res.status(404).json({ message: "Enquiry not found" });
    const previous = lead.status || "New";
    if (previous !== status) {
      lead.status = status;
      lead.history.push({ action: "status", from: previous, to: status, by: req.user._id, byName: req.user.name || req.user.email || "Admin" });
      await lead.save();
    }
    res.json({ _id: lead._id, status: lead.status });
  } catch (err) {
    res.status(500).json({ message: "Server error" });
  }
});

module.exports = router;
