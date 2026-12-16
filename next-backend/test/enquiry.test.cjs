// Cart enquiry (enquiry-based checkout) integration tests on a throwaway
// in-memory MongoDB. Never touches MONGO_URI; email goes to a local fake.
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'enquiry-test-secret';
process.env.NETWORK_DISABLE_RATE_LIMIT = 'true';
process.env.RESEND_API_KEY = 're_test_placeholder';
process.env.EMAIL_FROM = 'CoachingPromo <test@example.invalid>';
process.env.EMAIL_TO = 'sales@example.invalid';
process.env.PUBLIC_SITE_URL = 'https://www.example.invalid';
const realFetch = globalThis.fetch;
globalThis.fetch = (url, options) => {
  if (String(url?.url || url).startsWith('http://127.0.0.1')) return realFetch(url, options);
  return Promise.reject(new Error('Outbound network blocked in tests'));
};

const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../app');
const User = require('../models/user');
const Product = require('../models/product');
const Lead = require('../models/Lead');
const Institute = require('../network/models/Institute');
const emails = require('../utils/enquiryEmails');
const { normaliseMobile } = require('../routes/enquiryRoutes');

let mongo, server, base, adminToken, admin2, userToken, instituteToken, otherInstituteToken, suspendedToken, active, selection, hidden, onSale;
let outbox = [];
let failEmails = false;
emails.setSender(async message => {
  if (failEmails) throw new Error('SMTP unavailable');
  outbox.push(message);
});

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all(mongoose.modelNames().map(name => mongoose.model(name).syncIndexes()));
  const adminUser = await User.create({ name: 'Asha Admin', email: 'admin@example.invalid', password: 'x'.repeat(10), role: 'admin' });
  admin2 = await User.create({ name: 'Ravi Sales', email: 'ravi@example.invalid', password: 'x'.repeat(10), role: 'admin' });
  const shopper = await User.create({ name: 'Shopper', email: 'shop@example.invalid', password: 'x'.repeat(10), role: 'user', billingDetails: { fullName: 'Sunita Rao', institutionName: 'Rao Classes', mobile: '9876543210', city: 'Pune', state: 'Maharashtra' } });
  adminToken = jwt.sign({ id: adminUser._id }, process.env.JWT_SECRET);
  userToken = jwt.sign({ id: shopper._id }, process.env.JWT_SECRET);
  const institute = await Institute.create({ name: 'Bright Future Academy', slug: 'bright-future-academy', ownerName: 'Meera Iyer', email: 'meera@example.invalid', phone: '9123456780', city: 'Noida', citySlug: 'noida', state: 'Uttar Pradesh', address: 'Sector 18', passwordHash: 'x'.repeat(20), status: 'approved' });
  const sign = inst => jwt.sign({ sub: String(inst._id), typ: 'institute', v: inst.tokenVersion || 0 }, process.env.JWT_SECRET, { audience: 'cp-institute', expiresIn: '1h' });
  instituteToken = sign(institute);
  otherInstituteToken = sign(await Institute.create({ name: 'Other Academy', slug: 'other-academy', ownerName: 'Arun Das', email: 'arun@example.invalid', phone: '9123456781', city: 'Patna', citySlug: 'patna', state: 'Bihar', address: 'Boring Road' }));
  suspendedToken = sign(await Institute.create({ name: 'Closed Academy', slug: 'closed-academy', ownerName: 'Neha Jain', email: 'neha@example.invalid', phone: '9123456782', city: 'Indore', citySlug: 'indore', state: 'Madhya Pradesh', address: 'AB Road', status: 'suspended' }));
  active = await Product.create({ name: 'Branded Hoodie', slug: 'branded-hoodie', price: 650, images: [{ url: '/uploads/products/1.webp' }], catalogue: { features: ['Logo embroidery'], showPrice: false } });
  selection = await Product.create({ name: 'Design Service', slug: 'design-service', price: 999, catalogue: { quantityMode: 'selection', showPrice: true, priceNote: 'per design', sortOrder: -1 } });
  hidden = await Product.create({ name: 'Old Bag', slug: 'old-bag', price: 100, isActive: false });
  onSale = await Product.create({ name: 'Sale Diary', slug: 'sale-diary', price: 500, salePrice: 400, catalogue: { showPrice: true } });
  server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise(resolve => server.close(resolve));
  await mongoose.disconnect();
  await mongo.stop();
});
beforeEach(async () => { outbox = []; failEmails = false; await Lead.deleteMany({}); });

