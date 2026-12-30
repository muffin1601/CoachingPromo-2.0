const mongoose = require('mongoose');
const { Schema } = mongoose;
const model = (name, schema) => mongoose.models[name] || mongoose.model(name, schema);

// Future requirement planning: what an institute expects to order, and when.
// Kept as its own collection so demand reports can aggregate across tenants.
const requirementSchema = new Schema({
  institute: { type: Schema.Types.ObjectId, ref: 'Institute', required: true, index: true },
  product: { type: Schema.Types.ObjectId, ref: 'Product' },
  title: { type: String, required: true, maxlength: 160 },
  quantity: { type: Number, min: 1, max: 1000000, required: true },
  neededBy: { type: Date, required: true },
  budget: { type: Number, min: 0, default: 0 }, // rupees, indicative only
  occasion: { type: String, maxlength: 80, default: '' },
  notes: { type: String, maxlength: 1000, default: '' },
  status: { type: String, enum: ['planned', 'quote-requested', 'ordered', 'cancelled'], default: 'planned' },
}, { timestamps: true });
requirementSchema.index({ neededBy: 1, status: 1 });
requirementSchema.index({ product: 1 });

// Enquiries submitted by students/parents on an institute's public page.
const enquirySchema = new Schema({
  institute: { type: Schema.Types.ObjectId, ref: 'Institute', required: true },
  name: { type: String, required: true, maxlength: 100 },
  phone: { type: String, required: true, maxlength: 20 },
  email: { type: String, maxlength: 160, default: '' },
  message: { type: String, maxlength: 1500, default: '' },
  interest: { type: String, maxlength: 120, default: '' },
  source: { type: String, maxlength: 40, default: 'direct' },
  status: { type: String, enum: ['new', 'contacted', 'closed'], default: 'new' },
  // Messages not yet moved to the delivery queue (services/deliveries.js).
  outbox: { type: [Schema.Types.Mixed], default: undefined, select: false },
}, { timestamps: true });
enquirySchema.index({ createdAt: 1 }, { partialFilterExpression: { outbox: { $exists: true } } });
enquirySchema.index({ institute: 1, createdAt: -1 });
enquirySchema.index({ createdAt: -1 });

// Daily roll-up per institute and traffic source. `$inc` upserts keep writes
// O(1) and the collection small; raw visitor data is not stored.
const dailyStatSchema = new Schema({
  institute: { type: Schema.Types.ObjectId, ref: 'Institute', required: true },
  day: { type: String, required: true }, // YYYY-MM-DD (IST)
  source: { type: String, required: true, default: 'direct' },
  views: { type: Number, default: 0 },
  enquiries: { type: Number, default: 0 },
  shares: { type: Number, default: 0 },
  qrDownloads: { type: Number, default: 0 },
  siteClicks: { type: Number, default: 0 }, // institute page → CoachingPromo catalogue
  homepageImpressions: { type: Number, default: 0 },
  homepageClicks: { type: Number, default: 0 },
}, { versionKey: false });
dailyStatSchema.index({ institute: 1, day: 1, source: 1 }, { unique: true });
dailyStatSchema.index({ day: 1 });

// In-app notifications (optionally emailed). `dedupeKey` prevents repeats such
// as sending the same "free period ends in 7 days" reminder twice.
const notificationSchema = new Schema({
  audience: { type: String, enum: ['institute', 'admin'], required: true },
  institute: { type: Schema.Types.ObjectId, ref: 'Institute' },
  type: { type: String, required: true, maxlength: 60 },
  title: { type: String, required: true, maxlength: 160 },
  body: { type: String, maxlength: 2000, default: '' },
  link: { type: String, maxlength: 300, default: '' },
  dedupeKey: { type: String },
  readAt: Date,
  emailedAt: Date,
}, { timestamps: true });
notificationSchema.index({ audience: 1, institute: 1, createdAt: -1 });
notificationSchema.index({ dedupeKey: 1 }, { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } } });

// Append-only audit trail for admin actions, wallet and advertising events.
const auditSchema = new Schema({
  actor: { kind: { type: String, enum: ['admin', 'institute', 'system', 'gateway'], required: true }, id: String, label: String },
  action: { type: String, required: true, maxlength: 80 },
  entity: { kind: String, id: String },
  institute: { type: Schema.Types.ObjectId, ref: 'Institute' },
  details: { type: Schema.Types.Mixed },
  ip: String,
}, { timestamps: { createdAt: true, updatedAt: false }, versionKey: false });
auditSchema.index({ createdAt: -1 });
auditSchema.index({ institute: 1, createdAt: -1 });
auditSchema.index({ action: 1, createdAt: -1 });
for (const op of ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'deleteOne', 'deleteMany', 'findOneAndDelete']) {
  auditSchema.pre(op, function blockAuditMutation() { throw new Error('Audit log entries are immutable'); });
}

// Platform-wide switches. One document, key "network".
const settingSchema = new Schema({
  key: { type: String, required: true, unique: true },
  promoDays: { type: Number, min: 0, max: 730, default: 120 },
  registrationOpen: { type: Boolean, default: true },
  autoApprove: { type: Boolean, default: false },
  foundingPartnerProgram: { type: Boolean, default: true }, // new sign-ups get the Founding Partner badge/discounts
  reminderDays: { type: [Number], default: [30, 14, 7, 1] },
  homepageSlots: { type: Number, min: 0, max: 48, default: 12 },
  // Discount for approved institutes on catalogue enquiries (percent off the sale price).
  instituteDiscountPct: { type: Number, min: 0, max: 90, default: 20 },
  // Money switches: default to fully off. "live" also requires server env approval.
  walletMode: { type: String, enum: ['disabled', 'test', 'live'], default: 'disabled' },
  monetizationEnabled: { type: Boolean, default: false },
  lowBalanceThreshold: { type: Number, min: 0, default: 50000 }, // paise
  minRecharge: { type: Number, min: 100, default: 50000 }, // paise
  maxRecharge: { type: Number, min: 100, default: 50000000 }, // paise
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

module.exports = {
  InstituteRequirement: model('InstituteRequirement', requirementSchema),
  InstituteEnquiry: model('InstituteEnquiry', enquirySchema),
  InstituteDailyStat: model('InstituteDailyStat', dailyStatSchema),
  NetworkNotification: model('NetworkNotification', notificationSchema),
  AuditLog: model('NetworkAuditLog', auditSchema),
  NetworkSetting: model('NetworkSetting', settingSchema),
};
