const mongoose = require("mongoose");

// Every website enquiry: popups, chatbot, contact forms and cart enquiries.
// Cart enquiries (source "cart-enquiry") also carry a reference number, the
// selected products, the submitting account, follow-up notes, an audit
// history and the delivery status of both notification emails.
// All fields added after the first release are optional, so older leads
// remain valid without a data migration.

const STATUSES = ["New", "Contacted", "Discussion in Progress", "Quotation Shared", "Converted", "Not Interested", "Closed"];
const EMAIL_STATUSES = ["pending", "sent", "failed", "skipped"];
const CONTACT_METHODS = ["", "phone", "whatsapp", "email"];

const emailStateSchema = new mongoose.Schema({
  status: { type: String, enum: EMAIL_STATUSES, default: "pending" },
  attempts: { type: Number, default: 0 },
  lastError: { type: String, default: "", maxlength: 500 },
  sentAt: Date,
}, { _id: false });

const leadSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Please provide your name"],
    },
    email: {
      type: String,
      default: "",
    },
    mobile: {
      type: String,
      default: "",
    },
    productInterest: {
      type: String,
      default: "General Offer",
    },
    status: {
      type: String,
      enum: STATUSES,
      default: "New",
    },
    // Optional quote-request details (cart enquiries). Older leads simply omit them.
    source: { type: String, default: "", maxlength: 40 },
    companyname: { type: String, default: "", maxlength: 160 },
    location: { type: String, default: "", maxlength: 120 },
    message: { type: String, default: "", maxlength: 3000 },
    items: [
      {
        _id: false,
        product: { type: mongoose.Schema.Types.ObjectId, ref: "Product" },
        name: { type: String, maxlength: 200 },
        slug: { type: String, maxlength: 200 },
        image: { type: String, maxlength: 500 },
        qty: { type: Number, min: 1 },
        quantityMode: { type: String, enum: ["quantity", "selection"], default: "quantity" },
        color: { type: String, maxlength: 60 },
        size: { type: String, maxlength: 30 },
        // Cart enquiries: prices when the enquiry was sent (rupees, per unit).
        // basePrice = public price (sale price if any); unitPrice = after the
        // institute discount. Shown to the institute only when priceShown.
        basePrice: { type: Number, min: 0 },
        unitPrice: { type: Number, min: 0 },
        priceShown: { type: Boolean },
      },
    ],
    // Registered-institute discount in effect when the enquiry was sent.
    discount: {
      pct: { type: Number, min: 0, max: 90 },
      offerPct: { type: Number, min: 0, max: 90 },
      eligible: { type: Boolean },
      instituteStatus: { type: String, maxlength: 20 },
    },

    // ---- Enquiry checkout (cart) fields ----
    referenceNo: { type: String, maxlength: 30 },
    preferredContact: { type: String, enum: CONTACT_METHODS, default: "" },
    // Who submitted it, when signed in: a store account or a network institute.
    account: {
      kind: { type: String, enum: ["", "user", "institute"], default: "" },
      user: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      institute: { type: mongoose.Schema.Types.ObjectId, ref: "Institute" },
    },
    // Same key from a retried or double-clicked submit returns the first enquiry.
    idempotencyKey: { type: String, maxlength: 80, select: false },
    // Messages not yet moved to the delivery queue (services/deliveries.js).
    outbox: { type: [mongoose.Schema.Types.Mixed], default: undefined, select: false },
    // Cart enquiries: when to try unsent emails again.
    emailRetryAt: { type: Date, select: false },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    notes: [{
      text: { type: String, required: true, maxlength: 2000 },
      author: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      authorName: { type: String, maxlength: 120 },
      createdAt: { type: Date, default: Date.now },
    }],
    history: [{
      _id: false,
      action: { type: String, maxlength: 40 },
      from: { type: String, maxlength: 120 },
      to: { type: String, maxlength: 120 },
      byName: { type: String, maxlength: 120 },
      by: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      at: { type: Date, default: Date.now },
    }],
    emails: {
      institute: { type: emailStateSchema, default: undefined },
      admin: { type: emailStateSchema, default: undefined },
    },
  },
  {
    timestamps: true,
  }
);

leadSchema.index({ referenceNo: 1 }, { unique: true, partialFilterExpression: { referenceNo: { $type: "string" } } });
leadSchema.index({ idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } });
leadSchema.index({ createdAt: -1 });
leadSchema.index({ createdAt: 1 }, { partialFilterExpression: { outbox: { $exists: true } } });
leadSchema.index({ emailRetryAt: 1 }, { partialFilterExpression: { emailRetryAt: { $exists: true } } });
leadSchema.index({ status: 1, createdAt: -1 });
leadSchema.index({ assignedTo: 1, createdAt: -1 });

const Lead = mongoose.model("Lead", leadSchema);
Lead.STATUSES = STATUSES;
Lead.CONTACT_METHODS = CONTACT_METHODS;

module.exports = Lead;
