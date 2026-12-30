// Enquiry delivery: the sales email, the design PDF and the CRM copy, including
// outages, lost answers, repeated requests and restarts. A local server stands
// in for the email provider and the CRM; both ignore repeats as the real ones do.
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');

let mongo, provider, server, base, services, Lead, Delivery, deliveries;
const reset = () => { services = { email: 200, crm: 200, requests: [], mails: new Map(), leads: new Map() }; };
const mails = () => [...services.mails.values()];
const leads = () => [...services.leads.values()];
before(async () => {
  provider = http.createServer((req, res) => {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      const kind = req.url === '/emails' ? 'email' : 'crm';
      const data = JSON.parse(body);
      services.requests.push({ kind, key: req.headers['idempotency-key'], data });
      const accept = () => {
        const store = kind === 'email' ? services.mails : services.leads;
        const key = kind === 'email' ? req.headers['idempotency-key'] : data.externalId;
        if (!store.has(key)) store.set(key, data);
      };
      const mode = services[kind];
      if (mode === 'lost') { accept(); return req.socket.destroy(); } // received, but no answer
      if (mode === 200) accept();
      res.writeHead(mode, { 'content-type': 'application/json' });
      res.end(JSON.stringify(mode === 200 ? { id: 'test' } : { message: 'forced for buyer@example.invalid' }));
    });
  });
  await new Promise(resolve => provider.listen(0, '127.0.0.1', resolve));
  const fake = `http://127.0.0.1:${provider.address().port}`;
  mongo = await MongoMemoryServer.create();
  Object.assign(process.env, {
    RESEND_API_KEY: 're_test_placeholder', RESEND_BASE_URL: fake, EMAIL_FROM: 'from@example.invalid', EMAIL_TO: 'to@example.invalid',
    CRM_API_URL: `${fake}/api/coachinpromo/capture-lead`, CRM_API_KEY: 'test', JWT_SECRET: 'test-only',
  });
  await mongoose.connect(mongo.getUri('delivery'));
  const app = require('../app');
  Lead = require('../models/Lead'); Delivery = require('../models/Delivery'); deliveries = require('../services/deliveries');
  await Promise.all([Lead.init(), Delivery.init()]);
  server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise(resolve => server.close(resolve));
  await new Promise(resolve => provider.close(resolve));
  await mongoose.disconnect(); await mongo.stop();
});
beforeEach(async () => {
  reset(); require('../network/services/rateLimit').reset();
  await Promise.all([Lead.deleteMany({}), Delivery.deleteMany({})]);
});

const makePdf = ({ extra = '', pages = 1, picture = '\xFF\xD8\xFF\xE0 picture stream endobj ( bytes' } = {}) => Buffer.from([
  '%PDF-1.3\n%\xBA\xDF\xAC\xE0\n',
  ...Array.from({ length: pages }, (_, i) => `${i + 3} 0 obj\n<</Type /Page\n/Parent 1 0 R>>\nendobj\n`),
  `9 0 obj\n<<\n/Type /XObject\n/Subtype /Image\n/Filter /DCTDecode\n/Length ${picture.length}\n>>\nstream\n`, picture, '\nendstream\nendobj\n',
  extra, '10 0 obj\n<<\n/Producer (jsPDF \\(test\\))\n>>\nendobj\ntrailer\n<<>>\nstartxref\n0\n%%EOF'].join(''), 'latin1');
const send = (fields, file = makePdf(), headers = {}) => {
  const form = new FormData();
  if (file) form.append('pdf', new Blob([file], { type: 'application/pdf' }), 'customized-design.pdf');
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  return fetch(`${base}/api/send-email`, { method: 'POST', body: form, headers });
};
const buyer = { name: 'Buyer', email: 'buyer@example.invalid', mobile: '9876543210' };
const submit = (fields = {}, key) => fetch(`${base}/api/leads`, { method: 'POST', headers: { 'content-type': 'application/json', ...(key ? { 'idempotency-key': key } : {}) }, body: JSON.stringify({ ...buyer, ...fields }) });
const until = async (check, what) => { for (let i = 0; i < 150; i += 1) { if (await check()) return; await new Promise(resolve => setTimeout(resolve, 20)); } assert.fail(`timed out: ${what}`); };
const settled = (count = 1) => until(async () => await Delivery.countDocuments({ attempts: { $gt: 0 }, status: { $ne: 'sending' } }) >= count, 'first attempts');
const later = minutes => new Date(Date.now() + minutes * 60000);

