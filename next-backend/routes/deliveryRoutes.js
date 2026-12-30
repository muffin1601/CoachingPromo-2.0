const express = require("express");
const mongoose = require("mongoose");
const Delivery = require("../models/Delivery");
const Lead = require("../models/Lead");
const { protect, admin } = require("../middleware/authMiddleware");
const deliveries = require("../services/deliveries");

// Messages that have not reached the CRM or the sales inbox (admin only).
//   GET  /api/deliveries              messages that need attention or are being retried
//   GET  /api/deliveries?closed=1     messages closed in the last 30 days
//   POST /api/deliveries/:id/retry    send now; { confirmed: true } if it may arrive twice
//   POST /api/deliveries/:id/dismiss  close it, e.g. after finding it in the inbox
const router = express.Router();
router.use(protect, admin);

router.get("/", async (req, res) => {
  const filter = req.query.closed ? { status: "dismissed" } : deliveries.attentionFilter();
  const [items, total] = await Promise.all([
    Delivery.find(filter).sort({ status: 1, createdAt: -1 }).limit(100).populate("lead", "name companyname referenceNo").lean(),
    Delivery.countDocuments(filter),
  ]);
  res.set("Cache-Control", "no-store");
  res.json({ items, total, crmConfigured: deliveries.crmConfigured(), emailConfigured: deliveries.emailConfigured() });
});

const act = (name, run) => async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: "Invalid id" });
  const before = await Delivery.findById(req.params.id).select("kind status").lean();
  if (!before) return res.status(404).json({ message: "Message not found" });
  if (name === "retry") {
    if (!(before.kind === "crm" ? deliveries.crmConfigured() : deliveries.emailConfigured())) return res.status(409).json({ message: `The ${before.kind === "crm" ? "CRM" : "email"} settings are missing on the backend. The message is kept.` });
    if (["uncertain", "dismissed"].includes(before.status) && req.body?.confirmed !== true) return res.status(409).json({ code: "confirm", message: "This message may already have arrived. Check first, then confirm to send it again." });
  }
  const result = await run(req.params.id, { confirmed: req.body?.confirmed === true });
  if (!result) return res.status(409).json({ message: "This message is being sent or has already been handled" });
  const delivery = await Delivery.findById(req.params.id).lean();
  if (delivery.lead) await Lead.updateOne({ _id: delivery.lead }, { $push: { history: { action: `delivery-${name}`, to: `${delivery.kind}: ${delivery.status}`, by: req.user._id, byName: req.user.name || req.user.email || "Admin", at: new Date() } } });
  return res.json({ delivery });
};
router.post("/:id/retry", act("retry", deliveries.retry));
router.post("/:id/dismiss", act("dismiss", deliveries.dismiss));

module.exports = router;
