const crypto = require('node:crypto');
const { PaymentOrder, WebhookEvent } = require('../models/money');
const { getSettings, effectiveWalletMode } = require('./settings');
const wallet = require('./wallet');
const { fail } = require('./util');
const { audit } = require('./audit');
const { notify } = require('./notify');

// Wallet recharges via Razorpay. The browser only starts checkout; credit is
// posted solely after the gateway is verified server-side, either by a signed
// webhook or by fetching the payment from Razorpay's API. The Razorpay key
// prefix must match the wallet mode, so test keys can never mint live credit.

const keyMode = keyId => (/^rzp_live_/.test(keyId || '') ? 'live' : /^rzp_test_/.test(keyId || '') ? 'test' : null);

let clientFactory = () => {
  const Razorpay = require('razorpay');
  return new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
};
const setClientFactory = factory => { clientFactory = factory; }; // tests only

async function gatewayFor() {
  const settings = await getSettings({ fresh: true });
  const mode = effectiveWalletMode(settings);
  if (mode === 'disabled') fail(409, 'Wallet recharges are not open yet.', 'wallet_disabled');
  const keyId = process.env.RAZORPAY_KEY_ID;
  if (!keyId || !process.env.RAZORPAY_KEY_SECRET) fail(503, 'Payment gateway is not configured.', 'gateway_missing');
  if (keyMode(keyId) !== mode) fail(409, `Payment keys do not match the wallet's ${mode} mode.`, 'gateway_mode_mismatch');
  return { settings, mode, keyId };
}

async function createRechargeOrder(institute, amountPaise) {
  const { settings, mode, keyId } = await gatewayFor();
  if (!Number.isInteger(amountPaise)) fail(400, 'Enter a whole rupee amount');
  if (amountPaise < settings.minRecharge || amountPaise > settings.maxRecharge) fail(400, `Recharge must be between ₹${settings.minRecharge / 100} and ₹${settings.maxRecharge / 100}`);
  const order = await clientFactory().orders.create({
    amount: amountPaise, currency: 'INR', receipt: `cpw_${String(institute._id).slice(-10)}_${Date.now().toString(36)}`,
    notes: { purpose: 'cp_wallet_recharge', institute: String(institute._id) },
  });
  if (!order?.id || order.amount !== amountPaise) fail(502, 'Could not start the payment. Please try again.');
  const record = await PaymentOrder.create({ institute: institute._id, gatewayOrderId: order.id, amount: amountPaise, mode });
  await audit({ kind: 'institute', id: String(institute._id), label: institute.email }, 'payment.order_created', { entity: { kind: 'PaymentOrder', id: String(record._id) }, institute: institute._id, details: { amount: amountPaise, mode, gatewayOrderId: order.id } });
  return { orderId: order.id, amount: amountPaise, currency: 'INR', keyId, mode, paymentOrderId: record._id };
}

// Credits a verified, captured payment exactly once.
async function settleCapturedPayment({ orderId, paymentId, amount, currency, source }) {
  const order = await PaymentOrder.findOne({ gatewayOrderId: orderId });
  if (!order) return { outcome: 'ignored_unknown_order' }; // e.g. a storefront checkout payment
  if (order.status === 'paid') return { outcome: 'already_paid', order };
  if (amount !== order.amount || currency !== 'INR') {
    await PaymentOrder.updateOne({ _id: order._id, status: 'created' }, { $set: { status: 'failed', failureReason: `amount_mismatch:${amount}${currency}` } });
    await audit({ kind: 'gateway', id: paymentId, label: source }, 'payment.amount_mismatch', { institute: order.institute, details: { orderId, expected: order.amount, received: amount, currency } });
    return { outcome: 'amount_mismatch' };
  }
  const { txn } = await wallet.post({
    institute: order.institute, type: 'recharge', amount: order.amount, mode: order.mode,
    idempotencyKey: `recharge:razorpay:${paymentId}`, description: 'Wallet recharge',
    reference: { kind: 'PaymentOrder', id: String(order._id) }, actor: { kind: 'gateway', id: paymentId, label: source },
  });
  await PaymentOrder.updateOne({ _id: order._id, status: { $ne: 'paid' } }, { $set: { status: 'paid', gatewayPaymentId: paymentId, ledgerTxn: txn._id, paidAt: new Date() } });
  await notify({ institute: order.institute, type: 'wallet.recharged', title: 'Wallet recharged', body: `₹${(order.amount / 100).toFixed(2)} was added to your ${order.mode === 'test' ? 'test ' : ''}wallet. Receipt ${txn.receiptNo || ''}.`, link: '/institute-dashboard?tab=wallet', dedupeKey: `recharged:${paymentId}` });
  return { outcome: 'credited', txn };
}

