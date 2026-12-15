const express = require("express");
const router = express.Router();
const { protect, admin } = require("../middleware/authMiddleware");
const { Resend } = require('resend');
const Lead = require("../models/Lead");
const mongoose = require("mongoose");
const rateLimit = require("../network/services/rateLimit");

const resend = new Resend(process.env.RESEND_API_KEY);


// @desc    Create a new lead (enquiry)
// @route   POST /api/leads
// @access  Public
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
    });

    const savedLead = await lead.save();

    // 2. Send Email Notification
    try {
      // Callers that send their own email (e.g. with a design PDF) pass notify: false.
      if (req.body.notify === false) {
        // Lead saved; the caller emails the sales team itself.
      } else if (process.env.RESEND_API_KEY) {
        const emailRes = await resend.emails.send({
          from: process.env.EMAIL_FROM,
          to: process.env.EMAIL_TO,
          ...(lead.email ? { reply_to: lead.email } : {}),
          subject: items.length ? "New Quote Request - CoachingPromo" : `New Enquiry${lead.source ? ` (${lead.source})` : ""} - CoachingPromo`,
          text: `
            New lead from the CoachingPromo website${lead.source ? ` (${lead.source})` : ""}:

            Name: ${lead.name}
            Email: ${lead.email || "-"}
            Mobile: ${lead.mobile || "-"}
            Interest: ${lead.productInterest || "General enquiry"}
            ${lead.companyname ? `Institute: ${lead.companyname}` : ""}
            ${lead.location ? `City: ${lead.location}` : ""}
            ${items.length ? `Products:\n${items.map((item) => `  - ${item.qty} x ${item.name}${item.color && item.color !== "Default" ? `, ${item.color}` : ""}${item.size && item.size !== "Default" ? `, ${item.size}` : ""}`).join("\n")}` : ""}
            ${lead.message ? `Notes: ${lead.message}` : ""}
            
            Please follow up with the lead.
          `,
        });
        // Resend reports failures in the result instead of throwing. The lead is saved either way.
        if (emailRes?.error) console.error("Lead email failed:", emailRes.error.message || emailRes.error);
      } else {
        console.warn("RESEND_API_KEY missing, skipping email.");
      }
    } catch (emailErr) {
      console.error("Email notification failed:", emailErr.message);
    }

    // Only the id is echoed back to the (public) caller.
    res.status(201).json({ success: true, lead: { _id: savedLead._id } });


  } catch (err) {
    res.status(500).json({ message: "Server error", error: err.message });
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
