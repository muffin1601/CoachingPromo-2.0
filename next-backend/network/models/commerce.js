const mongoose = require('mongoose');
const { Schema } = mongoose;
const model = (name, schema) => mongoose.models[name] || mongoose.model(name, schema);

const PLACEMENTS = ['homepage_featured', 'featured_banner', 'category_page', 'premium_placement', 'promo_campaign'];
const BILLING_MODELS = ['fixed', 'per_day'];

// Advertising products defined by admin. Prices are integer paise, never hardcoded.
const adServiceSchema = new Schema({
  code: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 60 },
  name: { type: String, required: true, maxlength: 120 },
  description: { type: String, maxlength: 1000, default: '' },
  placement: { type: String, enum: PLACEMENTS, required: true },
  billingModel: { type: String, enum: BILLING_MODELS, default: 'fixed' },
  price: { type: Number, required: true, min: 0, validate: Number.isInteger }, // paise (per campaign, or per day)
  durationDays: { type: Number, min: 1, max: 365, default: 30 },
  minDays: { type: Number, min: 1, max: 365, default: 1 },
  maxDays: { type: Number, min: 1, max: 365, default: 90 },
  slots: { type: Number, min: 0, default: 0 }, // 0 = unlimited concurrent campaigns
  requiresApproval: { type: Boolean, default: true },
  status: { type: String, enum: ['active', 'inactive'], default: 'inactive' },
}, { timestamps: true });

const CAMPAIGN_STATUSES = ['pending_approval', 'scheduled', 'active', 'paused', 'completed', 'rejected', 'cancelled'];
const campaignSchema = new Schema({
  institute: { type: Schema.Types.ObjectId, ref: 'Institute', required: true },
  service: { type: Schema.Types.ObjectId, ref: 'AdService', required: true },
  placement: { type: String, enum: PLACEMENTS, required: true },
  status: { type: String, enum: CAMPAIGN_STATUSES, default: 'pending_approval' },
  startAt: { type: Date, required: true },
  endAt: { type: Date, required: true },
  days: { type: Number, required: true },
  amount: { type: Number, required: true, min: 0 }, // paise charged (server-computed)
  mode: { type: String, enum: ['test', 'live'], required: true },
  chargeTxn: { type: Schema.Types.ObjectId, ref: 'WalletTransaction' },
  refundTxn: { type: Schema.Types.ObjectId, ref: 'WalletTransaction' },
  creative: {
    headline: { type: String, maxlength: 90, default: '' },
    targetCategory: { type: String, maxlength: 80, default: '' }, // category slug for category_page
  },
  impressions: { type: Number, default: 0 },
  clicks: { type: Number, default: 0 },
  reviewNote: { type: String, maxlength: 500, default: '' },
  reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });
campaignSchema.index({ status: 1, placement: 1, startAt: 1, endAt: 1 });
campaignSchema.index({ institute: 1, createdAt: -1 });

// Membership plans. Separate from wallet credit: a plan unlocks features.
const planSchema = new Schema({
  code: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 40 },
  name: { type: String, required: true, maxlength: 80 },
  description: { type: String, maxlength: 800, default: '' },
  monthlyPrice: { type: Number, min: 0, default: 0, validate: Number.isInteger }, // paise
  durationDays: { type: Number, min: 1, max: 1095, default: 30 },
  features: [{ type: String }],
  adBenefits: {
    discountPct: { type: Number, min: 0, max: 100, default: 0 },
    note: { type: String, maxlength: 200, default: '' },
  },
  limits: {
    selectedProducts: { type: Number, min: 0, default: 25 },
    requirements: { type: Number, min: 0, default: 10 },
    offers: { type: Number, min: 0, default: 3 },
  },
  trialDays: { type: Number, min: 0, max: 365, default: 0 },
  foundingDiscountPct: { type: Number, min: 0, max: 100, default: 0 },
  sortOrder: { type: Number, default: 0 },
  status: { type: String, enum: ['active', 'inactive'], default: 'inactive' },
}, { timestamps: true });

const subscriptionSchema = new Schema({
  institute: { type: Schema.Types.ObjectId, ref: 'Institute', required: true, index: true },
  plan: { type: Schema.Types.ObjectId, ref: 'Plan', required: true },
  planCode: { type: String, required: true },
  status: { type: String, enum: ['active', 'expired', 'cancelled'], default: 'active' },
  source: { type: String, enum: ['admin', 'trial', 'wallet'], required: true },
  startAt: { type: Date, required: true },
  endAt: { type: Date, required: true },
  listPrice: { type: Number, default: 0 },
  discountPct: { type: Number, default: 0 },
  amount: { type: Number, default: 0 }, // paise charged
  mode: { type: String, enum: ['test', 'live', 'none'], default: 'none' },
  chargeTxn: { type: Schema.Types.ObjectId, ref: 'WalletTransaction' },
  note: { type: String, maxlength: 300, default: '' },
}, { timestamps: true });
subscriptionSchema.index({ status: 1, endAt: 1 });

module.exports = {
  AdService: model('AdService', adServiceSchema),
  AdCampaign: model('AdCampaign', campaignSchema),
  Plan: model('Plan', planSchema),
  Subscription: model('Subscription', subscriptionSchema),
  PLACEMENTS, BILLING_MODELS, CAMPAIGN_STATUSES,
};
