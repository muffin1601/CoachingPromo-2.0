// Institute Network integration tests against a throwaway in-memory MongoDB
// (mongodb-memory-server). Never touches the configured MONGO_URI, email or
// the real payment gateway (Razorpay is replaced by a local fake).
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'network-test-secret';
process.env.NETWORK_DEV_OTP = 'true';
process.env.NETWORK_DISABLE_RATE_LIMIT = 'true';
process.env.SUPER_ADMIN_EMAILS = 'super@example.invalid';
process.env.RAZORPAY_KEY_ID = 'rzp_test_local';
process.env.RAZORPAY_KEY_SECRET = 'local-key-secret';
process.env.RAZORPAY_WEBHOOK_SECRET = 'local-webhook-secret';
delete process.env.WALLET_LIVE_APPROVED;
// app.js loads the real .env, but dotenv never overrides variables set here.
// Keep every outbound email off: a placeholder key and no sender/recipient.
process.env.RESEND_API_KEY = 're_test_placeholder';
process.env.EMAIL_FROM = '';
process.env.EMAIL_TO = '';
process.env.CRM_API_URL = '';
// Safety net: tests may only talk to the local test server.
const realFetch = globalThis.fetch;
const outbound = [];
globalThis.fetch = (url, options) => {
  if (String(url?.url || url).startsWith('http://127.0.0.1')) return realFetch(url, options);
  outbound.push(String(url?.url || url));
  return Promise.reject(new Error('Outbound network blocked in tests'));
};

const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const app = require('../app');
const User = require('../models/user');
const Product = require('../models/product');
const Institute = require('../network/models/Institute');
const { NetworkNotification, InstituteDailyStat, AuditLog } = require('../network/models/engagement');
const { Wallet, WalletTransaction, PaymentOrder } = require('../network/models/money');
const { AdCampaign, Subscription } = require('../network/models/commerce');
const payments = require('../network/services/payments');
const { clearSettingsCache } = require('../network/services/settings');
const { runJobs } = require('../network/jobs');
const { toCsv } = require('../network/services/util');

let mongo, server, base, adminToken, superToken, userToken;
const fakeOrders = new Map();
payments.setClientFactory(() => ({
  orders: { create: async ({ amount }) => { const id = `order_${crypto.randomBytes(6).toString('hex')}`; fakeOrders.set(id, amount); return { id, amount }; } },
  payments: { fetch: async id => ({ id, order_id: fakeOrders.get(`pay2order:${id}`), status: 'captured', amount: fakeOrders.get(fakeOrders.get(`pay2order:${id}`)), currency: 'INR' }) },
}));

before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri());
  await Promise.all(mongoose.modelNames().map(name => mongoose.model(name).syncIndexes()));
  const admin = await User.create({ name: 'Admin', email: 'admin@example.invalid', password: 'x'.repeat(10), role: 'admin' });
  const superAdmin = await User.create({ name: 'Super', email: 'super@example.invalid', password: 'x'.repeat(10), role: 'admin' });
  const shopper = await User.create({ name: 'Shopper', email: 'shop@example.invalid', password: 'x'.repeat(10), role: 'user' });
  adminToken = jwt.sign({ id: admin._id }, process.env.JWT_SECRET);
  superToken = jwt.sign({ id: superAdmin._id }, process.env.JWT_SECRET);
  userToken = jwt.sign({ id: shopper._id }, process.env.JWT_SECRET);
  server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise(resolve => server.close(resolve));
  await mongoose.disconnect();
  await mongo.stop();
});
beforeEach(() => clearSettingsCache());

const call = async (method, path, { token, body, headers = {} } = {}) => {
  const response = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  const text = await response.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: response.status, body: json, text, headers: response.headers };
};

let seq = 0;
const registration = (overrides = {}) => {
  seq += 1;
  return {
    name: `Test Academy ${seq}`, ownerName: 'Owner', email: `inst${seq}@example.invalid`, phone: `98${String(10000000 + seq).slice(-8)}`,
    city: 'New Delhi', state: 'Delhi', address: '1 Test Road', password: 'longpassword', acceptTerms: true, ...overrides,
  };
};
async function registerApproved(overrides) {
  const reg = await call('POST', '/api/network/auth/register', { body: registration(overrides) });
  assert.equal(reg.status, 201, reg.text);
  const verify = await call('POST', '/api/network/auth/verify-email', { token: reg.body.token, body: { code: reg.body.devOtp } });
  assert.equal(verify.status, 200, verify.text);
  const approve = await call('POST', `/api/network/admin/institutes/${reg.body.institute._id}/status`, { token: adminToken, body: { action: 'approve' } });
  assert.equal(approve.status, 200, approve.text);
  return { token: reg.body.token, id: reg.body.institute._id, slug: reg.body.institute.slug };
}
const setSettings = body => call('PUT', '/api/network/admin/settings', { token: superToken, body });
const idem = () => crypto.randomBytes(12).toString('hex');

// ---------- Registration & verification ----------

test('registration validates input, creates a pending institute and verifies email by OTP', async () => {
  const bad = await call('POST', '/api/network/auth/register', { body: registration({ phone: '12345' }) });
  assert.equal(bad.status, 400);
  const noTerms = await call('POST', '/api/network/auth/register', { body: registration({ acceptTerms: false }) });
  assert.equal(noTerms.status, 400);

  const reg = await call('POST', '/api/network/auth/register', { body: registration({ name: 'Bright Future Classes', website: 'javascript:alert(1)' }) });
  assert.equal(reg.status, 201, reg.text);
  assert.equal(reg.body.institute.status, 'pending');
  assert.match(reg.body.institute.slug, /^bright-future-classes-new-delhi/);
  const stored = await Institute.findById(reg.body.institute._id).lean();
  assert.equal(stored.website, '', 'javascript: URLs are discarded');
  assert.equal(stored.whatsapp, stored.phone, 'WhatsApp defaults to the mobile number');
  assert.ok(stored.referralCode);

  const wrong = await call('POST', '/api/network/auth/verify-email', { token: reg.body.token, body: { code: '000000' === reg.body.devOtp ? '111111' : '000000' } });
  assert.equal(wrong.status, 400);
  const ok = await call('POST', '/api/network/auth/verify-email', { token: reg.body.token, body: { code: reg.body.devOtp } });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.verified, true);

  const me = await call('GET', '/api/network/me', { token: reg.body.token });
  assert.equal(me.status, 200);
  assert.equal(me.body.institute.passwordHash, undefined, 'secrets are never serialised');
  assert.equal(me.body.institute.otp, undefined);
});