test('the sales email carries the product, sizes, notes, reply address and an intact PDF', async () => {
  const response = await send({ phone: '9876543210', email: 'buyer@example.invalid', product: 'Custom polo T-shirt', message: 'Material: Cotton', quantity: '250', sizes: JSON.stringify({ M: 10, L: 0 }) });
  assert.equal(response.status, 202);
  await settled();
  const [mail] = mails();
  assert.equal(mail.reply_to, 'buyer@example.invalid');
  assert.ok(Buffer.from(mail.attachments[0].content, 'base64').equals(makePdf()));
  for (const expected of ['Product: Custom polo T-shirt', 'Material: Cotton', 'Quantity: 250', 'Sizes: M: 10', 'Company: -']) assert.ok(mail.text.includes(expected), expected);
  assert.doesNotMatch(mail.text, /undefined/);
});
test('requests that sales could not act on are refused without sending', async () => {
  assert.equal((await send({})).status, 400, 'no contact details');
  assert.equal((await send({ phone: '123' })).status, 400, 'short phone');
  assert.equal((await send({ email: 'nope' })).status, 400, 'bad email');
  assert.equal((await send({ phone: '9876543210' }, 'MZ not a pdf')).status, 400, 'content is not a PDF');
  assert.equal((await send({ phone: '9876543210' }, makePdf({ picture: `\xFF\xD8\xFF${'x'.repeat(10 * 1024 * 1024)}` }))).status, 400, 'over 10 MB');
  assert.equal(await Delivery.countDocuments(), 0);
});
test('a design PDF may only contain pictures', () => {
  const { designPdfProblem } = require('../utils/designPdf');
  assert.equal(designPdfProblem(makePdf()), null);
  assert.equal(designPdfProblem(makePdf({ pages: 2 })), null);
  const refused = {
    script: { extra: '5 0 obj\n<</OpenAction <</S /JavaScript /JS (x)>>>>\nendobj\n' },
    'script with an escaped name': { extra: '5 0 obj\n<</S /J#61vaScript>>\nendobj\n' },
    'embedded file': { extra: '5 0 obj\n<</EmbeddedFiles 6 0 R>>\nendobj\n' },
    link: { extra: '5 0 obj\n<</S /URI /URI (http://x)>>\nendobj\n' },
    'script hidden behind a fake stream in a string': { extra: '5 0 obj\n<</A (>> stream\n) /JS (x) /B (endstream)>>\nendobj\n' },
    'script hidden behind a comment': { extra: '5 0 obj\n% <<>> stream\n<</JS (x)>>\n% endstream\nendobj\n' },
    'too many pages': { pages: 3 },
    'picture that is not a picture': { picture: 'MZ program' },
  };
  for (const [name, options] of Object.entries(refused)) assert.ok(designPdfProblem(makePdf(options)), name);
  assert.ok(designPdfProblem(makePdf().subarray(0, 200)), 'cut off');
});
test('changing X-Forwarded-For does not get around the rate limit', async () => {
  const statuses = [];
  for (let i = 0; i < 16; i += 1) statuses.push((await send({}, null, { 'X-Real-IP': '203.0.113.7', 'X-Forwarded-For': `10.0.0.${i}, 203.0.113.7` })).status);
  assert.equal(statuses[14], 400);
  assert.equal(statuses[15], 429);
});
test('forwarding headers count only when they come from our own proxy', () => {
  const { clientIp } = require('../network/services/util');
  const from = (remoteAddress, headers = {}) => clientIp({ headers, socket: { remoteAddress } });
  const forged = { 'x-forwarded-for': '1.2.3.4', 'x-real-ip': '1.2.3.4' };
  assert.equal(from('198.51.100.9', forged), '198.51.100.9', 'direct connection: headers ignored');
  assert.equal(from('127.0.0.1', { 'x-forwarded-for': '1.2.3.4, 203.0.113.7' }), '203.0.113.7', 'nginx appends the real address');
  assert.equal(from('::ffff:127.0.0.1', { 'x-forwarded-for': '203.0.113.7, 127.0.0.1' }), '203.0.113.7', 'our own hops are skipped');
  assert.equal(from('127.0.0.1', { 'x-real-ip': '203.0.113.7' }), '203.0.113.7');
  assert.equal(from('127.0.0.1'), '127.0.0.1');
  process.env.TRUSTED_PROXIES = '10.0.0.5';
  try { assert.equal(from('10.0.0.5', { 'x-forwarded-for': '203.0.113.7' }), '203.0.113.7'); } finally { delete process.env.TRUSTED_PROXIES; }
  assert.equal(from('10.0.0.5', { 'x-forwarded-for': '203.0.113.7' }), '10.0.0.5');
});
test('sign-in rejects query objects and limits guessing', async () => {
  const login = body => fetch(`${base}/api/users/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(response => response.status);
  assert.equal(await login({ email: { $ne: null }, password: 'x' }), 400);
  const statuses = [];
  for (let i = 0; i < 30; i += 1) statuses.push(await login({ email: 'a@example.invalid', password: 'x' }));
  assert.equal(statuses[0], 401);
  assert.equal(statuses[29], 429);
});
test('JSON bodies are capped at 1 MB while larger multipart PDFs still work', async () => {
  const post = size => fetch(`${base}/api/send-email`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone: '9876543210', message: 'x'.repeat(size) }) });
  assert.equal((await post(900 * 1024)).status, 202);
  assert.equal((await post(1100 * 1024)).status, 413);
  assert.equal((await send({ phone: '9876543210' }, makePdf({ picture: `\xFF\xD8\xFF${'x'.repeat(9 * 1024 * 1024)}` }))).status, 202);
  await settled(2);
});

test('a lead is emailed to sales and copied to the CRM once, then its details are erased from the queue', async () => {
  const response = await submit({ quantity: '40', source: 'Contact page' }, 'form-key-1');
  assert.equal(response.status, 201);
  assert.equal((await response.json()).crm, 'queued');
  await settled(2);
  assert.equal(mails()[0].reply_to, buyer.email);
  assert.equal(leads()[0].externalId, 'web-form-key-1');
  assert.equal(leads()[0].quantity, '40');
  const stored = await Delivery.find().select('+payload +attachment').lean();
  assert.deepEqual(stored.map(d => [d.status, d.payload, d.attachment]), [['sent', undefined, undefined], ['sent', undefined, undefined]]);
  assert.ok(stored.every(d => d.expiresAt));
});
test('repeated and simultaneous requests with one key make one lead, one email and one CRM copy', async () => {
  const responses = await Promise.all(Array.from({ length: 6 }, () => submit({}, 'double-click')));
  const ids = new Set(await Promise.all(responses.map(async response => (await response.json()).lead._id)));
  assert.equal(ids.size, 1);
  await settled(2);
  assert.equal((await submit({}, 'double-click')).status, 200);
  assert.deepEqual([await Lead.countDocuments(), services.requests.length], [1, 2]);
  await submit({}); await submit({});
  assert.equal(await Lead.countDocuments(), 3, 'without a key each request is its own enquiry');
  await settled(6);
});
test('an outage of both services delays delivery instead of losing it', async () => {
  Object.assign(services, { email: 500, crm: 503 });
  assert.equal((await submit({}, 'outage-key')).status, 201);
  await settled(2);
  const waiting = await Delivery.find().lean();
  assert.ok(waiting.every(d => d.status === 'pending' && d.nextAttemptAt > new Date()));
  assert.ok(waiting.every(d => !/buyer@/.test(d.lastError)), 'no customer details in error text');
  await deliveries.processDue({ now: new Date() });
  assert.equal(services.requests.length, 2, 'not before the wait is over');
  Object.assign(services, { email: 200, crm: 200 });
  await deliveries.processDue({ now: later(2) });
  assert.deepEqual([mails().length, leads().length], [1, 1]);
});
test('when the answer is lost, the retry is recognised as a repeat', async () => {
  Object.assign(services, { email: 'lost', crm: 'lost' });
  await submit({}, 'lost-answer');
  await settled(2);
  assert.equal(await Delivery.countDocuments({ status: 'pending', firstAmbiguousAt: { $exists: true } }), 2);
  Object.assign(services, { email: 200, crm: 200 });
  await deliveries.processDue({ now: later(2) });
  assert.deepEqual([services.requests.length, mails().length, leads().length], [4, 1, 1]);
  assert.equal(await Delivery.countDocuments({ status: 'sent' }), 2);
});
test('an email that may have arrived is not repeated once the provider has forgotten its key', async () => {
  Object.assign(services, { email: 'lost', crm: 'lost' });
  await submit({}, 'old-ambiguous');
  await settled(2);
  Object.assign(services, { email: 200, crm: 200 });
  await deliveries.processDue({ now: later(24 * 60) });
  assert.equal(await Delivery.countDocuments({ kind: 'email', status: 'uncertain' }), 1);
  assert.equal(await Delivery.countDocuments({ kind: 'crm', status: 'sent' }), 1, 'the CRM always recognises the id');
  assert.equal(services.requests.filter(r => r.kind === 'email').length, 1);
});
test('refused messages stop at once, and endless failures stop after the last attempt', async () => {
  Object.assign(services, { email: 500, crm: 400 });
  await submit({}, 'refused-key');
  await settled(2);
  assert.equal((await Delivery.findOne({ kind: 'crm' })).status, 'failed');
  services.email = 429; // nothing was accepted, so repeating stays safe
  await Delivery.updateOne({ kind: 'email' }, { $unset: { firstAmbiguousAt: 1 } });
  for (let day = 1; day < 14; day += 1) await deliveries.processDue({ now: later(day * 24 * 60) });
  const email = await Delivery.findOne({ kind: 'email' });
  assert.deepEqual([email.status, email.attempts], ['failed', deliveries.MAX_ATTEMPTS]);
});
test('work interrupted by a restart is finished, and several workers never send twice', async () => {
  // Stopped after saving the lead, before queueing.
  const lead = new Lead(buyer);
  lead.outbox = [deliveries.crmMessage({ name: 'Buyer', phone: buyer.mobile, externalId: 'restart-1' })];
  await lead.save();
  await deliveries.queueForgotten(-1000);
  assert.equal((await Lead.findById(lead._id).select('+outbox')).outbox, undefined);
  // Stopped while sending.
  await Delivery.updateOne({ key: 'crm:restart-1' }, { status: 'sending', attempts: 1, lockedUntil: later(-1) });
  for (let i = 0; i < 20; i += 1) await deliveries.enqueue({ key: `email:${i}`, kind: 'email', payload: { subject: 's', text: 't' } });
  await Promise.all(Array.from({ length: 5 }, () => deliveries.processDue()));
  assert.equal(services.requests.length, 21);
  assert.equal(await Delivery.countDocuments({ status: 'sent' }), 21);
});
test('without the CRM settings the CRM copy is stored and waits, instead of falling back to the browser', async () => {
  const key = process.env.CRM_API_KEY;
  delete process.env.CRM_API_KEY;
  try {
    assert.equal((await (await submit({}, 'no-crm-settings')).json()).crm, 'queued');
    await settled(1); // the email
    assert.equal(await deliveries.processDue(), 0);
  } finally { process.env.CRM_API_KEY = key; }
  const waiting = await Delivery.findOne({ kind: 'crm' });
  assert.deepEqual([waiting.status, waiting.attempts], ['pending', 0]);
  assert.equal(await deliveries.processDue(), 1);
  assert.equal(leads().length, 1);
});
test('the design reaches sales once; without it they still hear about the lead', async () => {
  const lead = key => submit({ notify: false }, key);
  await lead('design-lead-1');
  await until(() => Delivery.exists({ key: 'design-missing:design-lead-1' }), 'reminder');
  for (let i = 0; i < 2; i += 1) assert.equal((await send({ phone: buyer.mobile, submission: 'design-send-1', lead: 'design-lead-1' })).status, 202);
  await settled(2);
  await deliveries.processDue({ now: later(20) });
  assert.deepEqual(mails().map(mail => mail.subject), ['New Enquiry from CoachingPromo']);
  await lead('design-lead-2');
  await until(() => Delivery.exists({ key: 'design-missing:design-lead-2' }), 'reminder');
  await deliveries.processDue({ now: later(10) });
  assert.equal(mails().length, 1, 'waits for the design first');
  await deliveries.processDue({ now: later(20) });
  assert.match(mails()[1].subject, /design not received/);
});
test('an admin can see failed messages without customer data, retry them and close them', async () => {
  const User = require('../models/user');
  const user = await User.create({ name: 'Admin', email: 'admin@example.invalid', password: 'secret-password', role: 'admin' });
  const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET);
  const call = (path = '', method = 'GET', auth = token) => fetch(`${base}/api/deliveries${path}`, { method, headers: { authorization: `Bearer ${auth}` } });
  services.crm = 400;
  await submit({}, 'admin-key');
  await settled(2);
  assert.equal((await call('', 'GET', 'wrong')).status, 401);
  const list = await (await call()).json();
  assert.equal(list.total, 1);
  assert.equal(list.items[0].payload, undefined);
  assert.equal(list.crmConfigured, true);
  const key = process.env.CRM_API_KEY;
  delete process.env.CRM_API_KEY;
  try {
    assert.equal((await call(`/${list.items[0]._id}/retry`, 'POST')).status, 409, 'nothing to send it with');
    assert.equal((await (await call()).json()).crmConfigured, false);
  } finally { process.env.CRM_API_KEY = key; }
  services.crm = 200;
  const retried = await (await call(`/${list.items[0]._id}/retry`, 'POST')).json();
  assert.equal(retried.delivery.status, 'sent');
  assert.equal(leads().length, 1);
  assert.equal((await call(`/${list.items[0]._id}/retry`, 'POST')).status, 409);
  assert.equal((await Lead.findOne()).history[0].action, 'delivery-retry');
});
test('Send now keeps the mark of an email that may have arrived, and asks before repeating an uncertain one', async () => {
  const id = async () => (await Delivery.findOne({ kind: 'email' }))._id;
  services.email = 'lost';
  await submit({}, 'maybe-arrived');
  await settled(2);
  services.email = 429;
  const marked = (await Delivery.findOne({ kind: 'email' })).firstAmbiguousAt;
  await deliveries.retry(await id());
  assert.deepEqual((await Delivery.findOne({ kind: 'email' })).firstAmbiguousAt, marked);
  services.email = 400; // refused now, but the first attempt may have arrived
  assert.equal(await deliveries.retry(await id()), 'uncertain');
  const before = services.requests.length;
  assert.equal(await deliveries.retry(await id()), null);
  assert.equal(services.requests.length, before, 'nothing sent without confirmation');
  services.email = 200;
  assert.equal(await deliveries.retry(await id(), { confirmed: true }), 'sent');
});
test('closing keeps the message for 30 days, and undelivered messages never expire', async () => {
  services.email = 400;
  await submit({}, 'close-me');
  await settled(2);
  const failed = await Delivery.findOne({ kind: 'email' });
  assert.deepEqual([failed.status, failed.expiresAt], ['failed', undefined]);
  await deliveries.dismiss(failed._id);
  const closed = await Delivery.findById(failed._id).select('+payload');
  assert.ok(closed.payload.text.includes(buyer.mobile));
  assert.ok(closed.expiresAt > later(29 * 24 * 60));
  services.email = 200;
  await deliveries.processDue({ now: later(24 * 60) });
  assert.equal(mails().length, 0, 'closed messages are not sent');
  assert.equal(await deliveries.retry(failed._id, { confirmed: true }), 'sent');
  assert.equal((await Delivery.findById(failed._id)).attempts, 1);
});
test('cart emails left over from a long interruption are shown as failed, not dropped or repeated', async () => {
  const { retryEnquiryEmails, setSender } = require('../utils/enquiryEmails');
  let sentCount = 0; setSender(async () => { sentCount += 1; });
  try {
    const lead = await Lead.create({ ...buyer, source: 'cart-enquiry', referenceNo: 'CPE-2', items: [], emailRetryAt: later(-1), emails: { institute: { status: 'sent' }, admin: {} } });
    await Lead.collection.updateOne({ _id: lead._id }, { $set: { createdAt: later(-48 * 60) } });
    await retryEnquiryEmails();
    const saved = await Lead.findById(lead._id);
    assert.deepEqual([sentCount, saved.emails.admin.status, saved.emails.institute.status], [0, 'failed', 'sent']);
  } finally { setSender(null); }
});
test('cart enquiry emails are tried again automatically with the same key', async () => {
  const { sendEnquiryEmails, retryEnquiryEmails, setSender } = require('../utils/enquiryEmails');
  const attempts = []; let down = true;
  setSender(async (message, key) => { attempts.push(key); if (down) throw new Error('down'); });
  try {
    const lead = await Lead.create({ ...buyer, source: 'cart-enquiry', referenceNo: 'CPE-1', companyname: 'Acme', items: [], emailRetryAt: later(-1), emails: { institute: {}, admin: {} } });
    await sendEnquiryEmails(lead);
    down = false;
    await Promise.all([retryEnquiryEmails(), retryEnquiryEmails()]);
    assert.equal(attempts.length, 4);
    assert.deepEqual(attempts.slice(2), attempts.slice(0, 2));
    const saved = await Lead.findById(lead._id).select('+emailRetryAt');
    assert.deepEqual([saved.emails.admin.status, saved.emails.institute.status, saved.emailRetryAt], ['sent', 'sent', undefined]);
  } finally { setSender(null); }
});
