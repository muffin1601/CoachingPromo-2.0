const mongoose = require('mongoose');
const { Schema } = mongoose;
const model = (name, schema) => mongoose.models[name] || mongoose.model(name, schema);

// All money is integer paise. Test-mode and live-mode credit are held in
// separate balances so test recharges can never become spendable real credit.
const walletSchema = new Schema({
  institute: { type: Schema.Types.ObjectId, ref: 'Institute', required: true, unique: true },
  balances: {
    test: { type: Number, default: 0, min: 0 },
    live: { type: Number, default: 0, min: 0 },
  },
  status: { type: String, enum: ['active', 'frozen'], default: 'active' },
  lastRechargeAt: Date,
  rechargeCount: { type: Number, default: 0 },
  lowBalanceNotifiedAt: Date,
  // Ledger ids applied to the balance, pushed in the same atomic update that
  // moves money. Lets recovery tell whether a stranded `pending` row was applied.
  appliedTxns: { type: [Schema.Types.ObjectId], default: [] },
}, { timestamps: true });

// Immutable ledger. A row is written `pending`, the wallet balance is moved with
// one conditional atomic update, then the row is finalised `posted` (or
// `failed`). That is the only permitted change; everything else is refused.
// `idempotencyKey` is unique, so a retried webhook or double-click cannot post twice.
const TXN_TYPES = ['recharge', 'ad_purchase', 'membership_purchase', 'service_charge', 'admin_credit', 'admin_debit', 'refund'];
const txnSchema = new Schema({
  wallet: { type: Schema.Types.ObjectId, ref: 'Wallet', required: true },
  institute: { type: Schema.Types.ObjectId, ref: 'Institute', required: true },
  type: { type: String, enum: TXN_TYPES, required: true },
  direction: { type: String, enum: ['credit', 'debit'], required: true },
  amount: { type: Number, required: true, min: 1, validate: Number.isInteger },
  mode: { type: String, enum: ['test', 'live'], required: true },
  status: { type: String, enum: ['pending', 'posted', 'failed'], default: 'pending' },
  balanceAfter: Number,
  failureReason: String,
  idempotencyKey: { type: String, required: true, unique: true },
  receiptNo: { type: String, unique: true, sparse: true },
  description: { type: String, maxlength: 300, default: '' },
  reference: { kind: String, id: String },
  actor: { kind: { type: String, enum: ['admin', 'institute', 'system', 'gateway'] }, id: String, label: String },
  postedAt: Date,
}, { timestamps: true });
txnSchema.index({ institute: 1, createdAt: -1 });
txnSchema.index({ type: 1, status: 1, createdAt: -1 });
txnSchema.index({ status: 1, createdAt: 1 });
const FINALIZE = 'ledgerFinalize';
for (const op of ['updateMany', 'replaceOne', 'deleteOne', 'deleteMany', 'findOneAndDelete', 'findOneAndReplace']) {
  txnSchema.pre(op, function blockLedgerMutation() { throw new Error('Wallet ledger entries are immutable'); });
}
for (const op of ['updateOne', 'findOneAndUpdate']) {
  txnSchema.pre(op, function guardLedgerUpdate() {
    if (this.getOptions()[FINALIZE] !== true) throw new Error('Wallet ledger entries are immutable');
    const filter = this.getFilter();
    if (filter.status !== 'pending') throw new Error('Only pending ledger entries can be finalised');
  });
}
txnSchema.pre('save', function blockResave() {
  if (!this.isNew) throw new Error('Wallet ledger entries are immutable');
});

// A recharge intent created with the gateway. Credit happens only from a
// verified webhook (or a verified server-side payment fetch), never from the browser.
const paymentOrderSchema = new Schema({
  institute: { type: Schema.Types.ObjectId, ref: 'Institute', required: true, index: true },
  gateway: { type: String, enum: ['razorpay'], default: 'razorpay' },
  gatewayOrderId: { type: String, required: true, unique: true },
  gatewayPaymentId: { type: String, unique: true, sparse: true },
  amount: { type: Number, required: true, min: 1 }, // paise
  currency: { type: String, default: 'INR' },
  mode: { type: String, enum: ['test', 'live'], required: true },
  status: { type: String, enum: ['created', 'paid', 'failed'], default: 'created' },
  ledgerTxn: { type: Schema.Types.ObjectId, ref: 'WalletTransaction' },
  paidAt: Date,
  failureReason: String,
}, { timestamps: true });
paymentOrderSchema.index({ status: 1, createdAt: -1 });

const webhookEventSchema = new Schema({
  provider: { type: String, required: true },
  eventId: { type: String, required: true },
  event: String,
  payloadHash: String,
  outcome: { type: String, default: 'received' },
  error: String,
}, { timestamps: true });
webhookEventSchema.index({ provider: 1, eventId: 1 }, { unique: true });

module.exports = {
  Wallet: model('Wallet', walletSchema),
  WalletTransaction: model('WalletTransaction', txnSchema),
  PaymentOrder: model('NetworkPaymentOrder', paymentOrderSchema),
  WebhookEvent: model('WebhookEvent', webhookEventSchema),
  TXN_TYPES,
  FINALIZE,
};