test('duplicate email or phone is refused; same name in same city is flagged for admin review', async () => {
  const first = registration({ name: 'Twin Tutorials' });
  assert.equal((await call('POST', '/api/network/auth/register', { body: first })).status, 201);
  const sameEmail = await call('POST', '/api/network/auth/register', { body: registration({ email: first.email.toUpperCase() }) });
  assert.equal(sameEmail.status, 409);
  assert.equal(sameEmail.body.code, 'email_taken');
  const samePhone = await call('POST', '/api/network/auth/register', { body: registration({ phone: `+91 ${first.phone}` }) });
  assert.equal(samePhone.status, 409);
  assert.equal(samePhone.body.code, 'phone_taken');
  const sameName = await call('POST', '/api/network/auth/register', { body: registration({ name: 'twin tutorials' }) });
  assert.equal(sameName.status, 201);
  const flagged = await Institute.findById(sameName.body.institute._id).lean();
  assert.equal(flagged.possibleDuplicateOf.length, 1);
  assert.notEqual(flagged.slug, (await Institute.findOne({ email: first.email }).lean()).slug, 'slugs stay unique');
});

test('login, wrong password and password reset by OTP (which signs out old sessions)', async () => {
  const data = registration();
  const reg = await call('POST', '/api/network/auth/register', { body: data });
  assert.equal((await call('POST', '/api/network/auth/login', { body: { email: data.email, password: 'wrong-password' } })).status, 401);
  const login = await call('POST', '/api/network/auth/login', { body: { email: data.email, password: data.password } });
  assert.equal(login.status, 200);
  await Institute.updateOne({ _id: reg.body.institute._id }, { $unset: { 'otp.sentAt': 1 } });
  const forgot = await call('POST', '/api/network/auth/forgot', { body: { email: data.email } });
  assert.equal(forgot.status, 200);
  const unknown = await call('POST', '/api/network/auth/forgot', { body: { email: 'nobody@example.invalid' } });
  assert.deepEqual(Object.keys(unknown.body).filter(key => key !== 'devOtp'), ['sent'], 'same answer for unknown emails');
  const reset = await call('POST', '/api/network/auth/reset', { body: { email: data.email, code: forgot.body.devOtp, password: 'brand-new-password' } });
  assert.equal(reset.status, 200, reset.text);
  assert.equal((await call('GET', '/api/network/me', { token: login.body.token })).status, 401, 'old session revoked');
  assert.equal((await call('GET', '/api/network/me', { token: reset.body.token })).status, 200);
});

// ---------- Permissions & tenant isolation ----------

test('account types are separated: institute, shopper and admin tokens only open their own APIs', async () => {
  const inst = await registerApproved();
  assert.equal((await call('GET', '/api/network/admin/institutes', { token: inst.token })).status, 401);
  assert.equal((await call('GET', '/api/admin/stats', { token: inst.token })).status, 401, 'existing admin API refuses institute tokens');
  assert.equal((await call('GET', '/api/orders', { token: inst.token })).status, 401, 'existing shop API refuses institute tokens');
  assert.equal((await call('GET', '/api/network/admin/institutes', { token: userToken })).status, 401);
  assert.equal((await call('GET', '/api/network/me', { token: adminToken })).status, 401, 'admin token is not an institute session');
  assert.equal((await call('GET', '/api/network/me')).status, 401);
  assert.equal((await call('GET', '/api/network/admin/institutes', { token: adminToken })).status, 200);
});

test('an institute cannot read or change another institute\'s records', async () => {
  const a = await registerApproved();
  const b = await registerApproved();
  const reqB = await call('POST', '/api/network/me/requirements', { token: b.token, body: { title: 'Hoodies', quantity: 50, neededBy: '2027-01-15' } });
  assert.equal(reqB.status, 201, reqB.text);
  assert.equal((await call('PUT', `/api/network/me/requirements/${reqB.body._id}`, { token: a.token, body: { quantity: 1 } })).status, 404);
  assert.equal((await call('DELETE', `/api/network/me/requirements/${reqB.body._id}`, { token: a.token })).status, 404);
  const listA = await call('GET', '/api/network/me/requirements', { token: a.token });
  assert.equal(listA.body.items.length, 0);

  await call('POST', `/api/network/public/institutes/${b.slug}/enquiries`, { body: { name: 'Parent', phone: '9876543210' } });
  const enquiriesB = await call('GET', '/api/network/me/enquiries', { token: b.token });
  assert.equal(enquiriesB.body.total, 1);
  assert.equal((await call('PATCH', `/api/network/me/enquiries/${enquiriesB.body.items[0]._id}`, { token: a.token, body: { status: 'closed' } })).status, 404);
  assert.equal((await call('GET', '/api/network/me/enquiries', { token: a.token })).body.total, 0);
});

test('non-super admins cannot change money switches or adjust wallets', async () => {
  const inst = await registerApproved();
  const res = await call('PUT', '/api/network/admin/settings', { token: adminToken, body: { walletMode: 'test' } });
  assert.equal(res.status, 403);
  assert.equal(res.body.code, 'super_admin_required');
  const promo = await call('PUT', '/api/network/admin/settings', { token: adminToken, body: { promoDays: 90 } });
  assert.equal(promo.status, 200, 'ordinary admins may change the promo period');
  assert.equal((await call('POST', `/api/network/admin/wallets/${inst.id}/adjust`, { token: adminToken, body: { type: 'admin_credit', amount: 100, reason: 'x' }, headers: { 'Idempotency-Key': idem() } })).status, 403);
  await call('PUT', '/api/network/admin/settings', { token: adminToken, body: { promoDays: 120 } });
});

