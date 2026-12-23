const express = require('express');
const bcrypt = require('bcryptjs');
const Institute = require('../models/Institute');
const { handle, fail, str, isEmail, normalizePhone } = require('../services/util');
const rateLimit = require('../services/rateLimit');
const { getSettings } = require('../services/settings');
const { signInstituteToken, protectInstitute, issueOtp, checkOtp } = require('../services/auth');
const { profileInput, uniqueSlug, uniqueReferralCode, findPossibleDuplicates, approve } = require('../services/institutes');
const { upload, saveImage } = require('../services/media');
const { notify, sendEmail } = require('../services/notify');
const { audit } = require('../services/audit');

const router = express.Router();
const OTP_FIELDS = '+otp.hash +otp.purpose +otp.expiresAt +otp.attempts +otp.sentAt';
const devOtp = code => (process.env.NODE_ENV !== 'production' && process.env.NETWORK_DEV_OTP === 'true' ? { devOtp: code } : {});

async function sendOtpEmail(institute, code, purpose) {
  const subject = purpose === 'reset' ? 'Your CoachingPromo password reset code' : 'Verify your CoachingPromo institute account';
  return sendEmail({ to: institute.email, subject, text: `Your verification code is ${code}.\n\nIt expires in 10 minutes. If you did not request this, you can ignore this email.\n\n— CoachingPromo Institute Network` });
}

const session = institute => ({
  token: signInstituteToken(institute),
  institute: { _id: institute._id, name: institute.name, slug: institute.slug, email: institute.email, status: institute.status, emailVerified: institute.emailVerified },
});

// Quick duplicate check while the form is being filled in.
router.post('/check', rateLimit({ key: 'inst-check', windowMs: 60000, max: 20 }), handle(async (req, res) => {
  const email = str(req.body.email, 160).toLowerCase();
  const phone = normalizePhone(req.body.phone);
  const [emailTaken, phoneTaken] = await Promise.all([
    email && isEmail(email) ? Institute.exists({ email }) : null,
    phone ? Institute.exists({ phone }) : null,
  ]);
  res.json({ emailTaken: Boolean(emailTaken), phoneTaken: Boolean(phoneTaken) });
}));

router.post('/register', rateLimit({ key: 'inst-register', windowMs: 60 * 60000, max: 10 }), upload.single('logo'), handle(async (req, res) => {
  const settings = await getSettings({ fresh: true });
  if (!settings.registrationOpen) fail(403, 'Registrations are paused. Please try again later.');
  if (str(req.body.website_url)) fail(400, 'Invalid submission'); // honeypot
  const email = str(req.body.email, 160).toLowerCase();
  if (!isEmail(email)) fail(400, 'Enter a valid email address');
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  if (password.length < 8 || password.length > 128) fail(400, 'Password must be at least 8 characters');
  if (req.body.acceptTerms !== true && req.body.acceptTerms !== 'true') fail(400, 'Please accept the partner terms');
  let body = req.body;
  if (typeof req.body.social === 'string') {
    try { body = { ...req.body, social: JSON.parse(req.body.social || '{}') }; } catch { fail(400, 'Invalid social links'); }
  }
  const profile = profileInput(body);
  if (!profile.whatsapp) profile.whatsapp = profile.phone;

  const [emailTaken, phoneTaken] = await Promise.all([Institute.exists({ email }), Institute.exists({ phone: profile.phone })]);
  if (emailTaken) fail(409, 'This email is already registered. Please sign in instead.', 'email_taken');
  if (phoneTaken) fail(409, 'This mobile number is already registered. Please sign in instead.', 'phone_taken');

  let referredBy;
  const ref = str(req.body.referralCode, 20).toUpperCase();
  if (ref) referredBy = (await Institute.findOne({ referralCode: ref }).select('_id').lean())?._id;

  const institute = new Institute({
    ...Object.fromEntries(Object.entries(profile).filter(([key]) => !key.startsWith('social.'))),
    social: Object.fromEntries(Object.entries(profile).filter(([key]) => key.startsWith('social.')).map(([key, value]) => [key.slice(7), value])),
    email,
    slug: await uniqueSlug(profile.name, profile.city),
    referralCode: await uniqueReferralCode(),
    referredBy,
    registrationSource: str(req.body.source, 80),
    passwordHash: await bcrypt.hash(password, 10),
    possibleDuplicateOf: await findPossibleDuplicates(profile.name, profile.citySlug),
    foundingPartner: settings.foundingPartnerProgram !== false, // joined during the launch programme
  });
  if (req.file) institute.logo = await saveImage(req.file.buffer, institute._id, 'logo');
  const { code } = issueOtp(institute, 'verify');
  await institute.save();
  await sendOtpEmail(institute, code, 'verify');
  await audit({ kind: 'institute', id: String(institute._id), label: email }, 'institute.registered', { entity: { kind: 'Institute', id: String(institute._id) }, institute: institute._id, details: { referredBy: referredBy ? String(referredBy) : undefined, duplicates: institute.possibleDuplicateOf.length } });
  await notify({ audience: 'admin', type: 'institute.registered', title: 'New institute registration', body: `${institute.name}, ${institute.city} is waiting for approval.${institute.possibleDuplicateOf.length ? ' Possible duplicate — please review.' : ''}\n\nContact: ${institute.ownerName}\nEmail: ${institute.email}\nPhone: ${institute.phone}${institute.whatsapp && institute.whatsapp !== institute.phone ? `\nWhatsApp: ${institute.whatsapp}` : ''}`, link: '/admin/network/approvals' });
  res.status(201).json({ ...session(institute), needsVerification: true, ...devOtp(code) });
}));

