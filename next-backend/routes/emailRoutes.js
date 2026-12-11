const express = require('express');
const { Resend } = require('resend');
const multer = require('multer');
const rateLimit = require('../network/services/rateLimit');
const router = express.Router();

const resend = new Resend(process.env.RESEND_API_KEY);

// The design customiser posts multipart/form-data with the generated PDF;
// other forms post JSON. Only a single PDF of up to 10 MB is accepted.
const pdfUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 20 },
  fileFilter: (req, file, callback) => (file.mimetype === "application/pdf" ? callback(null, true) : callback(new Error("PDF only"))),
});
const acceptPdf = (req, res, next) => pdfUpload.single("pdf")(req, res, (error) => (error ? res.status(400).json({ success: false, error: "Attachment must be a PDF of 10 MB or less" }) : next()));

router.post("/send-email", rateLimit({ key: "send-email", windowMs: 10 * 60 * 1000, max: 15 }), acceptPdf, async (req, res) => {
  const { name, email, phone, companyname, location, message } = req.body || {};
  let sizes = "";
  try {
    const parsed = typeof req.body?.sizes === "string" ? JSON.parse(req.body.sizes) : req.body?.sizes;
    if (parsed && typeof parsed === "object") sizes = Object.entries(parsed).filter(([, qty]) => Number(qty) > 0).map(([size, qty]) => `${size}: ${qty}`).join(", ");
  } catch { /* ignore malformed sizes */ }
  try {
    const response = await resend.emails.send({
      from: process.env.EMAIL_FROM,
      to: process.env.EMAIL_TO,
      ...(email ? { reply_to: email } : {}),
      ...(req.file ? { attachments: [{ filename: "customized-design.pdf", content: req.file.buffer }] } : {}),
      subject: "New Enquiry from CoachingPromo",
      text: `
        Hi Team,

        You have received a new inquiry through Coachingpromo.in. Please find the details below:

        Name: ${name}
        Company: ${companyname}
        Email: ${email}
        Phone: ${phone}
        Location: ${location}
        Message: ${message}
        ${sizes ? `Sizes: ${sizes}` : ""}
        ${req.file ? "The customer's design is attached as a PDF." : ""}

        Please reach out to the user as soon as possible.

        Best regards,
        CoachingPromo
      `,
    });
    // Resend reports failures in the result instead of throwing.
    if (response?.error) {
      console.error("Error sending email:", response.error.message || response.error);
      return res.status(502).json({ success: false, error: "Failed to send email" });
    }
    res.status(200).json({ success: true, message: "Email sent successfully!" });
  } catch (error) {
    console.error("Error sending email:", error);
    res.status(500).json({ success: false, error: "Failed to send email" });
  }
});

module.exports = router;