const call = (method, url, body, token, headers = {}) => fetch(base + url, {
  method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
  body: body === undefined ? undefined : JSON.stringify(body),
});
const submit = (body, token = instituteToken, headers = {}) => call('POST', '/api/enquiries', body, token, headers);
const valid = (overrides = {}) => ({
  instituteName: 'Rao Classes', contactName: 'Sunita Rao', email: 'Sunita@Example.invalid', mobile: '+91 98765-43210', city: 'Pune',
  message: 'Need 120 hoodies before March.', preferredContact: 'whatsapp',
  items: [{ product: String(active._id), qty: 100, color: 'Navy', size: 'L' }, { product: String(active._id), qty: 20, color: 'Navy', size: 'L' }, { product: String(selection._id), qty: 7 }],
  ...overrides,
});

test('mobile numbers are normalised to 10 Indian digits', () => {
  assert.equal(normaliseMobile('+91 98765-43210'), '9876543210');
  assert.equal(normaliseMobile('09876543210'), '9876543210');
  assert.equal(normaliseMobile('12345'), null);
  assert.equal(normaliseMobile('5876543210'), null);
});

test('catalogue lists only active products and hides prices unless the admin shows them', async () => {
  const response = await call('GET', '/api/products/catalogue');
  assert.equal(response.status, 200);
  const { items, instituteTypes } = await response.json();
  assert.deepEqual(items.map(item => item.name), ['Design Service', 'Branded Hoodie', 'Sale Diary']);
  const hoodie = items.find(item => item.slug === 'branded-hoodie');
  assert.equal(hoodie.pricing.show, false);
  assert.equal(hoodie.pricing.price, undefined);
  assert.deepEqual(hoodie.features, ['Logo embroidery']);
  const service = items.find(item => item.slug === 'design-service');
  assert.deepEqual(service.pricing, { show: true, price: 999, salePrice: null, note: 'per design' });
  assert.equal(service.quantityMode, 'selection');
  assert.ok(instituteTypes.includes('coaching-institute'));
  assert.equal((await (await call('GET', '/api/products/catalogue')).json()).instituteDiscountPct, 20);
});

test('account prefill is for institutes only', async () => {
  const institute = await (await call('GET', '/api/enquiries/account', undefined, instituteToken)).json();
  assert.deepEqual(institute.account, { kind: 'institute', instituteName: 'Bright Future Academy', contactName: 'Meera Iyer', email: 'meera@example.invalid', mobile: '9123456780', city: 'Noida, Uttar Pradesh' });
  for (const token of [undefined, userToken, adminToken, jwt.sign({ id: admin2._id }, 'wrong-secret')]) {
    assert.equal((await call('GET', '/api/enquiries/account', undefined, token)).status, 401);
  }
});

test('only signed-in, active institutes can submit: not guests, customers, admins or suspended accounts', async () => {
  for (const token of [null, userToken, adminToken]) assert.equal((await submit(valid(), token)).status, 401); // null = guest (undefined would use the default institute token)
  const suspended = await submit(valid(), suspendedToken);
  assert.equal(suspended.status, 403);
  assert.equal((await suspended.json()).code, 'account_read_only');
  assert.equal(await Lead.countDocuments(), 0);
});

