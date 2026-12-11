const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const Institute = require('../models/Institute');
const User = require('../../models/user');

// Institute sessions use a distinct audience and token type, so an institute
// token can never authorise shop/admin routes and vice versa.
const AUDIENCE = 'cp-institute';

function signInstituteToken(institute) {
  return jwt.sign({ sub: String(institute._id), typ: 'institute', v: institute.tokenVersion || 0 }, process.env.JWT_SECRET, { audience: AUDIENCE, expiresIn: '7d' });
}

const bearer = req => {
  const header = req.headers.authorization || '';
  return header.startsWith('Bearer ') ? header.slice(7) : null;
};

const READ_ONLY_STATUSES = new Set(['rejected', 'suspended', 'archived']);

async function protectInstitute(req, res, next) {
  const token = bearer(req);
  if (!token) return res.status(401).json({ message: 'Please sign in to your institute account' });
  let decoded;
  try { decoded = jwt.verify(token, process.env.JWT_SECRET, { audience: AUDIENCE }); } catch {
    return res.status(401).json({ message: 'Session expired. Please sign in again.' });
  }
  if (decoded.typ !== 'institute') return res.status(401).json({ message: 'Invalid session' });
  try {
    const institute = await Institute.findById(decoded.sub).select('+tokenVersion');
    if (!institute || (institute.tokenVersion || 0) !== decoded.v) return res.status(401).json({ message: 'Session expired. Please sign in again.' });
    req.institute = institute;
    return next();
  } catch (error) { return next(error); }
}

// Rejected, suspended or archived accounts keep read and export access to
// their own data, but cannot change it.
function writableInstitute(req, res, next) {
  if (READ_ONLY_STATUSES.has(req.institute.status)) return res.status(403).json({ message: `This account is ${req.institute.status}. You can still view and download your data. Contact CoachingPromo support for help.`, code: 'account_read_only' });
  return next();
}

async function requireAdmin(req, res, next) {
  const token = bearer(req);
  if (!token) return res.status(401).json({ message: 'Not authorized, no token' });
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.typ === 'institute' || !decoded.id) return res.status(401).json({ message: 'Not authorized as an admin' });
    const user = await User.findById(decoded.id).select('-password');
    if (!user || user.role !== 'admin') return res.status(401).json({ message: 'Not authorized as an admin' });
    req.adminUser = user;
    return next();
  } catch {
    return res.status(401).json({ message: 'Not authorized, token failed' });
  }
}

// Money and platform switches need a named super admin (SUPER_ADMIN_EMAILS).
const superAdminEmails = () => new Set(String(process.env.SUPER_ADMIN_EMAILS || '').split(',').map(value => value.trim().toLowerCase()).filter(Boolean));
const isSuperAdmin = user => Boolean(user?.email && superAdminEmails().has(String(user.email).toLowerCase()));
function requireSuperAdmin(req, res, next) {
  if (isSuperAdmin(req.adminUser)) return next();
  return res.status(403).json({ message: 'Only a super admin can change this. Add your admin email to SUPER_ADMIN_EMAILS on the API server.', code: 'super_admin_required' });
}

// One-time codes: 6 digits, stored as a keyed hash, 10-minute expiry, 5 attempts.
const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_RESEND_MS = 60 * 1000;
const otpHash = (instituteId, code) => crypto.createHmac('sha256', process.env.JWT_SECRET).update(`${instituteId}:${code}`).digest('hex');
function issueOtp(institute, purpose) {
  const sentAt = institute.otp?.sentAt ? new Date(institute.otp.sentAt).getTime() : 0;
  if (Date.now() - sentAt < OTP_RESEND_MS) return { throttled: true };
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  institute.otp = { hash: otpHash(institute._id, code), purpose, expiresAt: new Date(Date.now() + OTP_TTL_MS), attempts: 0, sentAt: new Date() };
  return { code };
}
function checkOtp(institute, purpose, code) {
  const otp = institute.otp || {};
  if (!otp.hash || otp.purpose !== purpose || !otp.expiresAt || new Date(otp.expiresAt) < new Date()) return 'expired';
  if ((otp.attempts || 0) >= 5) return 'locked';
  const expected = Buffer.from(otp.hash, 'hex');
  const actual = Buffer.from(otpHash(institute._id, String(code || '').trim()), 'hex');
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    institute.otp.attempts = (otp.attempts || 0) + 1;
    return 'invalid';
  }
  institute.otp = undefined;
  return 'ok';
}

module.exports = { AUDIENCE, signInstituteToken, protectInstitute, writableInstitute, requireAdmin, requireSuperAdmin, isSuperAdmin, issueOtp, checkOtp };
