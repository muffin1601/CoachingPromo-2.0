const express = require('express');
const { handle } = require('./services/util');
const payments = require('./services/payments');

// CoachingPromo Institute Network API, mounted at /api/network.
//   /public    anonymous: directory, institute pages, enquiries, tracking, QR
//   /auth      institute registration, email OTP, sign-in, password reset
//   /me        signed-in institute (tenant-scoped dashboard)
//   /admin     CoachingPromo admins (existing admin accounts)
//   /payments  gateway webhooks (signature-verified, idempotent)
const router = express.Router();

router.use('/public', require('./routes/public'));
router.use('/auth', require('./routes/auth'));
router.use('/me', require('./routes/institute'));
router.use('/admin', require('./routes/admin'));

router.post('/payments/razorpay/webhook', handle(async (req, res) => {
  const result = await payments.handleWebhook({
    rawBody: req.rawBody,
    signature: req.headers['x-razorpay-signature'],
    eventId: req.headers['x-razorpay-event-id'],
  });
  res.json({ ok: true, outcome: result.outcome });
}));

// Multer errors (file too large, etc.) become friendly 400s.
router.use((error, req, res, next) => {
  if (error?.name === 'MulterError') return res.status(400).json({ message: error.code === 'LIMIT_FILE_SIZE' ? 'Image must be 5 MB or smaller' : 'Upload failed' });
  return next(error);
});

module.exports = router;
