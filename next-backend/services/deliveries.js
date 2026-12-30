const crypto = require("node:crypto");
const Delivery = require("../models/Delivery");
const { scrub } = require("../network/services/util");

// Sends queued messages (see models/Delivery.js) and retries them.
//
// A request that times out may still have been received, so every message
// carries a fixed id the other side uses to ignore repeats:
//   CRM     externalId, a unique key there: repeats are always safe
//   Resend  Idempotency-Key, remembered for 24 hours: repeats are safe until
//           then, after which the message is left for a person to decide
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const RETRY_AFTER = [1, 5, 15, 60, 180, 360, 720, 1440, 1440].map((minutes) => minutes * MINUTE);
const MAX_ATTEMPTS = RETRY_AFTER.length + 1; // about four days
const REQUEST_TIMEOUT = 20 * 1000;
const LEASE = 2 * MINUTE; // longer than a request can take
const EMAIL_REPEAT_WINDOW = 23 * 60 * MINUTE;
const MAX_ATTACHMENT_STORE = 200 * 1024 * 1024;

const crmConfigured = () => {
  try { return Boolean(process.env.CRM_API_KEY) && new URL(process.env.CRM_API_URL).pathname.endsWith("/api/coachinpromo/capture-lead"); } catch { return false; }
};

const emailConfigured = () => Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM && process.env.EMAIL_TO);

// ---------- queue ----------

// Safe to repeat: a message whose key is already known is left as it is.
async function enqueue({ key, kind, label, reference, lead, payload, attachment, delay = 0 }) {
  const nextAttemptAt = new Date(Date.now() + delay);
  try {
    await Delivery.updateOne({ key }, { $setOnInsert: {
      kind, label, reference, lead, payload, status: "pending", attempts: 0, nextAttemptAt,
      ...(attachment ? { attachment, attachmentBytes: attachment.length } : {}),
    } }, { upsert: true, runValidators: true });
  } catch (error) {
    if (error?.code !== 11000) throw error; // a simultaneous request queued it
  }
  return key;
}
const crmMessage = ({ externalId, ...payload }) => ({
  key: `crm:${externalId}`, kind: "crm", label: payload.formName,
  payload: { ...payload, externalId, submittedAt: new Date().toISOString() },
});
// Protects the database if email is down for long while people keep sending.
async function attachmentSpace() {
  const [used] = await Delivery.aggregate([{ $match: { attachmentBytes: { $gt: 0 } } }, { $group: { _id: null, bytes: { $sum: "$attachmentBytes" } } }]);
  return MAX_ATTACHMENT_STORE - (used?.bytes || 0);
}

// The messages for a new enquiry are saved inside the enquiry itself, in one
// write, and moved to the queue straight after. If the server stops in between,
// the worker finishes the move, so an enquiry can never exist without them.
async function queueOutbox(record) {
  const messages = record.outbox || [];
  for (const message of messages) {
    await enqueue({ ...message, reference: record.referenceNo || "", lead: record.constructor.modelName === "Lead" ? record._id : undefined });
  }
  await record.constructor.updateOne({ _id: record._id }, { $unset: { outbox: 1 } });
  return messages.filter((message) => !message.delay).map((message) => message.key);
}
// Call after saving. Never throws: the enquiry is already safe.
function sendOutbox(record) {
  return queueOutbox(record).then(deliverSoon).catch((error) => console.error("[delivery] queueing postponed:", scrub(error.message)));
}
const outboxModels = () => [require("../models/Lead"), require("../network/models/engagement").InstituteEnquiry];
async function queueForgotten(olderThan = MINUTE) {
  for (const Model of outboxModels()) {
    const records = await Model.find({ outbox: { $exists: true }, createdAt: { $lte: new Date(Date.now() - olderThan) } }).select("+outbox").limit(50);
    for (const record of records) await queueOutbox(record);
  }
}

// ---------- sending ----------

const NEVER_CONNECTED = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "EHOSTUNREACH", "ENETUNREACH", "UND_ERR_CONNECT_TIMEOUT"]);