test('validate-items reports inactive and missing products', async () => {
  const missing = new mongoose.Types.ObjectId();
  const response = await call('POST', '/api/enquiries/validate-items', { ids: [String(active._id), String(hidden._id), String(missing)] });
  const { items } = await response.json();
  assert.deepEqual(items.map(item => item.available), [true, false, false]);
});

test('invalid submissions are rejected with field errors and nothing is saved', async () => {
  const response = await submit(valid({ instituteName: '', email: 'not-an-email', mobile: '12345', city: '', items: [] }));
  assert.equal(response.status, 400);
  const { errors } = await response.json();
  assert.deepEqual(Object.keys(errors).sort(), ['city', 'email', 'instituteName', 'items', 'mobile']);
  assert.equal(await Lead.countDocuments(), 0);
});

test('an enquiry with an inactive product is refused and lists the product', async () => {
  const response = await submit(valid({ items: [{ product: String(active._id), qty: 2 }, { product: String(hidden._id), qty: 1 }] }));
  assert.equal(response.status, 409);
  const body = await response.json();
  assert.equal(body.code, 'unavailable_items');
  assert.deepEqual(body.unavailable, [String(hidden._id)]);
  assert.equal(await Lead.countDocuments(), 0);
});

test('a valid enquiry is saved with a reference, server product data and both emails', async () => {
  const response = await submit(valid({ items: [...valid().items, { product: String(active._id), qty: 1, name: '<script>Fake name</script>' }] }));
  assert.equal(response.status, 201);
  const result = await response.json();
  assert.match(result.referenceNo, /^CPE-\d{6}-[A-Z2-9]{5}$/);
  assert.deepEqual(result.emails, { institute: 'sent', admin: 'sent' });
  const lead = await Lead.findById(result.id).lean();
  assert.equal(lead.source, 'cart-enquiry');
  assert.equal(lead.status, 'New');
  assert.equal(lead.email, 'sunita@example.invalid');
  assert.equal(lead.mobile, '9876543210');
  assert.equal(lead.companyname, 'Rao Classes');
  assert.equal(lead.preferredContact, 'whatsapp');
  assert.equal(lead.account.kind, 'institute');
  // Same product + options merged; the selection-only service always counts once.
  const navy = lead.items.find(item => item.color === 'Navy');
  assert.equal(navy.qty, 120);
  assert.equal(navy.name, 'Branded Hoodie');
  assert.equal(lead.items.find(item => item.name === 'Design Service').qty, 1);
  assert.ok(lead.items.every(item => !item.name.includes('script')));
  assert.equal(outbox.length, 2);
  const [ack, notice] = outbox;
  assert.equal(ack.to, 'sunita@example.invalid');
  assert.match(ack.subject, new RegExp(result.referenceNo));
  assert.match(ack.text, /Branded Hoodie/);
  assert.match(ack.html, /Design Service/);
  assert.equal(notice.to, 'sales@example.invalid');
  assert.equal(notice.replyTo, 'sunita@example.invalid');
  assert.match(notice.text, new RegExp(`https://www.example.invalid/admin/enquiries\\?ref=${result.referenceNo}`));
});

test('user-supplied text is escaped in the HTML emails', async () => {
  const response = await submit(valid({ instituteName: '<b>Evil</b> Classes', message: '<img src=x onerror=alert(1)>' }));
  assert.equal(response.status, 201);
  for (const message of outbox) {
    assert.ok(!message.html.includes('<img src=x'));
    assert.ok(!message.html.includes('<b>Evil</b>'));
  }
});

test('the same idempotency key returns the first enquiry, even when sent concurrently', async () => {
  const key = 'checkout-attempt-12345';
  const responses = await Promise.all(Array.from({ length: 4 }, () => submit(valid(), instituteToken, { 'Idempotency-Key': key })));
  const results = await Promise.all(responses.map(response => response.json()));
  assert.equal(new Set(results.map(result => result.referenceNo)).size, 1);
  assert.equal(await Lead.countDocuments(), 1);
  assert.equal(responses.filter(response => response.status === 201).length, 1);
});