router.post('/verify-email', rateLimit({ key: 'inst-otp', windowMs: 15 * 60000, max: 15 }), protectInstitute, handle(async (req, res) => {
  const institute = await Institute.findById(req.institute._id).select(OTP_FIELDS);
  if (institute.emailVerified) return res.json({ verified: true, status: institute.status });
  const result = checkOtp(institute, 'verify', req.body.code);
  if (result !== 'ok') {
    await institute.save();
    fail(400, result === 'expired' ? 'This code has expired. Request a new one.' : result === 'locked' ? 'Too many attempts. Request a new code.' : 'Incorrect code. Please try again.', `otp_${result}`);
  }
  institute.emailVerified = true;
  institute.emailVerifiedAt = new Date();
  await institute.save();
  const settings = await getSettings({ fresh: true });
  if (settings.autoApprove && institute.status === 'pending' && !institute.possibleDuplicateOf?.length) await approve(institute, null);
  res.json({ verified: true, status: institute.status });
}));

router.post('/resend-otp', rateLimit({ key: 'inst-resend', windowMs: 15 * 60000, max: 5 }), protectInstitute, handle(async (req, res) => {
  const institute = await Institute.findById(req.institute._id).select(OTP_FIELDS);
  if (institute.emailVerified) return res.json({ sent: false, verified: true });
  const { code, throttled } = issueOtp(institute, 'verify');
  if (throttled) fail(429, 'Please wait a minute before requesting another code');
  await institute.save();
  await sendOtpEmail(institute, code, 'verify');
  res.json({ sent: true, ...devOtp(code) });
}));

router.post('/login', rateLimit({ key: 'inst-login', windowMs: 15 * 60000, max: 10, message: 'Too many sign-in attempts. Try again in 15 minutes.' }), handle(async (req, res) => {
  const email = str(req.body.email, 160).toLowerCase();
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const institute = isEmail(email) ? await Institute.findOne({ email }).select('+passwordHash +tokenVersion') : null;
  const ok = institute?.passwordHash ? await bcrypt.compare(password, institute.passwordHash) : false;
  if (!ok) fail(401, 'Incorrect email or password');
  await Institute.updateOne({ _id: institute._id }, { $set: { lastLoginAt: new Date() } });
  res.json(session(institute));
}));

router.post('/forgot', rateLimit({ key: 'inst-forgot', windowMs: 15 * 60000, max: 5 }), handle(async (req, res) => {
  const email = str(req.body.email, 160).toLowerCase();
  const institute = isEmail(email) ? await Institute.findOne({ email }).select(OTP_FIELDS) : null;
  let extra = {};
  if (institute) {
    const { code } = issueOtp(institute, 'reset');
    if (code) { await institute.save(); await sendOtpEmail(institute, code, 'reset'); extra = devOtp(code); }
  }
  // Same response either way, so the endpoint does not reveal registered emails.
  res.json({ sent: true, ...extra });
}));

router.post('/reset', rateLimit({ key: 'inst-reset', windowMs: 15 * 60000, max: 10 }), handle(async (req, res) => {
  const email = str(req.body.email, 160).toLowerCase();
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  if (password.length < 8 || password.length > 128) fail(400, 'Password must be at least 8 characters');
  const institute = isEmail(email) ? await Institute.findOne({ email }).select(`${OTP_FIELDS} +passwordHash +tokenVersion`) : null;
  if (!institute) fail(400, 'Incorrect or expired code');
  const result = checkOtp(institute, 'reset', req.body.code);
  if (result !== 'ok') { await institute.save(); fail(400, 'Incorrect or expired code'); }
  institute.passwordHash = await bcrypt.hash(password, 10);
  institute.tokenVersion = (institute.tokenVersion || 0) + 1; // signs out other sessions
  if (!institute.emailVerified) { institute.emailVerified = true; institute.emailVerifiedAt = new Date(); }
  await institute.save();
  await audit({ kind: 'institute', id: String(institute._id), label: email }, 'institute.password_reset', { institute: institute._id });
  res.json(session(institute));
}));

router.post('/logout-all', protectInstitute, handle(async (req, res) => {
  await Institute.updateOne({ _id: req.institute._id }, { $inc: { tokenVersion: 1 } });
  res.json({ success: true });
}));

module.exports = router;
