const { NetworkNotification } = require('../models/engagement');
const { scrub } = require('./util');

let resendClient;
function mailer() {
  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM || process.env.NODE_ENV === 'test') return null;
  if (!resendClient) { const { Resend } = require('resend'); resendClient = new Resend(process.env.RESEND_API_KEY); }
  return resendClient;
}

async function sendEmail({ to, subject, text }) {
  const client = mailer();
  if (!client || !to) return false;
  try {
    // Resend reports failures in the result instead of throwing.
    const { error } = await client.emails.send({ from: process.env.EMAIL_FROM, to, subject, text });
    if (error) throw new Error(error.message);
    return true;
  } catch (error) {
    console.error('[network] email failed:', scrub(error.message));
    return false;
  }
}

// Creates an in-app notification. A repeated `dedupeKey` is silently ignored,
// so scheduled reminders are safe to re-run. Email is optional and best-effort.
async function notify({ audience = 'institute', institute, type, title, body = '', link = '', dedupeKey, emailTo }) {
  let doc;
  try {
    doc = await NetworkNotification.create({ audience, institute, type, title, body, link, dedupeKey });
  } catch (error) {
    if (error?.code === 11000) return null;
    throw error;
  }
  const to = emailTo || (audience === 'admin' ? process.env.EMAIL_TO : null);
  if (to) {
    const site = (process.env.PUBLIC_SITE_URL || process.env.FRONTEND_URL || 'https://www.coachingpromo.in').replace(/\/$/, '');
    const sent = await sendEmail({ to, subject: `${title} | CoachingPromo`, text: `${body}${link ? `\n\n${site}${link}` : ''}\n\n— CoachingPromo Institute Network` });
    if (sent) await NetworkNotification.updateOne({ _id: doc._id }, { $set: { emailedAt: new Date() } });
  }
  return doc;
}

module.exports = { notify, sendEmail };
