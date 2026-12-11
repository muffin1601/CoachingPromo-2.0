const mongoose = require('mongoose');
const { Wallet, WalletTransaction, FINALIZE } = require('../models/money');
const { fail, istDay } = require('./util');
const { notify } = require('./notify');
const { audit } = require('./audit');

// The wallet balance is only ever changed here, and only together with a
// ledger row. Flow for every posting:
//   1. insert ledger row `pending` (unique idempotencyKey → duplicates stop here)
//   2. one atomic conditional $inc on the wallet (debits require enough balance),
//      which also records the ledger id in `appliedTxns`
//   3. finalise the row `posted` (or `failed` if step 2 matched nothing)
// If the process dies between 2 and 3, recoverPending() uses `appliedTxns` to
// finish the row correctly. No step trusts an amount supplied by a browser.

const CREDIT_TYPES = new Set(['recharge', 'admin_credit', 'refund']);
const DEBIT_TYPES = new Set(['ad_purchase', 'membership_purchase', 'service_charge', 'admin_debit']);
const APPLIED_KEEP = 500;

async function getWallet(instituteId) {
  return Wallet.findOneAndUpdate(
    { institute: instituteId }, { $setOnInsert: { institute: instituteId } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
}

const receiptNo = txn => `CPW-${istDay(txn.createdAt || new Date()).replace(/-/g, '')}-${String(txn._id).slice(-8).toUpperCase()}`;

async function finalize(txnId, update) {
  return WalletTransaction.findOneAndUpdate({ _id: txnId, status: 'pending' }, { $set: update }, { new: true, [FINALIZE]: true });
}

async function post({ institute, type, amount, mode, idempotencyKey, description = '', reference, actor }) {
  if (!Number.isInteger(amount) || amount <= 0) fail(400, 'Amount must be a positive whole number of paise');
  if (amount > 100000000) fail(400, 'Amount exceeds the per-transaction limit');
  if (!['test', 'live'].includes(mode)) fail(409, 'Wallet is not active', 'wallet_disabled');
  if (!idempotencyKey) fail(500, 'Missing idempotency key');
  const direction = CREDIT_TYPES.has(type) ? 'credit' : DEBIT_TYPES.has(type) ? 'debit' : fail(400, 'Unknown transaction type');

  const wallet = await getWallet(institute);
  if (wallet.status === 'frozen' && direction === 'debit') fail(409, 'This wallet is frozen. Contact support.', 'wallet_frozen');

  let txn;
  try {
    txn = await WalletTransaction.create({ wallet: wallet._id, institute, type, direction, amount, mode, idempotencyKey, description, reference, actor });
  } catch (error) {
    if (error?.code !== 11000) throw error;
    const existing = await WalletTransaction.findOne({ idempotencyKey });
    if (existing?.status === 'pending') await recoverOne(existing);
    const settled = await WalletTransaction.findOne({ idempotencyKey }).lean();
    return { txn: settled, replayed: true };
  }

  const field = `balances.${mode}`;
  const filter = { _id: wallet._id, appliedTxns: { $ne: txn._id } };
  if (direction === 'debit') { filter[field] = { $gte: amount }; filter.status = 'active'; }
  const updated = await Wallet.findOneAndUpdate(filter, {
    $inc: { [field]: direction === 'credit' ? amount : -amount, ...(type === 'recharge' ? { rechargeCount: 1 } : {}) },
    $push: { appliedTxns: { $each: [txn._id], $slice: -APPLIED_KEEP } },
    ...(type === 'recharge' ? { $set: { lastRechargeAt: new Date() } } : {}),
  }, { new: true });

  if (!updated) {
    await finalize(txn._id, { status: 'failed', failureReason: 'insufficient_balance' });
    fail(402, 'Insufficient wallet balance', 'insufficient_balance');
  }
  const posted = await finalize(txn._id, { status: 'posted', balanceAfter: updated.balances[mode], postedAt: new Date(), receiptNo: receiptNo(txn) });
  await audit(actor || { kind: 'system' }, `wallet.${type}`, { entity: { kind: 'WalletTransaction', id: String(txn._id) }, institute, details: { amount, mode, direction, balanceAfter: updated.balances[mode] } });
  if (direction === 'debit') await maybeLowBalance(updated, mode).catch(() => {});
  return { txn: posted ? posted.toObject() : txn.toObject(), wallet: updated, replayed: false };
}

async function maybeLowBalance(wallet, mode) {
  const { getSettings } = require('./settings');
  const settings = await getSettings();
  if (wallet.balances[mode] >= settings.lowBalanceThreshold) return;
  await notify({
    institute: wallet.institute, type: 'wallet.low_balance', title: 'Your wallet balance is low',
    body: `Your ${mode === 'test' ? 'test ' : ''}wallet balance is ₹${(wallet.balances[mode] / 100).toFixed(2)}. Recharge to keep paid promotions running.`,
    link: '/institute-dashboard?tab=wallet', dedupeKey: `low-balance:${wallet.institute}:${mode}:${istDay()}`,
  });
}

// Settles a `pending` row left behind by an interrupted posting.
async function recoverOne(txn) {
  const wallet = await Wallet.findById(txn.wallet).lean();
  const applied = wallet?.appliedTxns?.some(id => String(id) === String(txn._id));
  if (applied) return finalize(txn._id, { status: 'posted', balanceAfter: wallet.balances[txn.mode], postedAt: new Date(), receiptNo: receiptNo(txn) });
  // Not applied: only fail it if it is old enough that no posting is still in flight.
  if (Date.now() - new Date(txn.createdAt).getTime() < 60000) return null;
  return finalize(txn._id, { status: 'failed', failureReason: 'interrupted' });
}
async function recoverPending() {
  const stale = await WalletTransaction.find({ status: 'pending', createdAt: { $lt: new Date(Date.now() - 60000) } }).limit(200);
  for (const txn of stale) await recoverOne(txn);
  return stale.length;
}

// Verifies each wallet's balances equal the sum of its posted ledger rows.
async function reconcile(instituteId) {
  const match = { status: 'posted', ...(instituteId ? { institute: new mongoose.Types.ObjectId(String(instituteId)) } : {}) };
  const sums = await WalletTransaction.aggregate([
    { $match: match },
    { $group: { _id: { wallet: '$wallet', mode: '$mode' }, total: { $sum: { $cond: [{ $eq: ['$direction', 'credit'] }, '$amount', { $multiply: ['$amount', -1] }] } } } },
  ]);
  const expected = new Map();
  for (const row of sums) {
    const key = String(row._id.wallet);
    expected.set(key, { ...(expected.get(key) || { test: 0, live: 0 }), [row._id.mode]: row.total });
  }
  const wallets = await Wallet.find(instituteId ? { institute: instituteId } : {}).populate('institute', 'name slug').lean();
  return wallets.map(wallet => {
    const ledger = expected.get(String(wallet._id)) || { test: 0, live: 0 };
    return {
      wallet: wallet._id, institute: wallet.institute,
      balances: wallet.balances, ledger,
      ok: wallet.balances.test === ledger.test && wallet.balances.live === ledger.live,
    };
  });
}

module.exports = { getWallet, post, recoverPending, reconcile, CREDIT_TYPES, DEBIT_TYPES };
