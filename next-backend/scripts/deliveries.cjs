// Inspect and recover the enquiry delivery queue without the running application,
// e.g. after rolling back to a release that does not know the queue.
// See DELIVERY_RUNBOOK.md. Uses MONGO_URI (and, to send, the CRM/email settings).
//
//   node scripts/deliveries.cjs status               counts and settings; exit code 1 = needs attention
//   node scripts/deliveries.cjs list                 undelivered and closed messages, no customer details
//   node scripts/deliveries.cjs export <new folder>  full undelivered messages and PDFs (customer data!)
//   node scripts/deliveries.cjs run                  send everything that is due, once
//   node scripts/deliveries.cjs send <id> [--confirmed]   send one; --confirmed if it may arrive twice
//   node scripts/deliveries.cjs close <id>           stop sending one, e.g. it was found in the inbox
//
// status, list and export only read.
const path = require('node:path');
const fs = require('node:fs');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
mongoose.set('autoIndex', false);
mongoose.set('autoCreate', false);
const Delivery = require('../models/Delivery');
const Lead = require('../models/Lead');
const { InstituteEnquiry } = require('../network/models/engagement');
const deliveries = require('../services/deliveries');

const OPEN = { status: { $nin: ['sent', 'dismissed'] } };
const UNSENT_CART = { source: 'cart-enquiry', $or: ['institute', 'admin'].map(target => ({ [`emails.${target}.status`]: { $in: ['pending', 'failed'] } })) };
const unqueued = Model => Model.find({ outbox: { $exists: true } }).select('+outbox').lean();
const megabytes = bytes => `${(bytes / 1048576).toFixed(1)} MB`;

async function status() {
  const [groups, attention, overdue, oldest, pdf, leads, institutes, carts] = await Promise.all([
    Delivery.aggregate([{ $group: { _id: { kind: '$kind', status: '$status' }, count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    Delivery.countDocuments({ status: { $in: ['failed', 'uncertain'] } }),
    Delivery.countDocuments({ status: { $in: ['pending', 'sending'] }, nextAttemptAt: { $lt: new Date(Date.now() - deliveries.OVERDUE) } }),
    Delivery.findOne(OPEN).sort({ createdAt: 1 }).select('createdAt').lean(),
    Delivery.aggregate([{ $group: { _id: null, bytes: { $sum: '$attachmentBytes' } } }]),
    Lead.countDocuments({ outbox: { $exists: true } }), InstituteEnquiry.countDocuments({ outbox: { $exists: true } }), Lead.countDocuments(UNSENT_CART),
  ]);
  for (const { _id, count } of groups) console.log(`${_id.kind} ${_id.status}: ${count}`);
  console.log(`needs a person: ${attention}`);
  console.log(`overdue (is the worker running?): ${overdue}`);
  console.log(`oldest undelivered: ${oldest ? oldest.createdAt.toISOString() : 'none'}`);
  console.log(`saved but not queued yet: ${leads + institutes}`);
  console.log(`cart enquiries with unsent emails: ${carts}`);
  console.log(`stored PDFs: ${megabytes(pdf[0]?.bytes || 0)} of 200 MB`);
  console.log(`CRM settings: ${deliveries.crmConfigured() ? 'present' : 'MISSING'}; email settings: ${deliveries.emailConfigured() ? 'present' : 'MISSING'}`);
  try {
    const stats = await mongoose.connection.db.stats();
    console.log(`database: ${megabytes(stats.dataSize)} data, ${megabytes(stats.storageSize + stats.indexSize)} on disk`);
  } catch { console.log('database size: not permitted for this user'); }
  if (attention || overdue || !deliveries.crmConfigured() || !deliveries.emailConfigured()) process.exitCode = 1;
}

async function list() {
  const items = await Delivery.find({ status: { $ne: 'sent' } }).sort({ createdAt: 1 }).lean();
  for (const item of items) {
    console.log([item._id, item.kind, item.status, item.createdAt.toISOString(), `attempts=${item.attempts}`, item.firstAmbiguousAt ? `may-have-arrived=${item.firstAmbiguousAt.toISOString()}` : '', item.key, item.lastError].filter(Boolean).join('  '));
  }
  console.log(`${items.length} message(s)`);
}

async function exportAll(folder) {
  if (!folder) throw new Error('Give the name of a new folder');
  const target = path.resolve(folder);
  fs.mkdirSync(target, { mode: 0o700 }); // fails if it exists, so nothing is overwritten
  const messages = await Delivery.find(OPEN).select('+payload').sort({ createdAt: 1 }).lean();
  let pdfs = 0;
  for (const message of messages) {
    if (!message.attachmentBytes) continue;
    const { attachment } = await Delivery.findById(message._id).select('+attachment').lean();
    if (!attachment) continue;
    message.pdf = `${message._id}.pdf`;
    fs.writeFileSync(path.join(target, message.pdf), Buffer.from(attachment.buffer || attachment), { mode: 0o600 });
    pdfs += 1;
  }
  const notQueued = [...await unqueued(Lead), ...await unqueued(InstituteEnquiry)].map(({ _id, createdAt, outbox }) => ({ enquiry: _id, createdAt, messages: outbox }));
  const cartEmails = await Lead.find(UNSENT_CART).lean();
  fs.writeFileSync(path.join(target, 'messages.json'), JSON.stringify({ exportedAt: new Date(), messages, notQueued, cartEmails }, null, 2), { mode: 0o600 });
  console.log(`Exported ${messages.length} message(s), ${pdfs} PDF(s), ${notQueued.length} enquiry(ies) not queued yet and ${cartEmails.length} cart enquiry(ies) to ${target}`);
  console.log('This folder holds customer details. Keep it private and delete it when you are done.');
}

async function run() {
  await deliveries.queueForgotten();
  let total = 0;
  for (let count; (count = await deliveries.processDue()); total += count);
  await require('../utils/enquiryEmails').retryEnquiryEmails();
  console.log(`Tried ${total} due message(s).`);
  await status();
}

async function one(id, action) {
  if (!mongoose.isValidObjectId(id)) throw new Error('Give a message id from "list"');
  const result = await action(id);
  if (!result) throw new Error('Not changed: it does not exist, was already sent, is being sent, or may have arrived (check first, then add --confirmed)');
  const { status: state, lastError } = await Delivery.findById(id).lean();
  console.log(`${id}: ${state}${lastError && state !== 'sent' ? ` (${lastError})` : ''}`);
}

const [command, argument, flag] = process.argv.slice(2);
const commands = {
  status, list, run,
  export: () => exportAll(argument),
  send: () => one(argument, id => deliveries.retry(id, { confirmed: flag === '--confirmed' })),
  close: () => one(argument, deliveries.dismiss),
};
(async () => {
  if (!commands[command]) throw new Error(`Use one of: ${Object.keys(commands).join(', ')}`);
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not set');
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 10000 });
  await commands[command]();
})().catch(error => { console.error(error.message.replace(/mongodb(\+srv)?:\/\/\S+/g, '[database address]')); process.exitCode = 2; }).finally(() => mongoose.disconnect());