// ---------- Approval, public pages, traffic ----------

test('approval opens the public page and fixes the free promotional window from settings', async () => {
  await call('PUT', '/api/network/admin/settings', { token: adminToken, body: { promoDays: 100 } });
  const reg = await call('POST', '/api/network/auth/register', { body: registration({ name: 'Promo Window Academy' }) });
  const slug = reg.body.institute.slug;
  assert.equal((await call('GET', `/api/network/public/institutes/${slug}`)).status, 404, 'pending pages are hidden');
  await call('POST', `/api/network/admin/institutes/${reg.body.institute._id}/status`, { token: adminToken, body: { action: 'approve' } });
  const page = await call('GET', `/api/network/public/institutes/${slug}`);
  assert.equal(page.status, 200);
  assert.equal(page.body.institute.promoActive, true);
  const stored = await Institute.findById(reg.body.institute._id).lean();
  const days = Math.round((stored.promo.endAt - stored.promo.startAt) / 86400000);
  assert.equal(days, 100);
  const note = await NetworkNotification.findOne({ institute: reg.body.institute._id, type: 'institute.approved' });
  assert.ok(note, 'institute is notified on approval');

  const reject = await call('POST', `/api/network/admin/institutes/${reg.body.institute._id}/status`, { token: adminToken, body: { action: 'suspend' } });
  assert.equal(reject.status, 400, 'a reason is required');
  await call('PUT', '/api/network/admin/settings', { token: adminToken, body: { promoDays: 120 } });
});

test('suspended institutes keep read and export access but cannot edit', async () => {
  const inst = await registerApproved();
  await call('POST', `/api/network/admin/institutes/${inst.id}/status`, { token: adminToken, body: { action: 'suspend', reason: 'Policy review' } });
  assert.equal((await call('GET', '/api/network/me', { token: inst.token })).status, 200);
  assert.equal((await call('GET', '/api/network/me/export', { token: inst.token })).status, 200);
  const edit = await call('PUT', '/api/network/me/profile', { token: inst.token, body: { description: 'x' } });
  assert.equal(edit.status, 403);
  assert.equal(edit.body.code, 'account_read_only');
  assert.equal((await call('GET', `/api/network/public/institutes/${inst.slug}`)).status, 404);
});

test('enquiries, page views, shares and catalogue clicks are tracked by source', async () => {
  const inst = await registerApproved();
  assert.equal((await call('POST', `/api/network/public/institutes/${inst.slug}/enquiries`, { body: { name: 'A', phone: 'bad' } })).status, 400);
  assert.equal((await call('POST', `/api/network/public/institutes/${inst.slug}/enquiries`, { body: { name: 'Student', phone: '9876543210', source: 'qr' } })).status, 201);
  for (const source of ['whatsapp', 'whatsapp', 'qr', 'evil$key']) assert.equal((await call('POST', '/api/network/public/track', { body: { slug: inst.slug, event: 'view', source } })).status, 204);
  await call('POST', '/api/network/public/track', { body: { slug: inst.slug, event: 'site_click', source: 'direct' } });
  const stats = await call('GET', '/api/network/me/stats', { token: inst.token });
  assert.equal(stats.body.totals.views, 4);
  assert.equal(stats.body.totals.enquiries, 1);
  assert.equal(stats.body.totals.siteClicks, 1);
  const sources = Object.fromEntries(stats.body.sources.map(row => [row.source, row.views]));
  assert.equal(sources.whatsapp, 2);
  assert.equal(sources.other, 1, 'unknown sources are bucketed');
  assert.equal((await call('GET', '/api/network/me/stats?format=csv', { token: inst.token })).status, 403, 'stats export is premium');
  const qr = await fetch(`${base}/api/network/public/institutes/${inst.slug}/qr.svg`);
  assert.equal(qr.status, 200);
  assert.match(await qr.text(), /<svg/);
  const png = await fetch(`${base}/api/network/public/institutes/${inst.slug}/qr.png?download=1`);
  assert.equal(png.headers.get('content-type'), 'image/png');
});

test('homepage partners: pinned first in admin order, then rotation; directory lists approved only', async () => {
  const one = await registerApproved({ name: 'Pinned Second', city: 'Kota', state: 'Rajasthan' });
  const two = await registerApproved({ name: 'Pinned First', city: 'Kota', state: 'Rajasthan' });
  await call('PUT', '/api/network/admin/homepage/order', { token: adminToken, body: { items: [{ id: two.id, order: 0 }, { id: one.id, order: 1 }] } });
  const partners = await call('GET', '/api/network/public/homepage-partners');
  assert.equal(partners.status, 200);
  assert.equal(partners.body.partners[0].slug, two.slug);
  assert.equal(partners.body.partners[1].slug, one.slug);
  assert.equal(partners.body.partners[0].placement, 'pinned');
  const kota = await call('GET', '/api/network/public/institutes?city=kota');
  assert.equal(kota.body.total, 2);
  assert.equal(kota.body.items[0].phone, undefined, 'directory cards omit contact details');
  const directory = await call('GET', '/api/network/public/directory');
  assert.ok(directory.body.cities.some(city => city.citySlug === 'kota' && city.count === 2));
});

test('product selection only accepts real, active catalogue products and respects plan limits', async () => {
  const inst = await registerApproved();
  const product = await Product.create({ name: 'Polo', slug: `polo-${seq}`, price: 100 });
  const inactive = await Product.create({ name: 'Old', slug: `old-${seq}`, price: 100, isActive: false });
  const save = await call('PUT', '/api/network/me/products/selected', { token: inst.token, body: { items: [{ product: product._id, quantity: 200 }, { product: inactive._id }, { product: new mongoose.Types.ObjectId() }, { product: product._id }] } });
  assert.equal(save.status, 200, save.text);
  assert.equal(save.body.count, 1);
  const tooMany = Array.from({ length: 26 }, () => ({ product: product._id }));
  assert.equal((await call('PUT', '/api/network/me/products/selected', { token: inst.token, body: { items: tooMany } })).status, 403);
  const report = await call('GET', '/api/network/admin/reports/product-selection', { token: adminToken });
  assert.ok(report.body.some(row => row.name === 'Polo' && row.quantity >= 200));
});

