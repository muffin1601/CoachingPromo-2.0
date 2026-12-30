// Emails for cart enquiries: an acknowledgement to the institute and a
// notification to the CoachingPromo team. Sent through the existing Resend
// account (RESEND_API_KEY, EMAIL_FROM, EMAIL_TO). Each send returns a status
// that is stored on the enquiry, so a failed email can be retried from the
// admin panel without losing the enquiry.

let resendClient;
let senderOverride = null;

// Tests replace the transport so no real email is ever sent.
function setSender(fn) { senderOverride = fn; }

function resend() {
  if (!resendClient) { const { Resend } = require("resend"); resendClient = new Resend(process.env.RESEND_API_KEY); }
  return resendClient;
}

const siteUrl = () => (process.env.PUBLIC_SITE_URL || process.env.FRONTEND_URL || "https://www.coachingpromo.in").replace(/\/$/, "");
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
const CONTACT_LABELS = { phone: "Phone call", whatsapp: "WhatsApp", email: "Email" };

const rupees = (value) => {
  const amount = Number(value || 0);
  const digits = Number.isInteger(amount) ? 0 : 2; // ₹343.20, never ₹343.2
  return `₹${amount.toLocaleString("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
};

// audience "institute": prices only for items whose price is public, after
// the discount. audience "admin": every item's price, before and after.
const itemLine = (item, audience, pct) => {
  const variant = [item.color, item.size].filter((value) => value && value !== "Default").join(", ");
  let amount = item.quantityMode === "selection" ? "Selected" : `Qty ${item.qty}`;
  const priced = item.basePrice > 0 && (audience === "admin" || item.priceShown);
  if (priced) amount += pct > 0 ? ` · ${rupees(item.unitPrice)} each (${pct}% off ${rupees(item.basePrice)})` : ` · ${rupees(item.basePrice)} each`;
  if (priced && audience === "admin" && !item.priceShown) amount += " [internal]";
  return { name: item.name, variant, amount };
};

// One sentence about the registered-institute discount, per audience.
function discountNote(lead, audience) {
  const discount = lead.discount || {};
  if (discount.pct > 0) return audience === "admin"
    ? `Registered-institute discount: ${discount.pct}% (approved institute). Quote at the discounted prices.`
    : `As an approved CoachingPromo institute, you get ${discount.pct}% off. It will be applied to your quotation; prices shown are indicative.`;
  if (discount.offerPct > 0) return audience === "admin"
    ? `No institute discount applied: the institute was ${discount.instituteStatus || "not approved"} when it sent this (current offer ${discount.offerPct}%).`
    : `Approved institutes get ${discount.offerPct}% off. Our team will confirm your discount once your institute is approved.`;
  return "";
}

function detailsRows(lead) {
  return [
    ["Enquiry reference", lead.referenceNo],
    ["Institute", lead.companyname],
    ["Contact person", lead.name],
    ["Email", lead.email],
    ["Mobile", lead.mobile],
    ["City / location", lead.location],
    ["Preferred contact", CONTACT_LABELS[lead.preferredContact] || "No preference"],
  ];
}

function layout({ heading, intro, lead, extraHtml = "", footer, audience }) {
  const pct = lead.discount?.pct || 0;
  const note = discountNote(lead, audience);
  const rows = detailsRows(lead).map(([label, value]) => `<tr><td style="padding:6px 12px 6px 0;color:#526077;font-size:14px;white-space:nowrap;vertical-align:top">${escapeHtml(label)}</td><td style="padding:6px 0;color:#0f172a;font-size:14px">${escapeHtml(value || "—")}</td></tr>`).join("");
  const items = (lead.items || []).map((entry) => itemLine(entry, audience, pct)).map((item) => `<tr><td style="padding:10px 12px 10px 0;border-top:1px solid #e3e8ef;color:#0f172a;font-size:14px">${escapeHtml(item.name)}${item.variant ? `<br><span style="color:#526077;font-size:13px">${escapeHtml(item.variant)}</span>` : ""}</td><td style="padding:10px 0;border-top:1px solid #e3e8ef;color:#102a4c;font-size:14px;font-weight:600;text-align:right;white-space:nowrap">${escapeHtml(item.amount)}</td></tr>`).join("");
  return `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f6f8fb;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f8fb;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid #e3e8ef;border-radius:12px">
<tr><td style="padding:24px 28px;border-bottom:3px solid #c2410c"><span style="font-size:20px;font-weight:700;color:#102a4c">CoachingPromo</span></td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 12px;font-size:22px;color:#102a4c">${escapeHtml(heading)}</h1>
<p style="margin:0 0 20px;color:#334155;font-size:15px;line-height:1.6">${intro}</p>
${note ? `<p style="margin:0 0 20px;padding:12px 14px;background:#fff4ed;border-left:3px solid #c2410c;color:#0f172a;font-size:14px;line-height:1.6">${escapeHtml(note)}</p>` : ""}
<h2 style="margin:24px 0 8px;font-size:16px;color:#102a4c">Selected products and services</h2>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${items}</table>
${lead.message ? `<h2 style="margin:24px 0 8px;font-size:16px;color:#102a4c">Additional requirements</h2><p style="margin:0;color:#334155;font-size:14px;line-height:1.6;white-space:pre-wrap">${escapeHtml(lead.message)}</p>` : ""}
<h2 style="margin:24px 0 8px;font-size:16px;color:#102a4c">Submitted details</h2>
<table role="presentation" cellpadding="0" cellspacing="0">${rows}</table>
${extraHtml}
</td></tr>
<tr><td style="padding:18px 28px;border-top:1px solid #e3e8ef;color:#526077;font-size:12px;line-height:1.6">${footer}</td></tr>
</table></td></tr></table></body></html>`;
}

function textBody({ heading, intro, lead, extra = "", audience }) {
  const pct = lead.discount?.pct || 0;
  const note = discountNote(lead, audience);
  const items = (lead.items || []).map((entry) => itemLine(entry, audience, pct)).map((item) => `  - ${item.name}${item.variant ? ` (${item.variant})` : ""}: ${item.amount}`).join("\n");
  const rows = detailsRows(lead).map(([label, value]) => `${label}: ${value || "-"}`).join("\n");
  return [heading, "", intro, "", ...(note ? [note, ""] : []), "Selected products and services:", items, "", lead.message ? `Additional requirements:\n${lead.message}\n` : "", "Submitted details:", rows, extra ? `\n${extra}` : ""].join("\n");
}

function instituteEmail(lead) {
  const intro = `Thank you for your interest in CoachingPromo. We have received your enquiry <strong>${escapeHtml(lead.referenceNo)}</strong>. Our team will contact you shortly to understand your requirements, share pricing and help you get started. No payment is needed at this stage.`;
  const plainIntro = `Thank you for your interest in CoachingPromo. We have received your enquiry ${lead.referenceNo}. Our team will contact you shortly to understand your requirements, share pricing and help you get started. No payment is needed at this stage.`;
  const footer = `Questions? Reply to this email, call <a href="tel:+918750708222" style="color:#c2410c">+91 87507 08222</a> or message us on <a href="https://wa.me/918750708222" style="color:#c2410c">WhatsApp</a>. Please quote ${escapeHtml(lead.referenceNo)}.`;
  return {
    to: lead.email,
    subject: `We received your enquiry ${lead.referenceNo} | CoachingPromo`,
    html: layout({ heading: "Thank you for your enquiry", intro, lead, footer, audience: "institute" }),
    text: `${textBody({ heading: "Thank you for your enquiry", intro: plainIntro, lead, audience: "institute" })}\n\nQuestions? Reply to this email, call +91 87507 08222 or WhatsApp https://wa.me/918750708222 and quote ${lead.referenceNo}.\n\nCoachingPromo`,
  };
}