const timingSafeHexEqual = (a, b) => {
  const left = Buffer.from(String(a || ''), 'utf8');
  const right = Buffer.from(String(b || ''), 'utf8');
  return left.length === right.length && crypto.timingSafeEqual(left, right);
};

// POST /api/network/payments/razorpay/webhook — raw body, signed with the webhook secret.
async function handleWebhook({ rawBody, signature, eventId }) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) fail(503, 'Webhook secret not configured');
  if (!rawBody || !signature) fail(400, 'Missing signature');
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  if (!timingSafeHexEqual(expected, signature)) fail(400, 'Invalid signature');
  let payload;
  try { payload = JSON.parse(rawBody.toString('utf8')); } catch { fail(400, 'Invalid JSON'); }
  const payloadHash = crypto.createHash('sha256').update(rawBody).digest('hex');
  const id = eventId || `hash:${payloadHash}`;
  try {
    await WebhookEvent.create({ provider: 'razorpay', eventId: id, event: payload.event, payloadHash });
  } catch (error) {
    if (error?.code === 11000) return { outcome: 'duplicate' };
    throw error;
  }
  let result = { outcome: 'ignored_event' };
  try {
    if (['payment.captured', 'order.paid'].includes(payload.event)) {
      const payment = payload.payload?.payment?.entity;
      if (payment?.status === 'captured' && payment.order_id) {
        result = await settleCapturedPayment({ orderId: payment.order_id, paymentId: payment.id, amount: payment.amount, currency: payment.currency, source: 'webhook' });
      }
    } else if (payload.event === 'payment.failed') {
      const payment = payload.payload?.payment?.entity;
      if (payment?.order_id) await PaymentOrder.updateOne({ gatewayOrderId: payment.order_id, status: 'created' }, { $set: { failureReason: payment.error_description || 'failed' } });
      result = { outcome: 'recorded_failure' };
    }
    await WebhookEvent.updateOne({ provider: 'razorpay', eventId: id }, { $set: { outcome: result.outcome } });
    return result;
  } catch (error) {
    // Let Razorpay retry: forget the event so the retry is processed again.
    // The ledger idempotency key still prevents any double credit.
    await WebhookEvent.deleteOne({ provider: 'razorpay', eventId: id });
    throw error;
  }
}

// Called after checkout returns. The browser's claim is checked twice: the
// checkout signature, then the payment itself is fetched from Razorpay.
async function confirmFromCheckout(institute, { orderId, paymentId, signature }) {
  const order = await PaymentOrder.findOne({ gatewayOrderId: String(orderId || ''), institute: institute._id });
  if (!order) fail(404, 'Payment not found');
  if (order.status === 'paid') return { status: 'paid' };
  const expected = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET || '').update(`${order.gatewayOrderId}|${paymentId}`).digest('hex');
  if (!timingSafeHexEqual(expected, signature)) fail(400, 'Payment could not be verified');
  const payment = await clientFactory().payments.fetch(String(paymentId));
  if (payment?.order_id !== order.gatewayOrderId) fail(400, 'Payment does not belong to this order');
  if (payment.status !== 'captured') return { status: 'processing' };
  const result = await settleCapturedPayment({ orderId: order.gatewayOrderId, paymentId: payment.id, amount: payment.amount, currency: payment.currency, source: 'checkout_fetch' });
  return { status: result.outcome === 'credited' || result.outcome === 'already_paid' ? 'paid' : result.outcome };
}

module.exports = { createRechargeOrder, handleWebhook, confirmFromCheckout, settleCapturedPayment, keyMode, setClientFactory };