// ---------- Wallet ----------

test('wallet is inactive by default: no recharge, no spending', async () => {
  const inst = await registerApproved();
  const settings = await call('GET', '/api/network/admin/settings', { token: adminToken });
  assert.equal(settings.body.walletMode, 'disabled');
  assert.equal(settings.body.monetizationEnabled, false);
  const recharge = await call('POST', '/api/network/me/wallet/recharge', { token: inst.token, body: { amount: 1000 } });
  assert.equal(recharge.status, 409);
  assert.equal(recharge.body.code, 'wallet_disabled');
});

test('live mode cannot be switched on without the server-side approval flag', async () => {
  const res = await setSettings({ walletMode: 'live', confirm: 'ENABLE LIVE PAYMENTS' });
  assert.equal(res.status, 409);
  assert.equal(res.body.code, 'live_not_approved');
  const monet = await setSettings({ monetizationEnabled: true });
  assert.equal(monet.status, 400, 'typed confirmation required');
});

test('ledger: idempotent credits, refused overdrafts, immutable rows, reconciled balances', async () => {
  const inst = await registerApproved();
  assert.equal((await setSettings({ walletMode: 'test' })).status, 200);
  const key = idem();
  const credit = () => call('POST', `/api/network/admin/wallets/${inst.id}/adjust`, { token: superToken, body: { type: 'admin_credit', amount: 500, reason: 'Launch credit' }, headers: { 'Idempotency-Key': key } });
  const [first, second] = await Promise.all([credit(), credit()]);
  assert.deepEqual([first.status, second.status].sort(), [200, 201]);
  const walletDoc = await Wallet.findOne({ institute: inst.id }).lean();
  assert.equal(walletDoc.balances.test, 50000, 'credited exactly once');
  assert.equal(walletDoc.balances.live, 0, 'test credit never reaches the live balance');

  const overdraft = await call('POST', `/api/network/admin/wallets/${inst.id}/adjust`, { token: superToken, body: { type: 'admin_debit', amount: 1000, reason: 'Too much' }, headers: { 'Idempotency-Key': idem() } });
  assert.equal(overdraft.status, 402);
  assert.equal((await Wallet.findOne({ institute: inst.id }).lean()).balances.test, 50000);
  const failedRow = await WalletTransaction.findOne({ institute: inst.id, status: 'failed' }).lean();
  assert.equal(failedRow.failureReason, 'insufficient_balance');

  const row = await WalletTransaction.findOne({ institute: inst.id, status: 'posted' });
  await assert.rejects(WalletTransaction.updateOne({ _id: row._id }, { $set: { amount: 1 } }), /immutable/);
  await assert.rejects(WalletTransaction.deleteOne({ _id: row._id }), /immutable/);
  row.amount = 1;
  await assert.rejects(row.save(), /immutable/);
  await assert.rejects(AuditLog.deleteMany({}), /immutable/);

  const reconcile = await call('GET', `/api/network/admin/wallets/reconcile?institute=${inst.id}`, { token: adminToken });
  assert.equal(reconcile.body.mismatches.length, 0);
  const receipt = await call('GET', `/api/network/me/wallet/transactions/${row._id}`, { token: inst.token });
  assert.equal(receipt.status, 200);
  assert.match(receipt.body.receipt.receiptNo, /^CPW-\d{8}-[0-9A-F]{8}$/);
  const other = await registerApproved();
  assert.equal((await call('GET', `/api/network/me/wallet/transactions/${row._id}`, { token: other.token })).status, 404, 'receipts are tenant-scoped');
  await setSettings({ walletMode: 'disabled' });
});

test('concurrent purchases can never overdraw the wallet', async () => {
  const inst = await registerApproved();
  await setSettings({ walletMode: 'test' });
  const service = await call('POST', '/api/network/admin/ad-services', { token: adminToken, body: { code: `race-${seq}`, name: 'Race Listing', placement: 'premium_placement', price: 100, durationDays: 7, status: 'active', requiresApproval: false } });
  assert.equal(service.status, 201, service.text);
  await call('POST', `/api/network/admin/wallets/${inst.id}/adjust`, { token: superToken, body: { type: 'admin_credit', amount: 300, reason: 'test' }, headers: { 'Idempotency-Key': idem() } });
  const buys = await Promise.all(Array.from({ length: 8 }, () => call('POST', '/api/network/me/ads/campaigns', { token: inst.token, body: { serviceId: service.body._id }, headers: { 'Idempotency-Key': idem() } })));
  assert.equal(buys.filter(res => res.status === 201).length, 3, buys.map(res => res.status).join(','));
  assert.ok(buys.filter(res => res.status !== 201).every(res => res.status === 402));
  const walletDoc = await Wallet.findOne({ institute: inst.id }).lean();
  assert.equal(walletDoc.balances.test, 0);
  assert.equal(await AdCampaign.countDocuments({ institute: inst.id }), 3);
  const reconcile = await call('GET', `/api/network/admin/wallets/reconcile?institute=${inst.id}`, { token: adminToken });
  assert.equal(reconcile.body.mismatches.length, 0);
  await setSettings({ walletMode: 'disabled' });
});