test('re-submitting the same cart without a key within minutes is treated as a duplicate', async () => {
  const first = await (await submit(valid())).json();
  const second = await submit(valid());
  assert.equal(second.status, 200);
  const body = await second.json();
  assert.equal(body.duplicate, true);
  assert.equal(body.referenceNo, first.referenceNo);
  assert.equal(await Lead.countDocuments(), 1);
});

test('the honeypot field accepts silently and saves nothing', async () => {
  const response = await submit(valid({ website: 'http://spam.example' }));
  assert.equal(response.status, 201);
  assert.equal(await Lead.countDocuments(), 0);
});

test('an email failure keeps the enquiry, records the failure and can be retried by an admin', async () => {
  failEmails = true;
  const response = await submit(valid());
  assert.equal(response.status, 201);
  const result = await response.json();
  assert.deepEqual(result.emails, { institute: 'failed', admin: 'failed' });
  const saved = await Lead.findById(result.id).lean();
  assert.equal(saved.emails.institute.status, 'failed');
  assert.match(saved.emails.institute.lastError, /SMTP unavailable/);

  failEmails = false;
  const retry = await call('POST', `/api/enquiries/${result.id}/resend-email`, {}, adminToken);
  assert.equal(retry.status, 200);
  const retried = await retry.json();
  assert.deepEqual(retried.results, { institute: 'sent', admin: 'sent' });
  assert.equal(retried.enquiry.emails.institute.attempts, 2);
  assert.ok(retried.enquiry.history.some(entry => entry.action === 'email-retry'));
});

test('admin endpoints refuse guests, customers and institute sessions', async () => {
  const lead = await (await submit(valid())).json();
  for (const token of [undefined, userToken, instituteToken]) {
    assert.equal((await call('GET', '/api/enquiries', undefined, token)).status, 401);
    assert.equal((await call('GET', `/api/enquiries/${lead.id}`, undefined, token)).status, 401);
    assert.equal((await call('PATCH', `/api/enquiries/${lead.id}`, { status: 'Converted' }, token)).status, 401);
    assert.equal((await call('POST', `/api/enquiries/${lead.id}/notes`, { text: 'x' }, token)).status, 401);
  }
  assert.equal((await Lead.findById(lead.id)).status, 'New');
});

test('admins can search, filter, update status, assign, add notes and log contact', async () => {
  const cart = await (await submit(valid())).json();
  await Lead.create({ name: 'Popup visitor', mobile: '9000000000', productInterest: 'General enquiry', source: 'popup' });

  const all = await (await call('GET', '/api/enquiries', undefined, adminToken)).json();
  assert.equal(all.total, 2);
  assert.equal(all.counts.New, 2);
  const onlyCart = await (await call('GET', '/api/enquiries?type=cart', undefined, adminToken)).json();
  assert.equal(onlyCart.total, 1);
  const byRef = await (await call('GET', `/api/enquiries?q=${cart.referenceNo}`, undefined, adminToken)).json();
  assert.equal(byRef.items[0].referenceNo, cart.referenceNo);
  const byProduct = await (await call('GET', '/api/enquiries?q=hoodie', undefined, adminToken)).json();
  assert.equal(byProduct.total, 1);

  assert.equal((await call('PATCH', `/api/enquiries/${cart.id}`, { status: 'Shipped' }, adminToken)).status, 400);
  assert.equal((await call('PATCH', `/api/enquiries/${cart.id}`, { assignedTo: String(new mongoose.Types.ObjectId()) }, adminToken)).status, 400);
  const updated = await (await call('PATCH', `/api/enquiries/${cart.id}`, { status: 'Quotation Shared', assignedTo: String(admin2._id) }, adminToken)).json();
  assert.equal(updated.enquiry.status, 'Quotation Shared');
  assert.equal(updated.enquiry.assignedTo.name, 'Ravi Sales');

  const noted = await (await call('POST', `/api/enquiries/${cart.id}/notes`, { text: 'Sent quote for 120 units' }, adminToken)).json();
  assert.equal(noted.enquiry.notes[0].authorName, 'Asha Admin');
  const logged = await (await call('POST', `/api/enquiries/${cart.id}/contact-log`, { channel: 'whatsapp' }, adminToken)).json();
  assert.deepEqual(logged.enquiry.history.map(entry => entry.action), ['submitted', 'status', 'assigned', 'note', 'contacted']);

  const quoted = await (await call('GET', '/api/enquiries?status=Quotation%20Shared', undefined, adminToken)).json();
  assert.equal(quoted.total, 1);
  const mine = await (await call('GET', `/api/enquiries?assigned=${admin2._id}`, undefined, adminToken)).json();
  assert.equal(mine.total, 1);
  const team = await (await call('GET', '/api/enquiries/team', undefined, adminToken)).json();
  assert.deepEqual(team.team.map(member => member.name), ['Asha Admin', 'Ravi Sales']);
});

