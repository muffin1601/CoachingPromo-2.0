const mongoose = require('mongoose');

// One document per registered institute (tenant). Owner login credentials live
// here, never in the shop's User collection, so institute sessions and admin
// sessions cannot be confused. Secrets are `select: false`.
const { Schema } = mongoose;

const INSTITUTE_TYPES = ['coaching-institute', 'school', 'college', 'training-centre', 'tuition-centre', 'skill-centre', 'other'];
const STATUSES = ['pending', 'approved', 'rejected', 'suspended', 'archived'];

const selectedProductSchema = new Schema({
  product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
  quantity: { type: Number, min: 0, max: 1000000, default: 0 },
  note: { type: String, maxlength: 300, default: '' },
  showOnPage: { type: Boolean, default: true },
  addedAt: { type: Date, default: Date.now },
}, { _id: false });

const offerSchema = new Schema({
  title: { type: String, required: true, maxlength: 120 },
  description: { type: String, maxlength: 600, default: '' },
  validUntil: Date,
  active: { type: Boolean, default: true },
}, { timestamps: true });

const instituteSchema = new Schema({
  // Public profile
  name: { type: String, required: true, trim: true, maxlength: 140 },
  slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
  type: { type: String, enum: INSTITUTE_TYPES, default: 'coaching-institute' },
  exams: [{ type: String, maxlength: 40 }],
  ownerName: { type: String, required: true, trim: true, maxlength: 100 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 160 },
  phone: { type: String, required: true, unique: true }, // normalised 10-digit Indian mobile
  whatsapp: { type: String, default: '' },
  city: { type: String, required: true, trim: true, maxlength: 80 },
  citySlug: { type: String, required: true, lowercase: true },
  state: { type: String, required: true, trim: true, maxlength: 80 },
  address: { type: String, required: true, trim: true, maxlength: 400 },
  pincode: { type: String, default: '', maxlength: 10 },
  description: { type: String, default: '', maxlength: 3000 },
  logo: { type: String, default: '' },
  cover: { type: String, default: '' },
  website: { type: String, default: '', maxlength: 300 },
  social: {
    facebook: { type: String, default: '', maxlength: 300 },
    instagram: { type: String, default: '', maxlength: 300 },
    youtube: { type: String, default: '', maxlength: 300 },
    linkedin: { type: String, default: '', maxlength: 300 },
    x: { type: String, default: '', maxlength: 300 },
  },
  established: { type: Number, min: 1800, max: 2100 },

  // Lifecycle
  status: { type: String, enum: STATUSES, default: 'pending', index: true },
  statusReason: { type: String, default: '', maxlength: 500 },
  approvedAt: Date,
  approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  emailVerified: { type: Boolean, default: false },
  emailVerifiedAt: Date,
  possibleDuplicateOf: [{ type: Schema.Types.ObjectId, ref: 'Institute' }],

  // Free promotional period (dates are fixed per institute at approval time)
  promo: {
    startAt: Date,
    endAt: Date,
    notified: [{ type: Number }], // days-before reminders already sent
  },

  // Membership (cache of the current Subscription; Subscription is the record)
  plan: {
    code: { type: String, default: 'free' },
    subscription: { type: Schema.Types.ObjectId, ref: 'Subscription' },
    endsAt: Date,
    isTrial: { type: Boolean, default: false },
  },
  paidStatus: { type: String, enum: ['free', 'trial', 'paid', 'lapsed'], default: 'free' },
  featureOverrides: {
    grant: [{ type: String }],
    revoke: [{ type: String }],
  },
  foundingPartner: { type: Boolean, default: false },

  // Homepage / directory promotion (admin controlled)
  homepage: {
    listed: { type: Boolean, default: true }, // eligible for the rotating Education Partners pool
    pinned: { type: Boolean, default: false }, // always shown, ordered by `order`
    order: { type: Number, default: 0 },
    featuredUntil: Date, // admin-granted featured placement
  },
  listingPriority: { type: Number, default: 0 }, // set from the membership's page.priority_listing feature
  partnerBadge: { type: Boolean, default: true },
  directoryVisible: { type: Boolean, default: true },

  // Catalogue planning
  selectedProducts: { type: [selectedProductSchema], default: [] },
  offers: { type: [offerSchema], default: [] },

  // Referral programme (institute → institute)
  referralCode: { type: String, unique: true, sparse: true },
  referredBy: { type: Schema.Types.ObjectId, ref: 'Institute' },
  registrationSource: { type: String, default: '', maxlength: 80 },

  // Lifetime counters (daily detail lives in InstituteDailyStat)
  counters: {
    pageViews: { type: Number, default: 0 },
    enquiries: { type: Number, default: 0 },
    siteClicks: { type: Number, default: 0 },
  },

  // Auth (never serialised)
  passwordHash: { type: String, select: false },
  otp: {
    hash: { type: String, select: false },
    purpose: { type: String, select: false },
    expiresAt: { type: Date, select: false },
    attempts: { type: Number, default: 0, select: false },
    sentAt: { type: Date, select: false },
  },
  tokenVersion: { type: Number, default: 0, select: false },
  lastLoginAt: Date,
}, { timestamps: true });

instituteSchema.index({ status: 1, citySlug: 1 });
instituteSchema.index({ status: 1, type: 1 });
instituteSchema.index({ status: 1, 'homepage.pinned': -1, 'homepage.order': 1 });
instituteSchema.index({ 'promo.endAt': 1, status: 1 });
instituteSchema.index({ name: 'text', city: 'text', description: 'text' });
instituteSchema.index({ 'selectedProducts.product': 1 });

instituteSchema.set('toJSON', {
  transform(_doc, out) {
    delete out.passwordHash; delete out.otp; delete out.tokenVersion; delete out.__v;
    return out;
  },
});

const Institute = mongoose.models.Institute || mongoose.model('Institute', instituteSchema);
module.exports = Institute;
module.exports.INSTITUTE_TYPES = INSTITUTE_TYPES;
module.exports.STATUSES = STATUSES;