test('a repeated purchase with the same Idempotency-Key charges once', async () => {
  const inst = await registerApproved();
  await setSettings({ walletMode: 'test' });
  const service = await call('POST', '/api/network/admin/ad-services', { token: adminToken, body: { code: `dup-${seq}`, name: 'Dup', placement: 'premium_placement', price: 100, durationDays: 7, status: 'active' } });
  await call('POST', `/api/network/admin/wallets/${inst.id}/adjust`, { token: superToken, body: { type: 'admin_credit', amount: 1000, reason: 'test' }, headers: { 'Idempotency-Key': idem() } });
  const key = idem();
  const first = await call('POST', '/api/network/me/ads/campaigns', { token: inst.token, body: { serviceId: service.body._id }, headers: { 'Idempotency-Key': key } });
  const again = await call('POST', '/api/network/me/ads/campaigns', { token: inst.token, body: { serviceId: service.body._id }, headers: { 'Idempotency-Key': key } });
  assert.equal(first.status, 201);
  assert.equal(again.status, 200);
  assert.equal(again.body._id, first.body._id);
  assert.equal((await Wallet.findOne({ institute: inst.id }).lean()).balances.test, 90000);
  assert.equal((await call('POST', '/api/network/me/ads/campaigns', { token: inst.token, body: { serviceId: service.body._id } })).status, 400, 'header is required');
  await setSettings({ walletMode: 'disabled' });
});

// ---------- Payments ----------

const signWebhook = body => crypto.createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(body).digest('hex');
const capturedEvent = (orderId, paymentId, amount, currency = 'INR') => JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: paymentId, order_id: orderId, amount, currency, status: 'captured' } } } });

test('recharge is credited only by a verified webhook, exactly once', async () => {
  const inst = await registerApproved();
  await setSettings({ walletMode: 'test' });
  const order = await call('POST', '/api/network/me/wallet/recharge', { token: inst.token, body: { amount: 1000 } });
  assert.equal(order.status, 201, order.text);
  assert.equal(order.body.amount, 100000);
  assert.equal(order.body.keyId, 'rzp_test_local');
  assert.equal((await Wallet.findOne({ institute: inst.id }).lean())?.balances?.test || 0, 0, 'creating an order credits nothing');

  const forged = capturedEvent(order.body.orderId, 'pay_forged', 100000);
  assert.equal((await call('POST', '/api/network/payments/razorpay/webhook', { body: forged, headers: { 'X-Razorpay-Signature': 'bad', 'X-Razorpay-Event-Id': 'evt_bad' } })).status, 400);

  const body = capturedEvent(order.body.orderId, 'pay_ok_1', 100000);
  const hit = () => call('POST', '/api/network/payments/razorpay/webhook', { body, headers: { 'X-Razorpay-Signature': signWebhook(body), 'X-Razorpay-Event-Id': 'evt_1' } });
  const results = await Promise.all([hit(), hit(), hit()]);
  assert.ok(results.every(res => res.status === 200), results.map(res => res.text).join(' | '));
  // Razorpay may also deliver the same payment under a different event id.
  const orderPaid = JSON.stringify({ event: 'order.paid', payload: JSON.parse(body).payload });
  await call('POST', '/api/network/payments/razorpay/webhook', { body: orderPaid, headers: { 'X-Razorpay-Signature': signWebhook(orderPaid), 'X-Razorpay-Event-Id': 'evt_2' } });
  assert.equal((await Wallet.findOne({ institute: inst.id }).lean()).balances.test, 100000);
  assert.equal(await WalletTransaction.countDocuments({ institute: inst.id, type: 'recharge', status: 'posted' }), 1);
  assert.equal((await PaymentOrder.findOne({ gatewayOrderId: order.body.orderId }).lean()).status, 'paid');
  await setSettings({ walletMode: 'disabled' });
});

test('webhook refuses amount mismatches and ignores storefront orders', async () => {
  const inst = await registerApproved();
  await setSettings({ walletMode: 'test' });
  const order = await call('POST', '/api/network/me/wallet/recharge', { token: inst.token, body: { amount: 1000 } });
  const tampered = capturedEvent(order.body.orderId, 'pay_low', 100);
  const res = await call('POST', '/api/network/payments/razorpay/webhook', { body: tampered, headers: { 'X-Razorpay-Signature': signWebhook(tampered), 'X-Razorpay-Event-Id': 'evt_low' } });
  assert.equal(res.body.outcome, 'amount_mismatch');
  assert.equal((await Wallet.findOne({ institute: inst.id }).lean())?.balances?.test || 0, 0);
  const shop = capturedEvent('order_storefront', 'pay_shop', 5000);
  const ignored = await call('POST', '/api/network/payments/razorpay/webhook', { body: shop, headers: { 'X-Razorpay-Signature': signWebhook(shop), 'X-Razorpay-Event-Id': 'evt_shop' } });
  assert.equal(ignored.body.outcome, 'ignored_unknown_order');
  await setSettings({ walletMode: 'disabled' });
});

test('checkout confirmation needs a valid signature and a captured payment fetched from the gateway', async () => {
  const inst = await registerApproved();
  await setSettings({ walletMode: 'test' });
  const order = await call('POST', '/api/network/me/wallet/recharge', { token: inst.token, body: { amount: 700 } });
  fakeOrders.set('pay2order:pay_checkout', order.body.orderId);
  const badSig = await call('POST', '/api/network/me/wallet/recharge/confirm', { token: inst.token, body: { orderId: order.body.orderId, paymentId: 'pay_checkout', signature: 'nope' } });
  assert.equal(badSig.status, 400);
  const signature = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET).update(`${order.body.orderId}|pay_checkout`).digest('hex');
  const ok = await call('POST', '/api/network/me/wallet/recharge/confirm', { token: inst.token, body: { orderId: order.body.orderId, paymentId: 'pay_checkout', signature } });
  assert.equal(ok.body.status, 'paid', ok.text);
  assert.equal((await Wallet.findOne({ institute: inst.id }).lean()).balances.test, 70000);
  await setSettings({ walletMode: 'disabled' });
});