function adminEmail(lead) {
  const link = `${siteUrl()}/admin/enquiries?ref=${encodeURIComponent(lead.referenceNo)}`;
  const count = (lead.items || []).length;
  const intro = `${escapeHtml(lead.companyname)} sent an enquiry for ${count} product${count === 1 ? "" : "s"}/service${count === 1 ? "" : "s"}.`;
  const button = `<p style="margin:28px 0 0"><a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 20px;background:#c2410c;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;font-size:14px">Open enquiry in admin</a></p>`;
  return {
    to: process.env.EMAIL_TO,
    replyTo: lead.email || undefined,
    subject: `New enquiry ${lead.referenceNo}: ${lead.companyname} (${count} item${count === 1 ? "" : "s"}${lead.discount?.pct ? `, ${lead.discount.pct}% institute discount` : ""})`,
    html: layout({ heading: "New institute enquiry", intro, lead, extraHtml: button, footer: "Sent automatically by CoachingPromo when an enquiry is submitted from the cart.", audience: "admin" }),
    text: textBody({ heading: "New institute enquiry", intro: `${lead.companyname} sent an enquiry for ${count} item${count === 1 ? "" : "s"}.`, lead, extra: `Open in admin: ${link}`, audience: "admin" }),
  };
}

// Sends one message. Never throws: returns { status, error }.
async function deliver(message, idempotencyKey) {
  if (!message.to) return { status: "skipped", error: "No recipient address configured" };
  if (senderOverride) {
    try { await senderOverride(message, idempotencyKey); return { status: "sent", error: "" }; } catch (error) { return { status: "failed", error: String(error?.message || error).slice(0, 500) }; }
  }
  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) return { status: "skipped", error: "Email is not configured (RESEND_API_KEY / EMAIL_FROM)" };
  if (process.env.NODE_ENV === "test") return { status: "skipped", error: "Email disabled in tests" };
  try {
    // The provider ignores a repeat with the same key for 24 hours, so trying
    // again after a timeout cannot send the email twice.
    const request = resend().emails.send({
      from: process.env.EMAIL_FROM, to: message.to, subject: message.subject, html: message.html, text: message.text,
      ...(message.replyTo ? { replyTo: message.replyTo } : {}),
    }, { idempotencyKey });
    let timer;
    const timeout = new Promise((resolve) => { timer = setTimeout(resolve, SEND_TIMEOUT, { error: { message: "No answer from the email provider" } }); });
    const result = await Promise.race([request, timeout]).finally(() => clearTimeout(timer));
    // Resend reports failures in the result instead of throwing.
    if (result?.error) return { status: "failed", error: String(result.error.message || result.error).slice(0, 500) };
    return { status: "sent", error: "" };
  } catch (error) {
    return { status: "failed", error: String(error?.message || error).slice(0, 500) };
  }
}

