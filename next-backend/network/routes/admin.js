const express = require('express');
const mongoose = require('mongoose');
const Institute = require('../models/Institute');
const { InstituteRequirement, InstituteEnquiry, NetworkNotification, AuditLog } = require('../models/engagement');
const { Wallet, WalletTransaction, PaymentOrder, WebhookEvent } = require('../models/money');
const { AdService, AdCampaign, Plan, Subscription, PLACEMENTS, BILLING_MODELS } = require('../models/commerce');
const { handle, fail, str, int, bool, escapeRegex, parseRange, pagination, sendCsv, addDays, istDay, rupees, slugify } = require('../services/util');
const { requireAdmin, requireSuperAdmin, isSuperAdmin } = require('../services/auth');
const { getSettings, clearSettingsCache, publicSettings, effectiveWalletMode, liveApprovedByEnv } = require('../services/settings');
const { profileInput, approve, TYPE_LABELS } = require('../services/institutes');
const { FEATURES } = require('../services/features');
const tracking = require('../services/tracking');
const wallet = require('../services/wallet');
const commerce = require('../services/commerce');
const { audit } = require('../services/audit');
const { notify } = require('../services/notify');
const { runJobs } = require('../jobs');

const router = express.Router();
router.use(requireAdmin);
const oid = value => (mongoose.isValidObjectId(value) ? new mongoose.Types.ObjectId(String(value)) : fail(400, 'Invalid id'));
const clearPartners = () => { try { require('./public').clearPartnersCache(); } catch { /* not loaded */ } };
const actor = req => ({ kind: 'admin', id: String(req.adminUser._id), label: req.adminUser.email });

router.get('/me', handle(async (req, res) => {
  res.json({ email: req.adminUser.email, isSuperAdmin: isSuperAdmin(req.adminUser), features: Object.entries(FEATURES).map(([key, value]) => ({ key, ...value })), placements: PLACEMENTS, billingModels: BILLING_MODELS, types: TYPE_LABELS });
}));

// ---------- 1 & 2. Institute management and approvals ----------

function instituteFilter(query) {
  const filter = {};
  if (query.status) filter.status = str(query.status, 20);
  if (query.city) filter.citySlug = slugify(query.city);
  if (query.type) filter.type = str(query.type, 40);
  if (query.paidStatus) filter.paidStatus = str(query.paidStatus, 20);
  if (query.plan) filter['plan.code'] = str(query.plan, 40);
  if (bool(query.duplicates)) filter['possibleDuplicateOf.0'] = { $exists: true };
  if (bool(query.promoEnding)) filter['promo.endAt'] = { $gte: new Date(), $lte: addDays(new Date(), 30) };
  const q = str(query.q, 80);
  if (q) { const pattern = new RegExp(escapeRegex(q), 'i'); filter.$or = [{ name: pattern }, { email: pattern }, { phone: pattern }, { city: pattern }, { ownerName: pattern }, { slug: pattern }]; }
  return filter;
}

router.get('/institutes', handle(async (req, res) => {
  const filter = instituteFilter(req.query);
  if (req.query.format === 'csv') {
    const rows = await Institute.find(filter).sort({ createdAt: -1 }).limit(50000).lean();
    return sendCsv(res, `institutes-${istDay()}.csv`, rows, [
      ['name', 'Institute'], ['slug', 'Slug'], ['type', 'Type'], ['ownerName', 'Owner'], ['email', 'Email'], ['phone', 'Phone'], ['whatsapp', 'WhatsApp'],
      ['city', 'City'], ['state', 'State'], ['status', 'Status'], ['emailVerified', 'Email verified'], ['createdAt', 'Registered'], ['approvedAt', 'Approved'],
      [row => row.promo?.startAt, 'Promo start'], [row => row.promo?.endAt, 'Promo end'], [row => row.plan?.code, 'Plan'], ['paidStatus', 'Paid status'],
      [row => row.counters?.pageViews, 'Page views'], [row => row.counters?.enquiries, 'Enquiries'], ['referralCode', 'Referral code'],
    ]);
  }
  const { limit, page, skip } = pagination(req.query, 200);
  const sort = req.query.sort === 'views' ? { 'counters.pageViews': -1 } : req.query.sort === 'name' ? { name: 1 } : { createdAt: -1 };
  const [items, total, statusCounts] = await Promise.all([
    Institute.find(filter).sort(sort).skip(skip).limit(limit).populate('possibleDuplicateOf', 'name slug city status').lean(),
    Institute.countDocuments(filter),
    Institute.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
  ]);
  res.json({ items, total, page, pages: Math.ceil(total / limit), statusCounts: Object.fromEntries(statusCounts.map(row => [row._id, row.count])) });
}));

router.get('/institutes/:id', handle(async (req, res) => {
  const institute = await Institute.findById(oid(req.params.id)).populate('possibleDuplicateOf', 'name slug city status email phone').populate('referredBy', 'name slug').lean();
  if (!institute) fail(404, 'Institute not found');
  const [walletDoc, campaigns, subscriptions, requirements, enquiries, referrals, stats] = await Promise.all([
    Wallet.findOne({ institute: institute._id }).select('-appliedTxns').lean(),
    AdCampaign.find({ institute: institute._id }).sort({ createdAt: -1 }).limit(20).populate('service', 'name').lean(),
    Subscription.find({ institute: institute._id }).sort({ createdAt: -1 }).limit(20).lean(),
    InstituteRequirement.countDocuments({ institute: institute._id }),
    InstituteEnquiry.countDocuments({ institute: institute._id }),
    Institute.countDocuments({ referredBy: institute._id }),
    tracking.summary({ institute: institute._id, fromDay: istDay(addDays(new Date(), -30)), toDay: istDay() }),
  ]);
  res.json({ institute, wallet: walletDoc, campaigns, subscriptions, counts: { requirements, enquiries, referrals }, stats });
}));