test('test-mode keys cannot be used once the wallet is in live mode', async () => {
  process.env.WALLET_LIVE_APPROVED = 'true';
  try {
    const inst = await registerApproved();
    assert.equal((await setSettings({ walletMode: 'live', confirm: 'ENABLE LIVE PAYMENTS' })).status, 200);
    const order = await call('POST', '/api/network/me/wallet/recharge', { token: inst.token, body: { amount: 1000 } });
    assert.equal(order.status, 409);
    assert.equal(order.body.code, 'gateway_mode_mismatch');
    const service = await call('POST', '/api/network/admin/ad-services', { token: adminToken, body: { code: `live-${seq}`, name: 'Live', placement: 'premium_placement', price: 1, status: 'active' } });
    const buy = await call('POST', '/api/network/me/ads/campaigns', { token: inst.token, body: { serviceId: service.body._id }, headers: { 'Idempotency-Key': idem() } });
    assert.equal(buy.body.code, 'monetization_off', 'live spending also needs the monetisation switch');
  } finally {
    delete process.env.WALLET_LIVE_APPROVED;
    await setSettings({ walletMode: 'disabled' });
  }
});

// ---------- Advertising & memberships ----------

test('campaign review: rejection refunds in full; approved campaigns are served and counted', async () => {
  const inst = await registerApproved();
  await setSettings({ walletMode: 'test' });
  const service = await call('POST', '/api/network/admin/ad-services', { token: adminToken, body: { code: `cat-${seq}`, name: 'Category ad', placement: 'category_page', billingModel: 'per_day', price: 10, minDays: 1, maxDays: 30, status: 'active' } });
  await call('POST', `/api/network/admin/wallets/${inst.id}/adjust`, { token: superToken, body: { type: 'admin_credit', amount: 1000, reason: 'test' }, headers: { 'Idempotency-Key': idem() } });
  const missing = await call('POST', '/api/network/me/ads/campaigns', { token: inst.token, body: { serviceId: service.body._id, days: 5 }, headers: { 'Idempotency-Key': idem() } });
  assert.equal(missing.status, 400, 'category placement needs a target');
  const quote = await call('POST', '/api/network/me/ads/quote', { token: inst.token, body: { serviceId: service.body._id, days: 5, amount: 1 } });
  assert.equal(quote.body.amount, 5000, 'server computes price (₹10 × 5 days); client amount ignored');
  const buy = async () => call('POST', '/api/network/me/ads/campaigns', { token: inst.token, body: { serviceId: service.body._id, days: 5, targetCategory: 'bags', amount: 1 }, headers: { 'Idempotency-Key': idem() } });
  const toReject = await buy();
  assert.equal(toReject.body.amount, 5000);
  assert.equal(toReject.body.status, 'pending_approval');
  const rejected = await call('POST', `/api/network/admin/campaigns/${toReject.body._id}/reject`, { token: adminToken, body: { note: 'Image unclear' } });
  assert.equal(rejected.body.status, 'rejected');
  assert.equal((await Wallet.findOne({ institute: inst.id }).lean()).balances.test, 100000, 'refunded');

  const toApprove = await buy();
  assert.equal((await call('GET', '/api/network/public/ads?placement=category_page&category=bags')).body.length, 0, 'not served before approval');
  await call('POST', `/api/network/admin/campaigns/${toApprove.body._id}/approve`, { token: adminToken });
  const served = await call('GET', '/api/network/public/ads?placement=category_page&category=bags');
  assert.equal(served.body.length, 1);
  await call('POST', '/api/network/public/track', { body: { event: 'ad_impression', campaigns: [served.body[0].campaign] } });
  await call('POST', '/api/network/public/track', { body: { event: 'ad_click', campaign: served.body[0].campaign, slug: inst.slug } });
  const mine = await call('GET', '/api/network/me/ads/campaigns', { token: inst.token });
  const live = mine.body.find(item => item._id === toApprove.body._id);
  assert.equal(live.impressions, 1);
  assert.equal(live.clicks, 1);
  assert.equal(live.ctr, 100);
  await setSettings({ walletMode: 'disabled' });
});

test('memberships: one trial per plan, wallet purchase with founding discount, expiry falls back to free', async () => {
  const inst = await registerApproved();
  await setSettings({ walletMode: 'test' });
  const plan = await call('POST', '/api/network/admin/plans', { token: adminToken, body: { code: `growth-${seq}`, name: 'Growth', monthlyPrice: 999, durationDays: 30, features: ['analytics.advanced', 'page.priority_listing', 'not.a.feature'], trialDays: 14, foundingDiscountPct: 50, limits: { selectedProducts: 100, requirements: 50, offers: 10 }, status: 'active' } });
  assert.equal(plan.status, 201, plan.text);
  assert.deepEqual(plan.body.features, ['analytics.advanced', 'page.priority_listing']);
  const trial = await call('POST', '/api/network/me/membership/trial', { token: inst.token, body: { plan: plan.body.code } });
  assert.equal(trial.status, 201, trial.text);
  assert.equal((await call('GET', '/api/network/me/stats?format=csv', { token: inst.token })).status, 200, 'premium feature unlocked');
  assert.equal((await Institute.findById(inst.id).lean()).listingPriority, 1);
  assert.equal((await call('POST', '/api/network/me/membership/trial', { token: inst.token, body: { plan: plan.body.code } })).status, 409);

  await call('POST', `/api/network/admin/wallets/${inst.id}/adjust`, { token: superToken, body: { type: 'admin_credit', amount: 1000, reason: 'test' }, headers: { 'Idempotency-Key': idem() } });
  const purchase = await call('POST', '/api/network/me/membership/purchase', { token: inst.token, body: { plan: plan.body.code }, headers: { 'Idempotency-Key': idem() } });
  assert.equal(purchase.status, 201, purchase.text);
  assert.equal(purchase.body.amount, 49950, 'founding partner pays 50% of ₹999');
  assert.equal((await Institute.findById(inst.id).lean()).paidStatus, 'trial', 'test-mode money is never counted as paid');

  await Subscription.updateMany({ institute: inst.id, status: 'active' }, { $set: { endAt: new Date(Date.now() - 1000) } });
  await runJobs();
  const after = await Institute.findById(inst.id).lean();
  assert.equal(after.plan.code, 'free');
  assert.equal(after.listingPriority, 0);
  assert.equal((await call('GET', '/api/network/me/stats?format=csv', { token: inst.token })).status, 403);
  assert.equal((await call('GET', `/api/network/public/institutes/${inst.slug}`)).status, 200, 'public page survives plan expiry');
  await setSettings({ walletMode: 'disabled' });
});