const SEND_TIMEOUT = 10 * 1000;
const EMAIL_RETRY_DELAY = 2 * 60 * 1000;
const EMAIL_RETRY_FOR = 23 * 60 * 60 * 1000; // while the provider remembers the keys

const builders = { institute: instituteEmail, admin: adminEmail };

// Sends the requested emails for a saved enquiry and records each outcome.
// Emails already sent are not repeated.
async function sendEnquiryEmails(lead, targets = ["institute", "admin"], keySuffix = "") {
  const results = {};
  for (const target of targets) {
    const current = lead.emails?.[target];
    if (current?.status === "sent") { results[target] = current.status; continue; }
    const outcome = await deliver(builders[target](lead), `enquiry:${lead._id}:${target}${keySuffix}`);
    if (!lead.emails) lead.emails = {};
    lead.emails[target] = {
      status: outcome.status,
      attempts: (current?.attempts || 0) + 1,
      lastError: outcome.error,
      sentAt: outcome.status === "sent" ? new Date() : current?.sentAt,
    };
    results[target] = outcome.status;
    if (outcome.status === "failed") console.error(`[enquiry ${lead.referenceNo}] ${target} email failed: ${outcome.error}`);
  }
  lead.markModified("emails");
  await lead.save();
  return results;
}

// Tries unsent emails of recent enquiries again. Claiming moves the next try
// into the future in one step, so two server processes cannot take the same one.
async function retryEnquiryEmails(now = new Date()) {
  const Lead = require("../models/Lead");
  for (let count = 0; count < 20; count += 1) {
    const lead = await Lead.findOneAndUpdate({ emailRetryAt: { $lte: now } }, { $set: { emailRetryAt: new Date(now.getTime() + 10 * 60 * 1000) } });
    if (!lead) return;
    const unsent = ["institute", "admin"].filter((target) => ["pending", "failed"].includes(lead.emails?.[target]?.status));
    const recent = now - lead.createdAt < EMAIL_RETRY_FOR;
    if (!recent) {
      // Too late to repeat safely: leave it to the team, visibly.
      for (const target of unsent) Object.assign(lead.emails[target], { status: "failed", lastError: "Not confirmed. It may have arrived: check before sending it again." });
      if (unsent.length) { lead.markModified("emails"); await lead.save(); }
    }
    const results = unsent.length && recent ? await sendEnquiryEmails(lead, unsent) : {};
    if (!Object.values(results).includes("failed")) await Lead.updateOne({ _id: lead._id }, { $unset: { emailRetryAt: 1 } });
  }
}

module.exports = { retryEnquiryEmails, EMAIL_RETRY_DELAY, sendEnquiryEmails, instituteEmail, adminEmail, setSender, escapeHtml };
