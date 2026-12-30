const express = require('express');
const multer = require('multer');
const crypto = require('node:crypto');
const rateLimit = require('../network/services/rateLimit');
const { scrub } = require('../network/services/util');
const deliveries = require('../services/deliveries');
const Delivery = require('../models/Delivery');
const Lead = require('../models/Lead');
const { designPdfProblem, MAX_PDF_BYTES } = require('../utils/designPdf');
const router = express.Router();

// The design customiser posts multipart/form-data with the generated PDF;
// other forms post JSON. Only a single PDF of up to 10 MB is accepted.
const pdfUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PDF_BYTES, files: 1, fields: 20, fieldSize: 20 * 1024 },
  fileFilter: (req, file, callback) => (file.mimetype === "application/pdf" ? callback(null, true) : callback(new Error("PDF only"))),
});
const acceptPdf = (req, res, next) => pdfUpload.single("pdf")(req, res, (error) => (error ? res.status(400).json({ success: false, error: "Attachment must be a PDF of 10 MB or less" }) : next()));

router.post("/send-email", rateLimit({ key: "send-email", windowMs: 10 * 60 * 1000, max: 15 }), acceptPdf, async (req, res) => {
  const text = (value, max) => (typeof value === "string" ? value.trim().slice(0, max) : "");
  const line = (value, max) => text(value, max).replace(/\s+/g, " ");
  const name = line(req.body?.name, 120);
  const email = line(req.body?.email, 160);
  const phone = line(req.body?.phone, 20);
  const companyname = line(req.body?.companyname, 160);
  const location = line(req.body?.location, 120);
  const product = line(req.body?.product, 300);
  const quantity = line(req.body?.quantity, 20);
  const message = text(req.body?.message, 3000);

  // Sales can only act on an enquiry they can reply to.
  if (!phone && !email) return res.status(400).json({ success: false, error: "Please share a phone number or email" });
  if (phone && phone.replace(/\D/g, "").length < 10) return res.status(400).json({ success: false, error: "Please enter a valid phone number" });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return res.status(400).json({ success: false, error: "Please enter a valid email" });
  // The declared file type is the sender's claim; check the content as well.
  const problem = req.file && designPdfProblem(req.file.buffer);
  if (problem) return res.status(400).json({ success: false, error: problem });
  // `submission` identifies this request and `lead` the enquiry it belongs to
  // (its Idempotency-Key), so a repeated request is not sent twice.
  const id = (value) => (typeof value === "string" && /^[A-Za-z0-9_-]{8,70}$/.test(value) ? value : "");
  const submission = id(req.body?.submission) || crypto.randomUUID();
  const leadKey = id(req.body?.lead);

  let sizes = "";
  try {
    const parsed = typeof req.body?.sizes === "string" ? JSON.parse(req.body.sizes) : req.body?.sizes;
    if (parsed && typeof parsed === "object") sizes = Object.entries(parsed).slice(0, 30).filter(([, qty]) => Number(qty) > 0).map(([size, qty]) => `${line(size, 20)}: ${Number(qty)}`).join(", ");
  } catch { /* ignore malformed sizes */ }
  const delivery = {
    key: `design:${submission}`, kind: "email", label: req.file ? "Design PDF" : "Sales email",
    payload: {
      replyTo: email || undefined,
      subject: "New Enquiry from CoachingPromo",
      text: `
        Hi Team,

        You have received a new inquiry through Coachingpromo.in. Please find the details below:

        Name: ${name || "-"}
        Company: ${companyname || "-"}
        Email: ${email || "-"}
        Phone: ${phone || "-"}
        Location: ${location || "-"}
        ${product ? `Product: ${product}` : ""}
        ${quantity ? `Quantity: ${quantity}` : ""}
        Message: ${message || "-"}
        ${sizes ? `Sizes: ${sizes}` : ""}
        ${req.file ? "The customer's design is attached as a PDF." : ""}

        Please reach out to the user as soon as possible.

        Best regards,
        CoachingPromo
      `,
    },
    attachment: req.file?.buffer,
  };
  // Stored first, then sent in the background and retried if email is down.
  try {
    const lead = leadKey && await Lead.findOne({ idempotencyKey: `lead:${leadKey}` }).select("_id").lean();
    if (!req.file || await deliveries.attachmentSpace() >= req.file.size) {
      await deliveries.enqueue({ ...delivery, lead: lead?._id });
      if (leadKey) await Delivery.deleteOne({ key: `design-missing:${leadKey}`, status: "pending", attempts: 0 });
      deliveries.deliverSoon([delivery.key]);
      return res.status(202).json({ success: true, status: "queued" });
    }
    console.error("[delivery] attachment storage is full: sending without storing");
  } catch (error) {
    console.error("Design could not be stored:", scrub(error.message));
  }
  if (await deliveries.sendDirect(delivery)) {
    if (leadKey) await Delivery.deleteOne({ key: `design-missing:${leadKey}`, status: "pending", attempts: 0 }).catch(() => {});
    return res.status(200).json({ success: true, status: "sent" });
  }
  return res.status(502).json({ success: false, error: "Failed to send email" });
});

module.exports = router;