// ---------- Free-to-paid transition ----------

test('promo reminders are sent once per threshold, never charge, and keep the page online', async () => {
  const inst = await registerApproved();
  await Institute.updateOne({ _id: inst.id }, { $set: { 'promo.endAt': new Date(Date.now() + 5 * 86400000), 'promo.notified': [] } });
  await runJobs();
  await runJobs();
  const reminders = await NetworkNotification.find({ institute: inst.id, type: 'promo.ending' }).lean();
  assert.equal(reminders.length, 1);
  assert.match(reminders[0].body, /Nothing is charged automatically/);
  await Institute.updateOne({ _id: inst.id }, { $set: { 'promo.endAt': new Date(Date.now() - 3600000) } });
  await runJobs();
  assert.equal(await NetworkNotification.countDocuments({ institute: inst.id, type: 'promo.ended' }), 1);
  assert.equal(await WalletTransaction.countDocuments({ institute: inst.id }), 0, 'no automatic charges');
  assert.equal((await call('GET', `/api/network/public/institutes/${inst.slug}`)).status, 200);
});

test('admin analytics overview and CSV exports work', async () => {
  const overview = await call('GET', '/api/network/admin/analytics/overview', { token: adminToken });
  assert.equal(overview.status, 200, overview.text);
  assert.ok(overview.body.institutes.total > 0);
  assert.ok('recharges' in overview.body.revenue);
  for (const path of ['/api/network/admin/institutes?format=csv', '/api/network/admin/transactions?format=csv', '/api/network/admin/reports/traffic?format=csv', '/api/network/admin/reports/revenue?format=csv&mode=test', '/api/network/admin/reports/demand?format=csv']) {
    const res = await call('GET', path, { token: adminToken });
    assert.equal(res.status, 200, `${path}: ${res.text}`);
    assert.match(res.headers.get('content-type'), /text\/csv/);
  }
});