router.patch('/institutes/:id', handle(async (req, res) => {
  const institute = await Institute.findById(oid(req.params.id));
  if (!institute) fail(404, 'Institute not found');
  const body = req.body;
  const update = profileInput(body, { partial: true });
  if (body.email !== undefined) {
    const email = str(body.email, 160).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) fail(400, 'Invalid email');
    update.email = email;
  }
  if (body.slug !== undefined) {
    const slug = slugify(body.slug);
    if (slug !== institute.slug && await Institute.exists({ slug })) fail(409, 'That URL is already in use');
    update.slug = slug;
  }
  if (body.homepage && typeof body.homepage === 'object') {
    if (body.homepage.listed !== undefined) update['homepage.listed'] = bool(body.homepage.listed);
    if (body.homepage.pinned !== undefined) update['homepage.pinned'] = bool(body.homepage.pinned);
    if (body.homepage.order !== undefined) update['homepage.order'] = int(body.homepage.order, { min: -10000, max: 10000, fallback: 0 });
    if (body.homepage.featuredUntil !== undefined) update['homepage.featuredUntil'] = body.homepage.featuredUntil ? new Date(body.homepage.featuredUntil) : null;
  }
  for (const key of ['partnerBadge', 'directoryVisible', 'foundingPartner']) if (body[key] !== undefined) update[key] = bool(body[key]);
  if (body.featureOverrides && typeof body.featureOverrides === 'object') {
    const clean = list => (Array.isArray(list) ? list.filter(key => FEATURES[key]) : []);
    update['featureOverrides.grant'] = clean(body.featureOverrides.grant);
    update['featureOverrides.revoke'] = clean(body.featureOverrides.revoke);
  }
  if (body.promo && typeof body.promo === 'object') {
    for (const key of ['startAt', 'endAt']) if (body.promo[key] !== undefined) {
      const date = new Date(body.promo[key]);
      if (Number.isNaN(date.getTime())) fail(400, `Invalid promo ${key}`);
      update[`promo.${key}`] = date;
    }
    if (update['promo.endAt']) update['promo.notified'] = [];
  }
  if (body.clearDuplicates) update.possibleDuplicateOf = [];
  const before = Object.fromEntries(Object.keys(update).map(key => [key, key.split('.').reduce((value, part) => value?.[part], institute.toObject())]));
  await Institute.updateOne({ _id: institute._id }, { $set: update }, { runValidators: true });
  await audit(req, 'admin.institute_updated', { entity: { kind: 'Institute', id: String(institute._id) }, institute: institute._id, details: { before, after: update } });
  clearPartners();
  res.json(await Institute.findById(institute._id).lean());
}));

router.post('/institutes/:id/status', handle(async (req, res) => {
  const institute = await Institute.findById(oid(req.params.id));
  if (!institute) fail(404, 'Institute not found');
  const action = str(req.body.action, 20);
  const reason = str(req.body.reason, 500);
  const from = institute.status;
  if (action === 'approve' || action === 'reinstate') {
    await approve(institute, req.adminUser, { promoDays: int(req.body.promoDays, { min: 0, max: 730 }) });
  } else if (['reject', 'suspend', 'archive'].includes(action)) {
    if (action !== 'archive' && !reason) fail(400, 'Please give a reason; it is shared with the institute');
    institute.status = { reject: 'rejected', suspend: 'suspended', archive: 'archived' }[action];
    institute.statusReason = reason;
    await institute.save();
    await notify({ institute: institute._id, type: `institute.${action}`, title: `Your CoachingPromo listing was ${institute.status}`, body: reason || 'Contact CoachingPromo support for details.', link: '/institute-dashboard', emailTo: action === 'archive' ? undefined : institute.email });
  } else fail(400, 'Unknown action');
  await audit(req, `admin.institute_${action}`, { entity: { kind: 'Institute', id: String(institute._id) }, institute: institute._id, details: { from, to: institute.status, reason } });
  clearPartners();
  res.json(institute.toJSON());
}));

router.post('/institutes/:id/extend-promo', handle(async (req, res) => {
  const days = int(req.body.days, { min: 1, max: 365 });
  if (!days) fail(400, 'Days must be between 1 and 365');
  const institute = await Institute.findById(oid(req.params.id));
  if (!institute) fail(404, 'Institute not found');
  const base = institute.promo?.endAt && institute.promo.endAt > new Date() ? institute.promo.endAt : new Date();
  institute.promo = { startAt: institute.promo?.startAt || new Date(), endAt: addDays(base, days), notified: [] };
  await institute.save();
  await audit(req, 'admin.promo_extended', { institute: institute._id, details: { days, endAt: institute.promo.endAt } });
  await notify({ institute: institute._id, type: 'promo.extended', title: 'Your free promotion was extended', body: `Your free promotional period now runs until ${institute.promo.endAt.toDateString()}.`, link: '/institute-dashboard', emailTo: institute.email });
  res.json(institute.toJSON());
}));

// Bulk: extend everyone's free period, e.g. when the Super Admin lengthens the launch.
router.post('/institutes/bulk/extend-promo', requireSuperAdmin, handle(async (req, res) => {
  const days = int(req.body.days, { min: 1, max: 365 });
  if (!days) fail(400, 'Days must be between 1 and 365');
  const result = await Institute.updateMany({ status: 'approved', 'promo.endAt': { $exists: true } }, [{ $set: { 'promo.endAt': { $add: [{ $max: ['$promo.endAt', '$$NOW'] }, days * 86400000] }, 'promo.notified': [] } }]);
  await audit(req, 'admin.promo_bulk_extended', { details: { days, modified: result.modifiedCount } });
  res.json({ modified: result.modifiedCount });
}));

