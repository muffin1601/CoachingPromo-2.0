const mongoose = require("mongoose");

// Outbox: one record per message that must reach another service (the CRM or
// the sales inbox). Written before the visitor is told their enquiry was
// received, and worked through by services/deliveries.js, so an outage or a
// restart delays a message instead of losing it.
//
//   pending   waiting for its first or next attempt
//   sending   claimed by a worker until lockedUntil
//   sent      accepted by the other service
//   failed    refused, or still failing after the last automatic attempt
//   uncertain may already have been delivered; a person must decide
//   dismissed closed by an admin; can still be sent for 30 days
const STATUSES = ["pending", "sending", "sent", "failed", "uncertain", "dismissed"];

const deliverySchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true, maxlength: 160 }, // same key = same message
  kind: { type: String, enum: ["crm", "email"], required: true },
  label: { type: String, default: "", maxlength: 100 },
  reference: { type: String, default: "", maxlength: 60 },
  lead: { type: mongoose.Schema.Types.ObjectId, ref: "Lead", index: true },
  status: { type: String, enum: STATUSES, default: "pending" },
  attempts: { type: Number, default: 0 },
  nextAttemptAt: { type: Date, default: Date.now },
  lockedUntil: Date,
  lockToken: { type: String, select: false },
  firstAmbiguousAt: Date, // first attempt that may have arrived without an answer
  lastError: { type: String, default: "", maxlength: 300 },
  sentAt: Date,
  // Customer details: never returned by the API. Erased once delivered, or with
  // the record 30 days after it was closed. Undelivered messages never expire.
  payload: { type: mongoose.Schema.Types.Mixed, select: false },
  attachment: { type: Buffer, select: false },
  attachmentBytes: { type: Number, default: 0 },
  expiresAt: { type: Date, expires: 0 }, // MongoDB deletes the record at this time
}, { timestamps: true });
deliverySchema.index({ status: 1, nextAttemptAt: 1 });

module.exports = mongoose.model("Delivery", deliverySchema);