test('legacy lead status endpoint accepts the new statuses and records history', async () => {
  const lead = await Lead.create({ name: 'Older lead', email: 'old@example.invalid' });
  const response = await call('PATCH', `/api/leads/${lead._id}/status`, { status: 'Discussion in Progress' }, adminToken);
  assert.equal(response.status, 200);
  const saved = await Lead.findById(lead._id).lean();
  assert.equal(saved.status, 'Discussion in Progress');
  assert.equal(saved.history[0].to, 'Discussion in Progress');
});

test('institutes see only their own enquiries, without internal admin data', async () => {
  const mine = await (await submit(valid())).json();
  await call('POST', `/api/enquiries/${mine.id}/notes`, { text: 'Internal: offer 10% discount' }, adminToken);
  await call('PATCH', `/api/enquiries/${mine.id}`, { status: 'Quotation Shared', assignedTo: String(admin2._id) }, adminToken);
  const own = await (await call('GET', '/api/enquiries/mine', undefined, instituteToken)).json();
  assert.equal(own.items.length, 1);
  assert.equal(own.items[0].referenceNo, mine.referenceNo);
  assert.equal(own.items[0].status, 'Quotation Shared');
  assert.equal(own.items[0].items[0].name, 'Branded Hoodie');
  for (const hidden of ['notes', 'history', 'assignedTo', 'emails', 'idempotencyKey', 'email', 'mobile']) assert.equal(own.items[0][hidden], undefined, hidden);
  const other = await (await call('GET', '/api/enquiries/mine', undefined, otherInstituteToken)).json();
  assert.deepEqual(other.items, []);
  for (const token of [undefined, userToken, adminToken]) assert.equal((await call('GET', '/api/enquiries/mine', undefined, token)).status, 401);
});