router.post('/institutes/:id/plan', handle(async (req, res) => {
  const institute = await Institute.findById(oid(req.params.id));
  if (!institute) fail(404, 'Institute not found');
  const plan = await Plan.findOne({ code: str(req.body.plan, 40).toLowerCase() });
  if (!plan) fail(404, 'Plan not found');
  const days = int(req.body.days, { min: 1, max: 1095, fallback: plan.durationDays });
  const subscription = await commerce.applySubscription(institute, plan, { source: 'admin', days, note: str(req.body.note, 300), markPaid: bool(req.body.markPaid) });
  await audit(req, 'admin.plan_assigned', { entity: { kind: 'Subscription', id: String(subscription._id) }, institute: institute._id, details: { plan: plan.code, days, markPaid: bool(req.body.markPaid) } });
  res.status(201).json(subscription);
}));

router.get('/institutes/:id/enquiries', handle(async (req, res) => {
  res.json(await InstituteEnquiry.find({ institute: oid(req.params.id) }).sort({ createdAt: -1 }).limit(200).lean());
}));

// ---------- 4. Homepage promotion ----------

router.get('/homepage', handle(async (req, res) => {
  const settings = await getSettings();
  const [pinned, featured, poolSize, unlisted] = await Promise.all([
    Institute.find({ status: 'approved', 'homepage.pinned': true }).sort({ 'homepage.order': 1 }).select('name slug logo city homepage').lean(),
    Institute.find({ status: 'approved', 'homepage.featuredUntil': { $gt: new Date() } }).select('name slug logo city homepage').lean(),
    Institute.countDocuments({ status: 'approved', directoryVisible: { $ne: false }, 'homepage.listed': { $ne: false } }),
    Institute.find({ status: 'approved', 'homepage.listed': false }).select('name slug city').limit(200).lean(),
  ]);
  res.json({ slots: settings.homepageSlots, pinned, featured, poolSize, unlisted });
}));

router.put('/homepage/order', handle(async (req, res) => {
  const items = Array.isArray(req.body.items) ? req.body.items.slice(0, 100) : fail(400, 'items must be a list');
  const ops = items.filter(item => mongoose.isValidObjectId(item.id)).map((item, index) => ({
    updateOne: { filter: { _id: item.id }, update: { $set: { 'homepage.pinned': item.pinned !== false, 'homepage.order': int(item.order, { fallback: index }) ?? index } } },
  }));
  if (ops.length) await Institute.bulkWrite(ops);
  await audit(req, 'admin.homepage_reordered', { details: { count: ops.length } });
  clearPartners();
  res.json({ updated: ops.length });
}));

// ---------- 5 / 10. Analytics overview ----------

async function revenueTotals(from, to, mode) {
  const rows = await WalletTransaction.aggregate([
    { $match: { status: 'posted', mode, createdAt: { $gte: from, $lte: to } } },
    { $group: { _id: '$type', amount: { $sum: '$amount' }, count: { $sum: 1 } } },
  ]);
  return Object.fromEntries(rows.map(row => [row._id, { amount: row.amount, count: row.count }]));
}