// Result: { sent } | { refused } | { retryAfter?, ambiguous? }, with `error` text.
async function request(url, headers, body) {
  // The local .env may hold live credentials: automated tests only reach this machine.
  if ((process.env.NODE_TEST_CONTEXT || process.env.NODE_ENV === "test") && new URL(url).hostname !== "127.0.0.1") return { error: "Not sent from automated tests" };
  let response;
  try {
    response = await fetch(url, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(REQUEST_TIMEOUT) });
  } catch (error) {
    const code = error?.cause?.code || error?.name || "network error";
    return { error: `No answer (${code})`, ambiguous: !NEVER_CONNECTED.has(code) };
  }
  const { status } = response;
  let text = "";
  try { text = await response.text(); } catch { /* the status is enough */ }
  if (response.ok) return { sent: true };
  let detail = "";
  try { const data = JSON.parse(text); detail = data.message || data.error || ""; } catch { /* not JSON */ }
  const error = scrub(`HTTP ${status}${detail ? `: ${detail}` : ""}`);
  // Wrong key, URL or limit: nothing was stored, and an admin can correct it.
  if ([401, 403, 404, 429].includes(status) || (status >= 300 && status < 400)) return { error, retryAfter: Number(response.headers.get("retry-after")) * 1000 || 0 };
  // 409: the provider already has a request with this key.
  if (status === 408 || status === 409 || status >= 500) return { error, ambiguous: true };
  return { error, refused: true };
}

const senders = {
  crm: ({ payload }) => (crmConfigured()
    ? request(process.env.CRM_API_URL, { "x-api-key": process.env.CRM_API_KEY }, payload)
    : { error: "CRM_API_URL / CRM_API_KEY are not set on the backend" }),
  email: ({ key, payload, attachment }) => {
    if (!emailConfigured()) return { error: "Email is not configured (RESEND_API_KEY / EMAIL_FROM / EMAIL_TO)" };
    const { to, replyTo, subject, text } = payload;
    return request(`${process.env.RESEND_BASE_URL || "https://api.resend.com"}/emails`, { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Idempotency-Key": key }, {
      from: process.env.EMAIL_FROM, to: to || process.env.EMAIL_TO, subject, text,
      ...(replyTo ? { reply_to: replyTo } : {}),
      ...(attachment ? { attachments: [{ filename: "customized-design.pdf", content: Buffer.from(attachment.buffer || attachment).toString("base64") }] } : {}),
    });
  },
};

const emailRepeatUnsafe = (delivery, now) => delivery.kind === "email" && delivery.firstAmbiguousAt && now - delivery.firstAmbiguousAt > EMAIL_REPEAT_WINDOW;

// Claims one due message. The update is atomic, so several server processes
// can run this without sending anything twice.
// A server without the settings for a kind leaves those messages to one that has them.
async function claim(wanted = {}, now = new Date()) {
  const filter = { ...wanted, kind: { $in: [crmConfigured() && "crm", emailConfigured() && "email"].filter(Boolean) } };
  const lockToken = crypto.randomUUID();
  const lock = { status: "sending", lockToken, lockedUntil: new Date(now.getTime() + LEASE) };
  const options = { new: true, sort: { nextAttemptAt: 1 } };
  const select = "+payload +attachment +lockToken";
  const due = await Delivery.findOneAndUpdate({ ...filter, status: "pending", nextAttemptAt: { $lte: now } }, { $set: lock, $inc: { attempts: 1 } }, options).select(select).lean();
  if (due) return due;
  // A worker stopped in the middle of sending: the message may have arrived.
  const abandoned = await Delivery.findOneAndUpdate({ ...filter, status: "sending", lockedUntil: { $lte: now } },
    [{ $set: { ...lock, attempts: { $add: ["$attempts", 1] }, firstAmbiguousAt: { $ifNull: ["$firstAmbiguousAt", "$updatedAt"] } } }], options).select(select).lean();
  return abandoned;
}

async function send(delivery, now = new Date()) {
  const finish = (set, unset) => Delivery.updateOne({ _id: delivery._id, lockToken: delivery.lockToken }, { $set: set, $unset: { lockToken: 1, lockedUntil: 1, ...unset } });
  const keepUntil = (days) => new Date(now.getTime() + days * DAY);
  const giveUp = async (status, lastError) => {
    console.error(`[delivery ${delivery.reference || delivery._id}] ${delivery.kind} ${status} after ${delivery.attempts} attempt(s): ${lastError}`);
    await finish({ status, lastError }); // kept until a person deals with it
    return status;
  };
  if (emailRepeatUnsafe(delivery, now)) return giveUp("uncertain", delivery.lastError || "The email may already have been sent");

  // "The design did not arrive" is wrong if it did after all.
  if (delivery.key.startsWith("design-missing:") && await Delivery.exists({ lead: delivery.lead, key: /^design:/ })) {
    await Delivery.deleteOne({ _id: delivery._id });
    return "dismissed";
  }

  let result;
  try { result = await senders[delivery.kind](delivery); } catch (error) { result = { error: scrub(error.message), ambiguous: true }; }
  if (result.sent) {
    await finish({ status: "sent", sentAt: new Date(), lastError: "", expiresAt: keepUntil(30), attachmentBytes: 0 }, { payload: 1, attachment: 1 });
    return "sent";
  }
  // An earlier attempt may have arrived even if this one was refused.
  const uncertain = delivery.kind === "email" && (result.ambiguous || delivery.firstAmbiguousAt);
  if (result.refused) return giveUp(uncertain ? "uncertain" : "failed", result.error);
  if (delivery.attempts >= MAX_ATTEMPTS) return giveUp(uncertain ? "uncertain" : "failed", result.error);
  const wait = Math.max(RETRY_AFTER[delivery.attempts - 1], Math.min(result.retryAfter || 0, DAY));
  console.warn(`[delivery ${delivery.reference || delivery._id}] ${delivery.kind} attempt ${delivery.attempts} failed, will retry: ${result.error}`);
  await finish({ status: "pending", lastError: result.error, nextAttemptAt: new Date(now.getTime() + wait), ...(result.ambiguous && !delivery.firstAmbiguousAt ? { firstAmbiguousAt: now } : {}) });
  return "pending";
}