test('approved institutes get 20% off the public (sale) price, recorded on the enquiry', async () => {
  const response = await submit(valid({ items: [{ product: String(active._id), qty: 10 }, { product: String(selection._id), qty: 1 }, { product: String(onSale._id), qty: 5 }] }));
  assert.equal(response.status, 201);
  const result = await response.json();
  assert.equal(result.discountPct, 20);
  const lead = await Lead.findById(result.id).lean();
  assert.deepEqual({ pct: lead.discount.pct, offerPct: lead.discount.offerPct, eligible: lead.discount.eligible }, { pct: 20, offerPct: 20, eligible: true });
  const byName = Object.fromEntries(lead.items.map(item => [item.name, item]));
  assert.deepEqual([byName['Branded Hoodie'].basePrice, byName['Branded Hoodie'].unitPrice, byName['Branded Hoodie'].priceShown], [650, 520, false]);
  assert.deepEqual([byName['Design Service'].basePrice, byName['Design Service'].unitPrice], [999, 799.2]);
  assert.match(outbox[0].text, /₹799\.20 each \(20% off ₹999\)/); // two decimals, never ₹799.2
  // 20% off the sale price (400), not the regular price (500).
  assert.deepEqual([byName['Sale Diary'].basePrice, byName['Sale Diary'].unitPrice], [400, 320]);

  const [ack, notice] = outbox;
  assert.match(ack.text, /approved CoachingPromo institute, you get 20% off/);
  assert.match(ack.text, /₹320 each \(20% off ₹400\)/);
  assert.ok(!ack.text.includes('₹520'), 'hidden prices never reach the institute');
  assert.match(notice.subject, /20% institute discount/);
  assert.match(notice.text, /₹520 each \(20% off ₹650\) \[internal\]/);

  const mine = await (await call('GET', '/api/enquiries/mine', undefined, instituteToken)).json();
  assert.equal(mine.items[0].discountPct, 20);
  assert.equal(mine.items[0].discount, undefined);
  const mineByName = Object.fromEntries(mine.items[0].items.map(item => [item.name, item]));
  assert.equal(mineByName['Branded Hoodie'].unitPrice, undefined);
  assert.equal(mineByName['Sale Diary'].unitPrice, 320);
  assert.deepEqual(mine.discount, { pct: 20, offerPct: 20, eligible: true, instituteStatus: 'approved' });
});

test('pending institutes get no discount yet and are told when it starts', async () => {
  const response = await submit(valid({ email: 'arun@example.invalid' }), otherInstituteToken);
  assert.equal(response.status, 201);
  const lead = await Lead.findById((await response.json()).id).lean();
  assert.deepEqual({ pct: lead.discount.pct, offerPct: lead.discount.offerPct, eligible: lead.discount.eligible, status: lead.discount.instituteStatus }, { pct: 0, offerPct: 20, eligible: false, status: 'pending' });
  assert.equal(lead.items[0].unitPrice, lead.items[0].basePrice);
  assert.match(outbox[0].text, /Approved institutes get 20% off\. Our team will confirm your discount once your institute is approved\./);
  assert.match(outbox[1].text, /No institute discount applied: the institute was pending/);
  const account = await (await call('GET', '/api/enquiries/account', undefined, otherInstituteToken)).json();
  assert.deepEqual(account.discount, { pct: 0, offerPct: 20, eligible: false, instituteStatus: 'pending' });
});

test('admins can change the discount; past enquiries keep the % they were sent with', async () => {
  const first = await (await submit(valid())).json();
  assert.equal((await call('PUT', '/api/network/admin/settings', { instituteDiscountPct: 150 }, adminToken)).status, 400);
  assert.equal((await call('PUT', '/api/network/admin/settings', { instituteDiscountPct: 15 }, userToken)).status, 401);
  const saved = await call('PUT', '/api/network/admin/settings', { instituteDiscountPct: 15 }, adminToken);
  assert.equal(saved.status, 200);
  assert.equal((await saved.json()).instituteDiscountPct, 15);
  assert.equal((await (await call('GET', '/api/products/catalogue')).json()).instituteDiscountPct, 15);
  // The homepage registration announcement reads the same live figure.
  assert.equal((await (await call('GET', '/api/network/public/settings')).json()).instituteDiscountPct, 15);
  const second = await (await submit(valid({ items: [{ product: String(onSale._id), qty: 1 }] }))).json();
  assert.equal(second.discountPct, 15);
  assert.equal((await Lead.findById(second.id).lean()).items[0].unitPrice, 340);
  assert.equal((await Lead.findById(first.id).lean()).discount.pct, 20);
  await call('PUT', '/api/network/admin/settings', { instituteDiscountPct: 20 }, adminToken);
});

test('online payment and order creation endpoints are gone', async () => {
  assert.equal((await call('POST', '/api/payment/create-order', { amount: 1 }, userToken)).status, 404);
  assert.equal((await call('GET', '/api/payment/razorpay-key', undefined, userToken)).status, 404);
  assert.equal((await call('POST', '/api/orders', { orderItems: [{}] }, userToken)).status, 410);
});