test('CSV export neutralises spreadsheet formula injection', () => {
  const csv = toCsv([{ name: '=HYPERLINK("http://evil")', note: 'a,b' }], [['name', 'Name'], ['note', 'Note']]);
  assert.match(csv, /'=HYPERLINK/);
  assert.match(csv, /"a,b"/);
});

test('ledger recovery finishes a posting interrupted after the balance moved', async () => {
  const inst = await registerApproved();
  const walletDoc = await require('../network/services/wallet').getWallet(inst.id);
  const txn = await WalletTransaction.create({ wallet: walletDoc._id, institute: inst.id, type: 'admin_credit', direction: 'credit', amount: 1234, mode: 'test', idempotencyKey: `crash:${idem()}` });
  await WalletTransaction.collection.updateOne({ _id: txn._id }, { $set: { createdAt: new Date(Date.now() - 120000) } });
  await Wallet.updateOne({ _id: walletDoc._id }, { $inc: { 'balances.test': 1234 }, $push: { appliedTxns: txn._id } });
  const orphan = await WalletTransaction.create({ wallet: walletDoc._id, institute: inst.id, type: 'admin_credit', direction: 'credit', amount: 99, mode: 'test', idempotencyKey: `crash:${idem()}` });
  await WalletTransaction.collection.updateOne({ _id: orphan._id }, { $set: { createdAt: new Date(Date.now() - 120000) } });
  await runJobs();
  assert.equal((await WalletTransaction.findById(txn._id).lean()).status, 'posted');
  assert.equal((await WalletTransaction.findById(orphan._id).lean()).status, 'failed');
  const reconcile = await call('GET', `/api/network/admin/wallets/reconcile?institute=${inst.id}`, { token: adminToken });
  assert.equal(reconcile.body.mismatches.length, 0);
});

// ---------- Storefront fixes ----------

test('cart quote requests are stored as leads with products and quantities, never prices', async () => {
  const Lead = require('../models/Lead');
  const product = await Product.create({ name: 'Quote Hoodie', slug: `quote-hoodie-${seq}`, price: 899 });
  const res = await call('POST', '/api/leads', { body: {
    name: 'Anita', email: 'anita@example.invalid', mobile: '9876500000', productInterest: 'Cart quote: 1 product, 120 units',
    companyname: 'Anita Classes', location: 'Indore', message: 'Logo on chest', source: 'cart',
    items: [{ product: product._id, name: 'Quote Hoodie', qty: 120, color: 'Navy', size: 'L', price: 1 }, { name: '', qty: 5 }],
  } });
  assert.equal(res.status, 201, res.text);
  const lead = await Lead.findById(res.body.lead._id).lean();
  assert.equal(lead.items.length, 1, 'nameless items are dropped');
  assert.equal(lead.items[0].qty, 120);
  assert.equal(lead.items[0].price, undefined, 'prices from the browser are not stored');
  assert.equal(lead.source, 'cart');
  assert.equal(lead.companyname, 'Anita Classes');
  assert.equal((await call('POST', '/api/leads', { body: { name: 'x' } })).status, 400);
});

test('saving a user without changing the password keeps the same hash (no lockout after reset request)', async () => {
  const user = await User.create({ name: 'Hash Check', email: `hash${seq}@example.invalid`, password: 'original-password', role: 'user' });
  const before = (await User.findById(user._id).lean()).password;
  const loaded = await User.findById(user._id);
  loaded.resetPasswordToken = 'token';
  await loaded.save();
  const after = await User.findById(user._id);
  assert.equal(after.password, before);
  assert.equal(await after.matchPassword('original-password'), true);
});

test('no test made a request outside the local machine', () => {
  assert.deepEqual(outbound.filter(url => !/^https:\/\/api\.resend\.com/.test(url)), []);
});

test('leads need a name plus a phone or an email; bad contact details are refused', async () => {
  const Lead = require('../models/Lead');
  const phoneOnly = await call('POST', '/api/leads', { body: { name: 'Design customer', mobile: '9876512345', source: 'Design customiser', notify: false } });
  assert.equal(phoneOnly.status, 201, phoneOnly.text);
  assert.deepEqual(Object.keys(phoneOnly.body.lead), ['_id'], 'only the id is echoed back');
  assert.equal((await Lead.findById(phoneOnly.body.lead._id).lean()).source, 'Design customiser');
  assert.equal((await call('POST', '/api/leads', { body: { name: 'Email only', email: 'e@example.invalid' } })).status, 201);
  assert.equal((await call('POST', '/api/leads', { body: { name: 'Nobody' } })).status, 400);
  assert.equal((await call('POST', '/api/leads', { body: { name: 'Bad', email: 'not-an-email' } })).status, 400);
  assert.equal((await call('POST', '/api/leads', { body: { name: 'Bad', mobile: '123' } })).status, 400);
});

test('admins can move an enquiry through New, Contacted and Closed; anything else is refused', async () => {
  const created = await call('POST', '/api/leads', { body: { name: 'Status lead', mobile: '9876500001', notify: false } });
  assert.equal(created.status, 201, created.text);
  const leadId = created.body.lead._id;
  assert.equal((await call('PATCH', `/api/leads/${leadId}/status`, { body: { status: 'Contacted' } })).status, 401, 'anonymous update refused');
  assert.equal((await call('PATCH', `/api/leads/${leadId}/status`, { token: userToken, body: { status: 'Contacted' } })).status, 401, 'shopper update refused');
  const contacted = await call('PATCH', `/api/leads/${leadId}/status`, { token: adminToken, body: { status: 'Contacted' } });
  assert.equal(contacted.status, 200, contacted.text);
  assert.equal(contacted.body.status, 'Contacted');
  assert.equal((await call('PATCH', `/api/leads/${leadId}/status`, { token: adminToken, body: { status: 'Deleted' } })).status, 400);
  assert.equal((await call('PATCH', '/api/leads/not-an-id/status', { token: adminToken, body: { status: 'Closed' } })).status, 400);
  assert.equal((await call('PATCH', '/api/leads/64b000000000000000000009/status', { token: adminToken, body: { status: 'Closed' } })).status, 404);
  const Lead = require('../models/Lead');
  assert.equal((await Lead.findById(leadId).lean()).status, 'Contacted');
});

test('signed-in customers can update their name and email and change their password', async () => {
  const user = await User.create({ name: 'Profile Tester', email: 'profile@example.invalid', password: 'Original#2026', role: 'user' });
  const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET);
  assert.equal((await call('PUT', '/api/users/profile', { body: { name: 'X', email: 'x@example.invalid' } })).status, 401, 'needs sign-in');
  assert.equal((await call('PUT', '/api/users/profile', { token, body: { name: '', email: 'profile@example.invalid' } })).status, 400);
  assert.equal((await call('PUT', '/api/users/profile', { token, body: { name: 'Ok', email: 'not-an-email' } })).status, 400);
  assert.equal((await call('PUT', '/api/users/profile', { token, body: { name: 'Ok', email: 'ADMIN@example.invalid' } })).status, 409, 'email owned by another account (any case)');
  const updated = await call('PUT', '/api/users/profile', { token, body: { name: '  Renamed Tester ', email: 'renamed@example.invalid' } });
  assert.equal(updated.status, 200, updated.text);
  assert.equal(updated.body.name, 'Renamed Tester');
  assert.equal(updated.body.email, 'renamed@example.invalid');
  assert.ok(updated.body.token, 'a fresh session token is returned');
  assert.equal(updated.body.password, undefined, 'password hash never returned');

  assert.equal((await call('PUT', '/api/users/password', { token, body: { currentPassword: 'wrong', newPassword: 'Changed#2026' } })).status, 401);
  assert.equal((await call('PUT', '/api/users/password', { token, body: { currentPassword: 'Original#2026', newPassword: 'short' } })).status, 400);
  const changed = await call('PUT', '/api/users/password', { token, body: { currentPassword: 'Original#2026', newPassword: 'Changed#2026' } });
  assert.equal(changed.status, 200, changed.text);
  assert.equal((await call('POST', '/api/users/login', { body: { email: 'renamed@example.invalid', password: 'Original#2026' } })).status, 401, 'old password no longer works');
  assert.equal((await call('POST', '/api/users/login', { body: { email: 'renamed@example.invalid', password: 'Changed#2026' } })).status, 200, 'new password works');
});

test('send-email accepts the design PDF as multipart and rejects other files', async () => {
  const pdf = new FormData();
  pdf.append('pdf', new Blob(['%PDF-1.3\n3 0 obj\n<</Type /Page>>\nendobj\n4 0 obj\n<</Subtype /Image /Filter /DCTDecode>>\nstream\n\xFF\xD8\xFF', 'x'.repeat(50), '\nendstream\nendobj\n%%EOF'].map(part => Buffer.from(part, 'latin1')), { type: 'application/pdf' }), 'customized-design.pdf');
  pdf.append('companyname', 'Test Co'); pdf.append('phone', '9876512345'); pdf.append('sizes', JSON.stringify({ M: 10, L: 0 }));
  const ok = await fetch(`${base}/api/send-email`, { method: 'POST', body: pdf });
  // Stored for delivery. The email provider is blocked in tests, so it must be waiting, not reported as sent.
  assert.equal(ok.status, 202);
  assert.equal((await ok.json()).status, 'queued');
  const exe = new FormData();
  exe.append('pdf', new Blob(['MZ'], { type: 'application/x-msdownload' }), 'evil.exe');
  exe.append('phone', '9876512345');
  const res = await fetch(`${base}/api/send-email`, { method: 'POST', body: exe });
  assert.equal(res.status, 400, 'non-PDF files are refused');
});