router.get('/analytics/overview', handle(async (req, res) => {
  const range = parseRange(req.query, 30);
  const mode = req.query.mode === 'test' ? 'test' : 'live';
  const [statusCounts, activePages, newInRange, traffic, enquiries, adTotals, revenue, conversions, repeat, monthly] = await Promise.all([
    Institute.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    Institute.countDocuments({ status: 'approved', directoryVisible: { $ne: false } }),
    Institute.countDocuments({ createdAt: { $gte: range.from, $lte: range.to } }),
    tracking.summary({ fromDay: range.fromDay, toDay: range.toDay }),
    InstituteEnquiry.countDocuments({ createdAt: { $gte: range.from, $lte: range.to } }),
    AdCampaign.aggregate([{ $match: { startAt: { $lte: range.to }, endAt: { $gte: range.from }, status: { $nin: ['rejected', 'cancelled'] } } }, { $group: { _id: null, impressions: { $sum: '$impressions' }, clicks: { $sum: '$clicks' } } }]),
    revenueTotals(range.from, range.to, mode),
    Subscription.distinct('institute', { mode, source: 'wallet', amount: { $gt: 0 } }).then(async walletPaid => {
      const adminPaid = await Institute.distinct('_id', { paidStatus: 'paid' });
      const adBuyers = await AdCampaign.distinct('institute', { mode, amount: { $gt: 0 }, status: { $nin: ['rejected', 'cancelled'] } });
      return new Set([...walletPaid, ...adminPaid, ...adBuyers].map(String)).size;
    }),
    WalletTransaction.aggregate([{ $match: { type: 'recharge', status: 'posted', mode } }, { $group: { _id: '$institute', count: { $sum: 1 } } }, { $match: { count: { $gte: 2 } } }, { $count: 'institutes' }]),
    Institute.aggregate([
      { $match: { createdAt: { $gte: addDays(new Date(), -365) } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$createdAt', timezone: '+05:30' } }, registered: { $sum: 1 }, approved: { $sum: { $cond: [{ $eq: ['$status', 'approved'] }, 1, 0] } } } },
      { $sort: { _id: 1 } },
    ]),
  ]);
  const counts = Object.fromEntries(statusCounts.map(row => [row._id, row.count]));
  const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
  const amount = type => revenue[type]?.amount || 0;
  const ad = adTotals[0] || { impressions: 0, clicks: 0 };
  res.json({
    range: { from: range.fromDay, to: range.toDay }, mode,
    institutes: { total, approved: counts.approved || 0, pending: counts.pending || 0, rejected: counts.rejected || 0, suspended: counts.suspended || 0, activePages, newInRange },
    traffic: { pageViews: traffic.totals.views, referralClicks: traffic.totals.siteClicks, shares: traffic.totals.shares, qrDownloads: traffic.totals.qrDownloads, homepageImpressions: traffic.totals.homepageImpressions, homepageClicks: traffic.totals.homepageClicks, daily: traffic.daily, sources: traffic.sources },
    ads: { impressions: ad.impressions, clicks: ad.clicks, ctr: ad.impressions ? +(ad.clicks / ad.impressions * 100).toFixed(2) : 0 },
    enquiries,
    conversions: { paidInstitutes: conversions, rate: counts.approved ? +(conversions / counts.approved * 100).toFixed(1) : 0 },
    revenue: {
      recharges: amount('recharge'), rechargeCount: revenue.recharge?.count || 0,
      advertising: amount('ad_purchase'), memberships: amount('membership_purchase'), serviceCharges: amount('service_charge'),
      refunds: amount('refund'), adminCredits: amount('admin_credit'),
      repeatRechargeInstitutes: repeat[0]?.institutes || 0,
    },
    monthlyRegistrations: monthly.map(row => ({ month: row._id, registered: row.registered, approved: row.approved })),
    settings: publicSettings(await getSettings()),
  });
}));

// ---------- 6. Product selection, 7. Future demand ----------

router.get('/reports/product-selection', handle(async (req, res) => {
  const rows = await Institute.aggregate([
    { $match: { status: { $in: ['approved', 'pending'] } } },
    { $unwind: '$selectedProducts' },
    { $group: { _id: '$selectedProducts.product', institutes: { $sum: 1 }, quantity: { $sum: '$selectedProducts.quantity' }, cities: { $addToSet: '$city' } } },
    { $sort: { institutes: -1, quantity: -1 } }, { $limit: 500 },
    { $lookup: { from: 'products', localField: '_id', foreignField: '_id', as: 'product' } },
    { $unwind: { path: '$product', preserveNullAndEmptyArrays: true } },
    { $project: { _id: 1, institutes: 1, quantity: 1, cityCount: { $size: '$cities' }, name: '$product.name', slug: '$product.slug' } },
  ]);
  if (req.query.format === 'csv') return sendCsv(res, `product-selection-${istDay()}.csv`, rows, [['name', 'Product'], ['slug', 'Slug'], ['institutes', 'Institutes selecting'], ['quantity', 'Planned quantity'], ['cityCount', 'Cities']]);
  res.json(rows);
}));

router.get('/reports/demand', handle(async (req, res) => {
  const from = req.query.from ? new Date(`${req.query.from}T00:00:00+05:30`) : new Date(Date.now() - 30 * 86400000);
  const to = req.query.to ? new Date(`${req.query.to}T23:59:59+05:30`) : addDays(new Date(), 365);
  const match = { neededBy: { $gte: from, $lte: to }, status: { $in: ['planned', 'quote-requested'] } };
  const groupBy = ['product', 'city', 'month'].includes(req.query.groupBy) ? req.query.groupBy : 'month';
  const key = { month: { $dateToString: { format: '%Y-%m', date: '$neededBy', timezone: '+05:30' } }, product: { $ifNull: ['$product', '$title'] }, city: '$inst.city' }[groupBy];
  const grouped = await InstituteRequirement.aggregate([
    { $match: match },
    { $lookup: { from: 'institutes', localField: 'institute', foreignField: '_id', as: 'inst' } }, { $unwind: '$inst' },
    { $group: { _id: key, requirements: { $sum: 1 }, quantity: { $sum: '$quantity' }, budget: { $sum: '$budget' }, institutes: { $addToSet: '$institute' }, quoteRequests: { $sum: { $cond: [{ $eq: ['$status', 'quote-requested'] }, 1, 0] } } } },
    { $lookup: { from: 'products', localField: '_id', foreignField: '_id', as: 'product' } },
    { $project: { _id: 1, requirements: 1, quantity: 1, budget: 1, quoteRequests: 1, institutes: { $size: '$institutes' }, label: { $ifNull: [{ $first: '$product.name' }, { $toString: '$_id' }] } } },
    { $sort: groupBy === 'month' ? { _id: 1 } : { quantity: -1 } }, { $limit: 500 },
  ]);
  if (req.query.format === 'csv') {
    const detail = await InstituteRequirement.find(match).sort({ neededBy: 1 }).limit(50000).populate('institute', 'name city phone email').populate('product', 'name').lean();
    return sendCsv(res, `future-demand-${istDay()}.csv`, detail, [[row => row.institute?.name, 'Institute'], [row => row.institute?.city, 'City'], [row => row.institute?.phone, 'Phone'], [row => row.institute?.email, 'Email'], [row => row.product?.name || row.title, 'Item'], ['quantity', 'Quantity'], ['neededBy', 'Needed by'], ['budget', 'Budget (INR)'], ['occasion', 'Occasion'], ['status', 'Status'], ['notes', 'Notes']]);
  }
  const quotes = await InstituteRequirement.find({ status: 'quote-requested' }).sort({ updatedAt: -1 }).limit(100).populate('institute', 'name city phone email slug').populate('product', 'name slug').lean();
  res.json({ groupBy, grouped, quoteRequests: quotes });
}));

router.patch('/requirements/:id', handle(async (req, res) => {
  if (!['planned', 'quote-requested', 'ordered', 'cancelled'].includes(req.body.status)) fail(400, 'Invalid status');
  const item = await InstituteRequirement.findByIdAndUpdate(oid(req.params.id), { $set: { status: req.body.status } }, { new: true });
  if (!item) fail(404, 'Requirement not found');
  await audit(req, 'admin.requirement_status', { institute: item.institute, details: { id: String(item._id), status: item.status } });
  res.json(item);
}));

// ---------- 8. Wallet management ----------

router.get('/wallets', handle(async (req, res) => {
  const { limit, page, skip } = pagination(req.query, 200);
  const filter = {};
  if (req.query.lowBalance) filter.$or = [{ 'balances.live': { $lt: (await getSettings()).lowBalanceThreshold } }];
  const [items, total] = await Promise.all([
    Wallet.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(limit).select('-appliedTxns').populate('institute', 'name slug city email').lean(),
    Wallet.countDocuments(filter),
  ]);
  res.json({ items, total, page, pages: Math.ceil(total / limit), mode: effectiveWalletMode(await getSettings()) });
}));

router.post('/wallets/:instituteId/adjust', requireSuperAdmin, handle(async (req, res) => {
  const institute = await Institute.findById(oid(req.params.instituteId)).select('_id name email').lean();
  if (!institute) fail(404, 'Institute not found');
  const type = str(req.body.type, 30);
  if (!['admin_credit', 'admin_debit', 'refund', 'service_charge'].includes(type)) fail(400, 'Unknown adjustment type');
  const amount = Math.round(Number(req.body.amount) * 100);
  if (!Number.isInteger(amount) || amount <= 0) fail(400, 'Enter a positive amount in rupees');
  const reason = str(req.body.reason, 300);
  if (!reason) fail(400, 'A reason is required for every manual adjustment');
  const key = str(req.headers['idempotency-key'], 80);
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(key)) fail(400, 'Missing Idempotency-Key header');
  const mode = effectiveWalletMode(await getSettings({ fresh: true }));
  const { txn, replayed } = await wallet.post({ institute: institute._id, type, amount, mode, idempotencyKey: `admin:${req.adminUser._id}:${key}`, description: reason, reference: { kind: 'AdminAdjustment', id: key }, actor: actor(req) });
  if (!replayed && txn.direction === 'credit') await notify({ institute: institute._id, type: 'wallet.credit', title: 'Credit added to your wallet', body: `₹${rupees(amount).toFixed(2)} — ${reason}`, link: '/institute-dashboard?tab=wallet' });
  res.status(replayed ? 200 : 201).json(txn);
}));

router.post('/wallets/:instituteId/freeze', requireSuperAdmin, handle(async (req, res) => {
  const frozen = bool(req.body.frozen);
  const doc = await wallet.getWallet(oid(req.params.instituteId));
  await Wallet.updateOne({ _id: doc._id }, { $set: { status: frozen ? 'frozen' : 'active' } });
  await audit(req, frozen ? 'wallet.frozen' : 'wallet.unfrozen', { institute: doc.institute, details: { reason: str(req.body.reason, 300) } });
  res.json({ status: frozen ? 'frozen' : 'active' });
}));

router.get('/wallets/reconcile', handle(async (req, res) => {
  await wallet.recoverPending();
  const rows = await wallet.reconcile(req.query.institute && mongoose.isValidObjectId(req.query.institute) ? req.query.institute : undefined);
  res.json({ checked: rows.length, mismatches: rows.filter(row => !row.ok) });
}));

// ---------- 9. Transactions, payments, webhooks ----------

router.get('/transactions', handle(async (req, res) => {
  const filter = {};
  for (const key of ['type', 'mode', 'status', 'direction']) if (req.query[key]) filter[key] = str(req.query[key], 30);
  if (req.query.institute && mongoose.isValidObjectId(req.query.institute)) filter.institute = req.query.institute;
  if (req.query.from || req.query.to) { const range = parseRange(req.query, 30); filter.createdAt = { $gte: range.from, $lte: range.to }; }
  if (req.query.format === 'csv') {
    const rows = await WalletTransaction.find(filter).sort({ createdAt: -1 }).limit(100000).populate('institute', 'name').lean();
    return sendCsv(res, `wallet-ledger-${istDay()}.csv`, rows, [['createdAt', 'Date'], ['receiptNo', 'Receipt'], [row => row.institute?.name, 'Institute'], ['type', 'Type'], ['direction', 'Direction'], [row => rupees(row.amount).toFixed(2), 'Amount (INR)'], [row => row.balanceAfter == null ? '' : rupees(row.balanceAfter).toFixed(2), 'Balance after (INR)'], ['mode', 'Mode'], ['status', 'Status'], ['description', 'Description'], [row => row.actor?.label, 'Actor'], ['idempotencyKey', 'Idempotency key']]);
  }
  const { limit, page, skip } = pagination(req.query, 200);
  const [items, total] = await Promise.all([WalletTransaction.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate('institute', 'name slug').lean(), WalletTransaction.countDocuments(filter)]);
  res.json({ items, total, page, pages: Math.ceil(total / limit) });
}));

router.get('/payments', handle(async (req, res) => {
  const filter = {};
  if (req.query.status) filter.status = str(req.query.status, 20);
  if (req.query.mode) filter.mode = str(req.query.mode, 10);
  const { limit, page, skip } = pagination(req.query, 200);
  const [items, total, webhooks] = await Promise.all([
    PaymentOrder.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate('institute', 'name slug').lean(),
    PaymentOrder.countDocuments(filter),
    WebhookEvent.find().sort({ createdAt: -1 }).limit(50).lean(),
  ]);
  res.json({ items, total, page, pages: Math.ceil(total / limit), webhooks, gateway: { keyConfigured: Boolean(process.env.RAZORPAY_KEY_ID), keyMode: require('../services/payments').keyMode(process.env.RAZORPAY_KEY_ID), webhookSecretConfigured: Boolean(process.env.RAZORPAY_WEBHOOK_SECRET) } });
}));

// ---------- 10. Advertising services ----------

function serviceInput(body, partial) {
  const out = {};
  if (!partial || body.code !== undefined) { out.code = slugify(body.code || body.name); if (!out.code) fail(400, 'Code is required'); }
  if (!partial || body.name !== undefined) { out.name = str(body.name, 120); if (!out.name) fail(400, 'Name is required'); }
  if (body.description !== undefined) out.description = str(body.description, 1000);
  if (!partial || body.placement !== undefined) { if (!PLACEMENTS.includes(body.placement)) fail(400, 'Choose a placement'); out.placement = body.placement; }
  if (body.billingModel !== undefined) { if (!BILLING_MODELS.includes(body.billingModel)) fail(400, 'Invalid billing model'); out.billingModel = body.billingModel; }
  if (!partial || body.price !== undefined) { const price = Math.round(Number(body.price) * 100); if (!Number.isInteger(price) || price < 0) fail(400, 'Price must be zero or more (rupees)'); out.price = price; }
  for (const key of ['durationDays', 'minDays', 'maxDays']) if (body[key] !== undefined) out[key] = int(body[key], { min: 1, max: 365, fallback: undefined }) ?? fail(400, `${key} must be 1–365`);
  if (body.slots !== undefined) out.slots = int(body.slots, { min: 0, max: 1000, fallback: 0 });
  if (body.requiresApproval !== undefined) out.requiresApproval = bool(body.requiresApproval);
  if (body.status !== undefined) out.status = body.status === 'active' ? 'active' : 'inactive';
  return out;
}
router.get('/ad-services', handle(async (req, res) => res.json(await AdService.find().sort({ placement: 1, price: 1 }).lean())));
router.post('/ad-services', handle(async (req, res) => {
  const service = await AdService.create(serviceInput(req.body, false));
  await audit(req, 'ad.service_created', { entity: { kind: 'AdService', id: String(service._id) }, details: service.toObject() });
  res.status(201).json(service);
}));
router.put('/ad-services/:id', handle(async (req, res) => {
  const update = serviceInput(req.body, true);
  const before = await AdService.findById(oid(req.params.id)).lean();
  if (!before) fail(404, 'Service not found');
  const service = await AdService.findByIdAndUpdate(before._id, { $set: update }, { new: true, runValidators: true });
  await audit(req, 'ad.service_updated', { entity: { kind: 'AdService', id: String(service._id) }, details: { before, after: update } });
  res.json(service);
}));

// ---------- 11. Campaigns ----------

router.get('/campaigns', handle(async (req, res) => {
  await commerce.refreshCampaignStatuses();
  const filter = {};
  if (req.query.status) filter.status = str(req.query.status, 30);
  if (req.query.placement) filter.placement = str(req.query.placement, 40);
  const rows = await AdCampaign.find(filter).sort({ createdAt: -1 }).limit(500).populate('institute', 'name slug city').populate('service', 'name code').lean();
  const items = rows.map(item => ({ ...item, ctr: item.impressions ? +(item.clicks / item.impressions * 100).toFixed(2) : 0 }));
  if (req.query.format === 'csv') return sendCsv(res, `campaigns-${istDay()}.csv`, items, [[row => row.institute?.name, 'Institute'], [row => row.service?.name, 'Service'], ['placement', 'Placement'], ['status', 'Status'], ['startAt', 'Start'], ['endAt', 'End'], ['days', 'Days'], [row => rupees(row.amount).toFixed(2), 'Amount (INR)'], ['mode', 'Mode'], ['impressions', 'Impressions'], ['clicks', 'Clicks'], ['ctr', 'CTR %']]);
  res.json(items);
}));
router.post('/campaigns/:id/refund', requireSuperAdmin, handle(async (req, res) => {
  const campaign = await AdCampaign.findById(oid(req.params.id));
  if (!campaign) fail(404, 'Campaign not found');
  const amount = req.body.amount !== undefined ? Math.round(Number(req.body.amount) * 100) : undefined;
  const txn = await commerce.refundCampaign(campaign, amount, actor(req), str(req.body.reason, 200) || 'admin refund');
  await campaign.save();
  res.json({ campaign, txn });
}));
router.post('/campaigns/:id/:action(approve|reject|pause|resume|cancel)', handle(async (req, res) => {
  const campaign = await commerce.reviewCampaign(oid(req.params.id), req.params.action, req.adminUser, req.body.note);
  clearPartners();
  res.json(campaign);
}));

// ---------- 12. Plans ----------

function planInput(body, partial) {
  const out = {};
  if (!partial || body.code !== undefined) { out.code = slugify(body.code || body.name); if (!out.code) fail(400, 'Code is required'); }
  if (!partial || body.name !== undefined) { out.name = str(body.name, 80); if (!out.name) fail(400, 'Name is required'); }
  if (body.description !== undefined) out.description = str(body.description, 800);
  if (body.monthlyPrice !== undefined) { const price = Math.round(Number(body.monthlyPrice) * 100); if (!Number.isInteger(price) || price < 0) fail(400, 'Price must be zero or more (rupees)'); out.monthlyPrice = price; }
  if (body.durationDays !== undefined) out.durationDays = int(body.durationDays, { min: 1, max: 1095 }) ?? fail(400, 'Duration must be 1–1095 days');
  if (body.features !== undefined) out.features = (Array.isArray(body.features) ? body.features : []).filter(key => FEATURES[key]);
  if (body.adBenefits) out.adBenefits = { discountPct: int(body.adBenefits.discountPct, { min: 0, max: 100, fallback: 0 }), note: str(body.adBenefits.note, 200) };
  if (body.limits) out.limits = { selectedProducts: int(body.limits.selectedProducts, { min: 0, max: 10000, fallback: 25 }), requirements: int(body.limits.requirements, { min: 0, max: 10000, fallback: 10 }), offers: int(body.limits.offers, { min: 0, max: 100, fallback: 3 }) };
  if (body.trialDays !== undefined) out.trialDays = int(body.trialDays, { min: 0, max: 365, fallback: 0 });
  if (body.foundingDiscountPct !== undefined) out.foundingDiscountPct = int(body.foundingDiscountPct, { min: 0, max: 100, fallback: 0 });
  if (body.sortOrder !== undefined) out.sortOrder = int(body.sortOrder, { fallback: 0 });
  if (body.status !== undefined) out.status = body.status === 'active' ? 'active' : 'inactive';
  return out;
}
router.get('/plans', handle(async (req, res) => {
  const plans = await Plan.find().sort({ sortOrder: 1, monthlyPrice: 1 }).lean();
  const counts = await Institute.aggregate([{ $group: { _id: '$plan.code', count: { $sum: 1 } } }]);
  const byCode = Object.fromEntries(counts.map(row => [row._id, row.count]));
  res.json(plans.map(plan => ({ ...plan, institutes: byCode[plan.code] || 0, periodPrice: commerce.periodPrice(plan) })));
}));
router.post('/plans', handle(async (req, res) => {
  const plan = await Plan.create(planInput(req.body, false));
  await audit(req, 'plan.created', { entity: { kind: 'Plan', id: String(plan._id) }, details: plan.toObject() });
  res.status(201).json(plan);
}));
router.put('/plans/:id', handle(async (req, res) => {
  const update = planInput(req.body, true);
  const before = await Plan.findById(oid(req.params.id)).lean();
  if (!before) fail(404, 'Plan not found');
  if (before.code === 'free') delete update.code;
  const plan = await Plan.findByIdAndUpdate(before._id, { $set: update }, { new: true, runValidators: true });
  await audit(req, 'plan.updated', { entity: { kind: 'Plan', id: String(plan._id) }, details: { before, after: update } });
  res.json(plan);
}));

// ---------- 13. Notifications ----------

router.get('/notifications', handle(async (req, res) => {
  res.json(await NetworkNotification.find({ audience: 'admin' }).sort({ createdAt: -1 }).limit(200).lean());
}));
router.post('/notifications/read', handle(async (req, res) => {
  await NetworkNotification.updateMany({ audience: 'admin', readAt: null }, { $set: { readAt: new Date() } });
  res.json({ success: true });
}));
router.post('/notifications/broadcast', handle(async (req, res) => {
  const title = str(req.body.title, 160);
  const body = str(req.body.body, 2000);
  if (!title || !body) fail(400, 'Title and message are required');
  const filter = { status: 'approved' };
  if (req.body.audience === 'pending') filter.status = 'pending';
  if (req.body.audience === 'promo-ending') filter['promo.endAt'] = { $gte: new Date(), $lte: addDays(new Date(), 30) };
  if (req.body.audience === 'city' && req.body.city) filter.citySlug = slugify(req.body.city);
  if (req.body.audience === 'free') filter['plan.code'] = 'free';
  const targets = await Institute.find(filter).select('_id email').limit(20000).lean();
  const email = bool(req.body.email);
  const batchKey = `broadcast:${Date.now().toString(36)}`;
  let sent = 0;
  for (const target of targets) {
    await notify({ institute: target._id, type: 'broadcast', title, body, link: str(req.body.link, 300), dedupeKey: `${batchKey}:${target._id}`, emailTo: email ? target.email : undefined });
    sent += 1;
  }
  await audit(req, 'admin.broadcast', { details: { title, audience: req.body.audience || 'approved', recipients: sent, email } });
  res.json({ recipients: sent });
}));

// ---------- 14. Revenue, 15. Traffic ----------

router.get('/reports/revenue', handle(async (req, res) => {
  const range = parseRange(req.query, 90);
  const mode = req.query.mode === 'test' ? 'test' : 'live';
  const interval = req.query.interval === 'day' ? '%Y-%m-%d' : '%Y-%m';
  const rows = await WalletTransaction.aggregate([
    { $match: { status: 'posted', mode, createdAt: { $gte: range.from, $lte: range.to } } },
    { $group: { _id: { period: { $dateToString: { format: interval, date: '$createdAt', timezone: '+05:30' } }, type: '$type' }, amount: { $sum: '$amount' }, count: { $sum: 1 } } },
    { $sort: { '_id.period': 1 } },
  ]);
  const periods = new Map();
  for (const row of rows) {
    const entry = periods.get(row._id.period) || { period: row._id.period, recharge: 0, ad_purchase: 0, membership_purchase: 0, service_charge: 0, refund: 0, admin_credit: 0, admin_debit: 0, recharges: 0 };
    entry[row._id.type] = row.amount;
    if (row._id.type === 'recharge') entry.recharges = row.count;
    periods.set(row._id.period, entry);
  }
  const series = [...periods.values()];
  if (req.query.format === 'csv') return sendCsv(res, `revenue-${mode}-${range.fromDay}-${range.toDay}.csv`, series, [['period', 'Period'], [row => rupees(row.recharge).toFixed(2), 'Recharges (INR)'], ['recharges', 'Recharge count'], [row => rupees(row.ad_purchase).toFixed(2), 'Advertising (INR)'], [row => rupees(row.membership_purchase).toFixed(2), 'Memberships (INR)'], [row => rupees(row.service_charge).toFixed(2), 'Service charges (INR)'], [row => rupees(row.refund).toFixed(2), 'Refunds (INR)'], [row => rupees(row.admin_credit).toFixed(2), 'Admin credits (INR)']]);
  const topSpenders = await WalletTransaction.aggregate([
    { $match: { status: 'posted', mode, direction: 'debit', createdAt: { $gte: range.from, $lte: range.to } } },
    { $group: { _id: '$institute', spent: { $sum: '$amount' } } }, { $sort: { spent: -1 } }, { $limit: 10 },
    { $lookup: { from: 'institutes', localField: '_id', foreignField: '_id', as: 'inst' } },
    { $project: { spent: 1, name: { $first: '$inst.name' }, slug: { $first: '$inst.slug' } } },
  ]);
  res.json({ mode, range: { from: range.fromDay, to: range.toDay }, series, topSpenders });
}));

router.get('/reports/traffic', handle(async (req, res) => {
  const range = parseRange(req.query, 30);
  const summary = await tracking.summary({ fromDay: range.fromDay, toDay: range.toDay });
  const top = await require('../models/engagement').InstituteDailyStat.aggregate([
    { $match: { day: { $gte: range.fromDay, $lte: range.toDay } } },
    { $group: { _id: '$institute', views: { $sum: '$views' }, enquiries: { $sum: '$enquiries' }, siteClicks: { $sum: '$siteClicks' }, shares: { $sum: '$shares' } } },
    { $sort: { views: -1 } }, { $limit: 50 },
    { $lookup: { from: 'institutes', localField: '_id', foreignField: '_id', as: 'inst' } },
    { $project: { views: 1, enquiries: 1, siteClicks: 1, shares: 1, name: { $first: '$inst.name' }, slug: { $first: '$inst.slug' }, city: { $first: '$inst.city' } } },
  ]);
  if (req.query.format === 'csv') {
    if (req.query.table === 'institutes') return sendCsv(res, `traffic-institutes-${range.fromDay}-${range.toDay}.csv`, top, [['name', 'Institute'], ['city', 'City'], ['views', 'Page views'], ['enquiries', 'Enquiries'], ['siteClicks', 'Catalogue clicks'], ['shares', 'Shares']]);
    return sendCsv(res, `traffic-${range.fromDay}-${range.toDay}.csv`, summary.daily, [['day', 'Date'], ['views', 'Page views'], ['enquiries', 'Enquiries'], ['shares', 'Shares'], ['qrDownloads', 'QR downloads'], ['siteClicks', 'Catalogue clicks'], ['homepageImpressions', 'Homepage impressions'], ['homepageClicks', 'Homepage clicks']]);
  }
  res.json({ range: { from: range.fromDay, to: range.toDay }, ...summary, topInstitutes: top });
}));

// ---------- Settings, audit, jobs ----------

router.get('/settings', handle(async (req, res) => {
  const settings = await getSettings({ fresh: true });
  res.json({ ...settings, effective: publicSettings(settings), liveApprovedByEnv: liveApprovedByEnv(), isSuperAdmin: isSuperAdmin(req.adminUser) });
}));

const MONEY_KEYS = ['walletMode', 'monetizationEnabled', 'lowBalanceThreshold', 'minRecharge', 'maxRecharge'];
router.put('/settings', handle(async (req, res) => {
  const body = req.body || {};
  const update = {};
  if (body.promoDays !== undefined) update.promoDays = int(body.promoDays, { min: 0, max: 730 }) ?? fail(400, 'Promotional period must be 0–730 days');
  for (const key of ['registrationOpen', 'autoApprove', 'foundingPartnerProgram']) if (body[key] !== undefined) update[key] = bool(body[key]);
  if (body.reminderDays !== undefined) update.reminderDays = [...new Set((Array.isArray(body.reminderDays) ? body.reminderDays : []).map(value => int(value, { min: 1, max: 120 })).filter(Boolean))].sort((a, b) => b - a).slice(0, 6);
  if (body.homepageSlots !== undefined) update.homepageSlots = int(body.homepageSlots, { min: 0, max: 48 }) ?? fail(400, 'Homepage slots must be 0–48');
  // Promised to approved institutes on catalogue enquiries; every change is in the audit log.
  if (body.instituteDiscountPct !== undefined) {
    const pct = int(body.instituteDiscountPct); // no clamping: an out-of-range value is refused, not silently changed
    if (pct === undefined || pct < 0 || pct > 90) fail(400, 'Institute discount must be a whole number from 0 to 90');
    update.instituteDiscountPct = pct;
  }
  const touchesMoney = MONEY_KEYS.some(key => body[key] !== undefined);
  if (touchesMoney) {
    if (!isSuperAdmin(req.adminUser)) fail(403, 'Only a super admin can change wallet and monetisation settings', 'super_admin_required');
    if (body.walletMode !== undefined) {
      if (!['disabled', 'test', 'live'].includes(body.walletMode)) fail(400, 'Invalid wallet mode');
      if (body.walletMode === 'live' && !liveApprovedByEnv()) fail(409, 'Live mode needs WALLET_LIVE_APPROVED=true on the API server first. This is a deliberate second switch.', 'live_not_approved');
      if (body.walletMode === 'live' && body.confirm !== 'ENABLE LIVE PAYMENTS') fail(400, 'Type ENABLE LIVE PAYMENTS to confirm', 'confirmation_required');
      update.walletMode = body.walletMode;
    }
    if (body.monetizationEnabled !== undefined) {
      if (bool(body.monetizationEnabled) && body.confirm !== 'ENABLE MONETISATION') fail(400, 'Type ENABLE MONETISATION to confirm', 'confirmation_required');
      update.monetizationEnabled = bool(body.monetizationEnabled);
    }
    for (const key of ['lowBalanceThreshold', 'minRecharge', 'maxRecharge']) if (body[key] !== undefined) {
      const paise = Math.round(Number(body[key]) * 100);
      if (!Number.isInteger(paise) || paise < (key === 'lowBalanceThreshold' ? 0 : 100)) fail(400, `Invalid ${key}`);
      update[key] = paise;
    }
  }
  const before = await getSettings({ fresh: true });
  const minR = update.minRecharge ?? before.minRecharge;
  const maxR = update.maxRecharge ?? before.maxRecharge;
  if (minR > maxR) fail(400, 'Minimum recharge cannot exceed maximum');
  update.updatedBy = req.adminUser._id;
  const { NetworkSetting } = require('../models/engagement');
  await NetworkSetting.updateOne({ key: 'network' }, { $set: update });
  clearSettingsCache();
  await audit(req, 'admin.settings_updated', { details: { before: Object.fromEntries(Object.keys(update).map(key => [key, before[key]])), after: update } });
  const settings = await getSettings({ fresh: true });
  res.json({ ...settings, effective: publicSettings(settings), liveApprovedByEnv: liveApprovedByEnv(), isSuperAdmin: isSuperAdmin(req.adminUser) });
}));

router.get('/audit', handle(async (req, res) => {
  const filter = {};
  if (req.query.action) filter.action = new RegExp(`^${escapeRegex(str(req.query.action, 60))}`);
  if (req.query.institute && mongoose.isValidObjectId(req.query.institute)) filter.institute = req.query.institute;
  const { limit, page, skip } = pagination(req.query, 200);
  const [items, total] = await Promise.all([AuditLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(), AuditLog.countDocuments(filter)]);
  res.json({ items, total, page, pages: Math.ceil(total / limit) });
}));

router.post('/jobs/run', handle(async (req, res) => {
  const result = await runJobs();
  await audit(req, 'admin.jobs_run', { details: result });
  res.json(result);
}));

module.exports = router;