// Sends one message now if it is due; returns its status afterwards.
async function deliverNow(key) {
  const delivery = await claim({ key });
  if (delivery) return send(delivery);
  return (await Delivery.findOne({ key }).select("status").lean())?.status;
}
const deliverSoon = (keys) => { for (const key of keys) deliverNow(key).catch((error) => console.error("[delivery]", scrub(error.message))); };

// Sends without queueing, for when the database cannot be used.
const sendDirect = async (message) => {
  const result = await senders[message.kind](message);
  if (!result.sent) console.error(`[delivery] direct ${message.kind} failed: ${result.error}`);
  return Boolean(result.sent);
};

async function processDue({ max = 50, now } = {}) {
  let count = 0;
  while (count < max) {
    const at = now || new Date();
    const delivery = await claim({}, at);
    if (!delivery) break;
    await send(delivery, at);
    count += 1;
  }
  return count;
}

function startWorker({ intervalMs = 30 * 1000 } = {}) {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try { await queueForgotten(); await processDue(); await require("../utils/enquiryEmails").retryEnquiryEmails(); } catch (error) { console.error("[delivery] worker:", scrub(error.message)); } finally { running = false; }
  };
  const first = setTimeout(tick, 2000);
  const timer = setInterval(tick, intervalMs);
  if (!crmConfigured()) console.error("[delivery] CRM_API_URL / CRM_API_KEY are missing or wrong: CRM copies are stored and wait until they are set.");
  if (!emailConfigured()) console.error("[delivery] RESEND_API_KEY / EMAIL_FROM / EMAIL_TO are missing: emails are stored and wait until they are set.");
  return () => { clearTimeout(first); clearInterval(timer); };
}

// ---------- admin ----------

// Send now. Failed and waiting messages: always. A waiting email that may have
// arrived keeps that mark, so it still becomes "uncertain" once a repeat is no
// longer safe. Uncertain and closed ones may arrive twice, so they need `confirmed`.
async function retry(id, { confirmed = false } = {}) {
  const now = { status: "pending", attempts: 0, nextAttemptAt: new Date() };
  const options = { new: true };
  let delivery = await Delivery.findOneAndUpdate({ _id: id, status: { $in: ["failed", "pending"] } }, { $set: now }, options).lean();
  if (!delivery && confirmed) {
    delivery = await Delivery.findOneAndUpdate({ _id: id, status: { $in: ["uncertain", "dismissed"] } }, { $set: now, $unset: { firstAmbiguousAt: 1, expiresAt: 1 } }, options).lean();
  }
  return delivery && deliverNow(delivery.key);
}
// Close: never sent, unless someone sends it after all within 30 days.
const dismiss = (id) => Delivery.findOneAndUpdate({ _id: id, status: { $in: ["failed", "uncertain", "pending"] } },
  { $set: { status: "dismissed", expiresAt: new Date(Date.now() + 30 * DAY) } }, { new: true }).lean();

// Needs a person, or has been waiting longer than the worker should take.
const OVERDUE = 10 * MINUTE;
const attentionFilter = () => ({ $or: [
  { status: { $in: ["failed", "uncertain"] } },
  { status: { $in: ["pending", "sending"] }, $or: [{ attempts: { $gt: 0 } }, { nextAttemptAt: { $lt: new Date(Date.now() - OVERDUE) } }] },
] });

module.exports = { attachmentSpace, attentionFilter, crmConfigured, crmMessage, deliverNow, deliverSoon, dismiss, emailConfigured, enqueue, processDue, queueForgotten, retry, sendDirect, sendOutbox, startWorker, MAX_ATTEMPTS, OVERDUE };
