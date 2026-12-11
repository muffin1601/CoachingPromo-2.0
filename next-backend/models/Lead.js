const mongoose = require("mongoose");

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
      enum: ["New", "Contacted", "Closed"],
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
        qty: { type: Number, min: 1 },
        color: { type: String, maxlength: 60 },
        size: { type: String, maxlength: 30 },
      },
    ],
  },
  {
    timestamps: true,
  }
);

const Lead = mongoose.model("Lead", leadSchema);

module.exports = Lead;
