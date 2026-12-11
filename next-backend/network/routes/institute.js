const express = require('express');
const mongoose = require('mongoose');
const Institute = require('../models/Institute');
const Product = require('../../models/product');
const { InstituteRequirement, InstituteEnquiry, NetworkNotification } = require('../models/engagement');
const { Wallet, WalletTransaction, PaymentOrder } = require('../models/money');
const { AdService, AdCampaign, Plan, Subscription } = require('../models/commerce');
const { handle, fail, str, int, addDays, istDay, parseRange, pagination, sendCsv, slugify } = require('../services/util');
const rateLimit = require('../services/rateLimit');
const { protectInstitute, writableInstitute } = require('../services/auth');
const { resolveAccess, requireFeature, FEATURES } = require('../services/features');
const { getSettings, publicSettings } = require('../services/settings');
const { profileInput } = require('../services/institutes');
const { upload, saveImage, removeImage, publicPageUrl, siteUrl } = require('../services/media');
const tracking = require('../services/tracking');
const payments = require('../services/payments');
const commerce = require('../services/commerce');
const { audit } = require('../services/audit');
const { notify } = require('../services/notify');

const router = express.Router();
router.use(protectInstitute);
router.use(async (req, res, next) => { try { req.access = await resolveAccess(req.institute); next(); } catch (error) { next(error); } });
const write = writableInstitute;
const me = req => req.institute._id;
const oid = value => (mongoose.isValidObjectId(value) ? value : fail(400, 'Invalid id'));

// ---------- Overview & profile ----------

router.get('/', handle(async (req, res) => {
  const institute = req.institute;
  const settings = await getSettings();
  const now = new Date();
  const [enquiriesNew, requirements, wallet, unread] = await Promise.all([
    InstituteEnquiry.countDocuments({ institute: me(req), status: 'new' }),
    InstituteRequirement.countDocuments({ institute: me(req), status: { $ne: 'cancelled' } }),
    Wallet.findOne({ institute: me(req) }).select('balances status').lean(),
    NetworkNotification.countDocuments({ audience: 'institute', institute: me(req), readAt: null }),
  ]);
  const promoEnd = institute.promo?.endAt ? new Date(institute.promo.endAt) : null;
  res.json({
    institute: institute.toJSON(),
    publicUrl: publicPageUrl(institute.slug),
    access: req.access,
    featureCatalogue: Object.entries(FEATURES).map(([key, value]) => ({ key, ...value })),
    settings: publicSettings(settings),
    promo: {
      startAt: institute.promo?.startAt || null, endAt: promoEnd,
      active: Boolean(promoEnd && promoEnd > now),
      daysLeft: promoEnd ? Math.max(0, Math.ceil((promoEnd - now) / 86400000)) : null,
    },
    counts: { enquiriesNew, requirements, unreadNotifications: unread, selectedProducts: institute.selectedProducts.length, offers: institute.offers.length },
    wallet: wallet ? { balances: wallet.balances, status: wallet.status } : { balances: { test: 0, live: 0 }, status: 'active' },
  });
}));

router.put('/profile', write, handle(async (req, res) => {
  const update = profileInput(req.body, { partial: true });
  if (update.city) update.citySlug = slugify(update.city);
  if (update.phone && update.phone !== req.institute.phone && await Institute.exists({ phone: update.phone, _id: { $ne: me(req) } })) fail(409, 'This mobile number is used by another institute');
  const updated = await Institute.findByIdAndUpdate(me(req), { $set: update }, { new: true, runValidators: true });
  await audit(req, 'institute.profile_updated', { institute: me(req), details: { fields: Object.keys(update) } });
  res.json({ institute: updated.toJSON() });
}));

router.post('/media/:kind(logo|cover)', write, rateLimit({ key: 'inst-media', windowMs: 60 * 60000, max: 30 }), upload.single('file'), handle(async (req, res) => {
  if (!req.file) fail(400, 'Upload a PNG, JPG or WebP image up to 5 MB');
  const kind = req.params.kind;
  let url;
  try { url = await saveImage(req.file.buffer, me(req), kind); } catch { fail(400, 'This image could not be processed'); }
  const previous = req.institute[kind];
  await Institute.updateOne({ _id: me(req) }, { $set: { [kind]: url } });
  removeImage(previous);
  res.json({ [kind]: url });
}));

router.delete('/media/:kind(logo|cover)', write, handle(async (req, res) => {
  const kind = req.params.kind;
  removeImage(req.institute[kind]);
  await Institute.updateOne({ _id: me(req) }, { $set: { [kind]: '' } });
  res.json({ [kind]: '' });
}));

// ---------- Product selection ----------

router.get('/products/selected', handle(async (req, res) => {
  const institute = await Institute.findById(me(req)).select('selectedProducts')
    .populate({ path: 'selectedProducts.product', select: 'name slug images price salePrice category subcategory isActive', populate: [{ path: 'category', select: 'name slug' }, { path: 'subcategory', select: 'name slug' }] }).lean();
  res.json({ items: institute.selectedProducts.filter(item => item.product), limit: req.access.limits.selectedProducts });
}));

router.put('/products/selected', write, requireFeature('products.select'), handle(async (req, res) => {
  const items = Array.isArray(req.body.items) ? req.body.items : fail(400, 'items must be a list');
  const limit = req.access.limits.selectedProducts;
  if (items.length > limit) fail(403, `Your plan allows up to ${limit} selected products. Upgrade to add more.`, 'limit_reached');
  const ids = [...new Set(items.map(item => String(item.product || '')).filter(id => mongoose.isValidObjectId(id)))];
  const existing = new Set((await Product.find({ _id: { $in: ids }, isActive: { $ne: false } }).select('_id').lean()).map(row => String(row._id)));
  const previous = new Map(req.institute.selectedProducts.map(item => [String(item.product), item.addedAt]));
  const selected = [];
  for (const item of items) {
    const id = String(item.product || '');
    if (!existing.has(id) || selected.some(entry => String(entry.product) === id)) continue;
    selected.push({ product: id, quantity: int(item.quantity, { min: 0, max: 1000000, fallback: 0 }), note: str(item.note, 300), showOnPage: item.showOnPage !== false, addedAt: previous.get(id) || new Date() });
  }
  await Institute.updateOne({ _id: me(req) }, { $set: { selectedProducts: selected } });
  res.json({ count: selected.length });
}));

// ---------- Future requirements ----------

router.get('/requirements', handle(async (req, res) => {
  const items = await InstituteRequirement.find({ institute: me(req) }).sort({ neededBy: 1 }).populate('product', 'name slug images').lean();
  res.json({ items, limit: req.access.limits.requirements, advanced: req.access.features.includes('requirements.advanced') });
}));

function requirementInput(req, partial) {
  const body = req.body;
  const out = {};
  if (!partial || body.title !== undefined) { out.title = str(body.title, 160); if (!out.title) fail(400, 'Describe the item you need'); }
  if (!partial || body.quantity !== undefined) { out.quantity = int(body.quantity, { min: 1, max: 1000000 }); if (!out.quantity) fail(400, 'Enter a quantity'); }
  if (!partial || body.neededBy !== undefined) {
    out.neededBy = new Date(body.neededBy);
    if (Number.isNaN(out.neededBy.getTime())) fail(400, 'Choose when you need it');
  }
  if (body.product !== undefined) out.product = body.product && mongoose.isValidObjectId(body.product) ? body.product : undefined;
  if (body.budget !== undefined) out.budget = int(body.budget, { min: 0, max: 100000000, fallback: 0 });
  if (body.occasion !== undefined) out.occasion = str(body.occasion, 80);
  if (body.notes !== undefined) out.notes = str(body.notes, 1000);
  if (body.status !== undefined) {
    if (!['planned', 'quote-requested', 'ordered', 'cancelled'].includes(body.status)) fail(400, 'Invalid status');
    if (body.status === 'quote-requested' && !req.access.features.includes('requirements.advanced')) fail(403, 'Quote requests from the planner are a premium feature', 'feature_locked');
    out.status = body.status;
  }
  return out;
}

router.post('/requirements', write, requireFeature('requirements.basic'), handle(async (req, res) => {
  const count = await InstituteRequirement.countDocuments({ institute: me(req), status: { $ne: 'cancelled' } });
  if (count >= req.access.limits.requirements) fail(403, `Your plan allows ${req.access.limits.requirements} planned requirements. Upgrade to plan more.`, 'limit_reached');
  const item = await InstituteRequirement.create({ ...requirementInput(req, false), institute: me(req) });
  if (item.status === 'quote-requested') await notify({ audience: 'admin', type: 'requirement.quote', title: 'Quote requested from planner', body: `${req.institute.name}: ${item.quantity} × ${item.title}`, link: '/admin/network/demand' });
  res.status(201).json(item);
}));

router.put('/requirements/:id', write, handle(async (req, res) => {
  const update = requirementInput(req, true);
  const item = await InstituteRequirement.findOneAndUpdate({ _id: oid(req.params.id), institute: me(req) }, { $set: update }, { new: true, runValidators: true });
  if (!item) fail(404, 'Requirement not found');
  if (update.status === 'quote-requested') await notify({ audience: 'admin', type: 'requirement.quote', title: 'Quote requested from planner', body: `${req.institute.name}: ${item.quantity} × ${item.title}`, link: '/admin/network/demand' });
  res.json(item);
}));

router.delete('/requirements/:id', write, handle(async (req, res) => {
  const result = await InstituteRequirement.deleteOne({ _id: oid(req.params.id), institute: me(req) });
  if (!result.deletedCount) fail(404, 'Requirement not found');
  res.json({ success: true });
}));

// ---------- Offers ----------

function offerInput(body) {
  const title = str(body.title, 120);
  if (!title) fail(400, 'Offer title is required');
  const validUntil = body.validUntil ? new Date(body.validUntil) : undefined;
  if (validUntil && Number.isNaN(validUntil.getTime())) fail(400, 'Invalid date');
  return { title, description: str(body.description, 600), validUntil, active: body.active !== false };
}
router.post('/offers', write, requireFeature('offers.basic'), handle(async (req, res) => {
  if (req.institute.offers.length >= req.access.limits.offers) fail(403, `Your plan allows ${req.access.limits.offers} offers.`, 'limit_reached');
  req.institute.offers.push(offerInput(req.body));
  await req.institute.save();
  res.status(201).json(req.institute.offers);
}));
router.put('/offers/:id', write, handle(async (req, res) => {
  const offer = req.institute.offers.id(oid(req.params.id));
  if (!offer) fail(404, 'Offer not found');
  Object.assign(offer, offerInput(req.body));
  await req.institute.save();
  res.json(req.institute.offers);
}));
router.delete('/offers/:id', write, handle(async (req, res) => {
  const offer = req.institute.offers.id(oid(req.params.id));
  if (!offer) fail(404, 'Offer not found');
  offer.deleteOne();
  await req.institute.save();
  res.json(req.institute.offers);
}));

// ---------- Enquiries ----------

router.get('/enquiries', handle(async (req, res) => {
  const { limit, page, skip } = pagination(req.query);
  const filter = { institute: me(req), ...(['new', 'contacted', 'closed'].includes(req.query.status) ? { status: req.query.status } : {}) };
  if (req.query.format === 'csv') {
    const rows = await InstituteEnquiry.find({ institute: me(req) }).sort({ createdAt: -1 }).limit(10000).lean();
    return sendCsv(res, `enquiries-${istDay()}.csv`, rows, [['createdAt', 'Received'], ['name', 'Name'], ['phone', 'Phone'], ['email', 'Email'], ['interest', 'Interest'], ['message', 'Message'], ['source', 'Source'], ['status', 'Status']]);
  }
  const [items, total] = await Promise.all([InstituteEnquiry.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(), InstituteEnquiry.countDocuments(filter)]);
  res.json({ items, total, page, pages: Math.ceil(total / limit) });
}));
router.patch('/enquiries/:id', write, handle(async (req, res) => {
  if (!['new', 'contacted', 'closed'].includes(req.body.status)) fail(400, 'Invalid status');
  const item = await InstituteEnquiry.findOneAndUpdate({ _id: oid(req.params.id), institute: me(req) }, { $set: { status: req.body.status } }, { new: true });
  if (!item) fail(404, 'Enquiry not found');
  res.json(item);
}));

// ---------- Statistics ----------

router.get('/stats', handle(async (req, res) => {
  const advanced = req.access.features.includes('analytics.advanced');
  const range = parseRange(req.query, 30);
  const maxDays = advanced ? 366 : 30;
  if ((range.to - range.from) / 86400000 > maxDays) {
    range.from = addDays(range.to, -maxDays);
    range.fromDay = istDay(range.from);
  }
  const data = await tracking.summary({ institute: me(req), fromDay: range.fromDay, toDay: range.toDay });
  if (req.query.format === 'csv') {
    if (!advanced) fail(403, 'Analytics export is a premium feature', 'feature_locked');
    return sendCsv(res, `page-stats-${range.fromDay}-${range.toDay}.csv`, data.daily, [['day', 'Date'], ['views', 'Page views'], ['enquiries', 'Enquiries'], ['shares', 'Shares'], ['qrDownloads', 'QR downloads'], ['siteClicks', 'Catalogue clicks'], ['homepageImpressions', 'Homepage impressions'], ['homepageClicks', 'Homepage clicks']]);
  }
  res.json({ ...data, range: { from: range.fromDay, to: range.toDay, maxDays }, advanced, lifetime: req.institute.counters });
}));

// ---------- Sharing ----------

router.get('/share', handle(async (req, res) => {
  const slug = req.institute.slug;
  const referrals = await Institute.countDocuments({ referredBy: me(req) });
  const pageUrl = publicPageUrl(slug);
  const badgeUrl = `${siteUrl()}/assets/institute-network/partner-badge.svg`;
  res.json({
    live: req.institute.status === 'approved',
    pageUrl,
    links: Object.fromEntries(['whatsapp', 'facebook', 'x', 'linkedin', 'email', 'copy', 'badge'].map(source => [source, publicPageUrl(slug, source)])),
    qr: { svg: `/api/network/public/institutes/${slug}/qr.svg`, png: `/api/network/public/institutes/${slug}/qr.png` },
    badgeHtml: `<a href="${publicPageUrl(slug, 'badge')}" target="_blank" rel="noopener"><img src="${badgeUrl}" alt="${req.institute.name.replace(/"/g, '&quot;')} – CoachingPromo Education Partner" width="180" height="60"></a>`,
    referral: { code: req.institute.referralCode, url: `${siteUrl()}/institutes/register?ref=${req.institute.referralCode}`, count: referrals },
  });
}));

router.post('/share/track', rateLimit({ key: 'inst-share', windowMs: 60000, max: 60 }), handle(async (req, res) => {
  await tracking.record(me(req), 'share', req.body.source);
  res.status(204).end();
}));

// ---------- Notifications ----------

router.get('/notifications', handle(async (req, res) => {
  const items = await NetworkNotification.find({ audience: 'institute', institute: me(req) }).sort({ createdAt: -1 }).limit(100).lean();
  res.json(items);
}));
router.post('/notifications/read', handle(async (req, res) => {
  const ids = Array.isArray(req.body.ids) ? req.body.ids.filter(id => mongoose.isValidObjectId(id)) : null;
  await NetworkNotification.updateMany({ audience: 'institute', institute: me(req), readAt: null, ...(ids ? { _id: { $in: ids } } : {}) }, { $set: { readAt: new Date() } });
  res.json({ success: true });
}));

// ---------- Data export (always free) ----------

router.get('/export', rateLimit({ key: 'inst-export', windowMs: 60 * 60000, max: 10 }), handle(async (req, res) => {
  const [requirements, enquiries, transactions, campaigns, subscriptions] = await Promise.all([
    InstituteRequirement.find({ institute: me(req) }).lean(),
    InstituteEnquiry.find({ institute: me(req) }).lean(),
    WalletTransaction.find({ institute: me(req) }).sort({ createdAt: 1 }).lean(),
    AdCampaign.find({ institute: me(req) }).lean(),
    Subscription.find({ institute: me(req) }).lean(),
  ]);
  await audit(req, 'institute.data_exported', { institute: me(req) });
  res.setHeader('Content-Disposition', `attachment; filename="coachingpromo-${req.institute.slug}-data-${istDay()}.json"`);
  res.json({ exportedAt: new Date(), profile: req.institute.toJSON(), requirements, enquiries, walletTransactions: transactions, campaigns, subscriptions });
}));

// ---------- Wallet ----------

router.get('/wallet', handle(async (req, res) => {
  const settings = publicSettings(await getSettings());
  const wallet = await Wallet.findOne({ institute: me(req) }).select('balances status lastRechargeAt rechargeCount').lean();
  const recent = await WalletTransaction.find({ institute: me(req), status: { $ne: 'pending' } }).sort({ createdAt: -1 }).limit(10).lean();
  res.json({ settings, wallet: wallet || { balances: { test: 0, live: 0 }, status: 'active' }, recent });
}));

router.get('/wallet/transactions', handle(async (req, res) => {
  const { limit, page, skip } = pagination(req.query);
  const filter = { institute: me(req), status: { $ne: 'pending' } };
  if (['test', 'live'].includes(req.query.mode)) filter.mode = req.query.mode;
  if (req.query.format === 'csv') {
    const rows = await WalletTransaction.find(filter).sort({ createdAt: -1 }).limit(10000).lean();
    return sendCsv(res, `wallet-${istDay()}.csv`, rows, [['createdAt', 'Date'], ['receiptNo', 'Receipt'], ['type', 'Type'], ['direction', 'Direction'], [row => (row.amount / 100).toFixed(2), 'Amount (INR)'], [row => row.balanceAfter == null ? '' : (row.balanceAfter / 100).toFixed(2), 'Balance after (INR)'], ['mode', 'Mode'], ['status', 'Status'], ['description', 'Description']]);
  }
  const [items, total] = await Promise.all([WalletTransaction.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(), WalletTransaction.countDocuments(filter)]);
  res.json({ items, total, page, pages: Math.ceil(total / limit) });
}));

router.get('/wallet/transactions/:id', handle(async (req, res) => {
  const txn = await WalletTransaction.findOne({ _id: oid(req.params.id), institute: me(req), status: 'posted' }).lean();
  if (!txn) fail(404, 'Receipt not found');
  const payment = txn.type === 'recharge' && txn.reference?.id ? await PaymentOrder.findById(txn.reference.id).select('gatewayOrderId gatewayPaymentId paidAt').lean() : null;
  res.json({
    receipt: { ...txn, payment },
    institute: { name: req.institute.name, ownerName: req.institute.ownerName, email: req.institute.email, phone: req.institute.phone, address: req.institute.address, city: req.institute.city, state: req.institute.state },
    issuer: { name: 'CoachingPromo (MF Global Services)', site: siteUrl() },
  });
}));

router.post('/wallet/recharge', write, rateLimit({ key: 'inst-recharge', windowMs: 60 * 60000, max: 20 }), handle(async (req, res) => {
  if (req.institute.status !== 'approved') fail(409, 'Your institute must be approved before recharging');
  const rupees = Number(req.body.amount);
  if (!Number.isInteger(rupees)) fail(400, 'Enter a whole rupee amount');
  res.status(201).json(await payments.createRechargeOrder(req.institute, rupees * 100));
}));

router.post('/wallet/recharge/confirm', rateLimit({ key: 'inst-recharge-confirm', windowMs: 60000, max: 20 }), handle(async (req, res) => {
  res.json(await payments.confirmFromCheckout(req.institute, { orderId: req.body.orderId, paymentId: req.body.paymentId, signature: req.body.signature }));
}));

router.get('/wallet/recharge/:orderId', handle(async (req, res) => {
  const order = await PaymentOrder.findOne({ gatewayOrderId: str(req.params.orderId, 60), institute: me(req) }).select('status amount mode paidAt failureReason').lean();
  if (!order) fail(404, 'Payment not found');
  res.json(order);
}));

// ---------- Advertising ----------

router.get('/ads/services', handle(async (req, res) => {
  res.json({ services: await AdService.find({ status: 'active' }).sort({ price: 1 }).lean(), discountPct: req.access.adDiscountPct, settings: publicSettings(await getSettings()) });
}));
router.post('/ads/quote', handle(async (req, res) => {
  const quote = await commerce.quoteCampaign(req.institute, req.body);
  res.json({ ...quote, service: { _id: quote.service._id, name: quote.service.name, placement: quote.service.placement, billingModel: quote.service.billingModel } });
}));
router.post('/ads/campaigns', write, rateLimit({ key: 'inst-ad-buy', windowMs: 60 * 60000, max: 20 }), handle(async (req, res) => {
  const { campaign, replayed } = await commerce.purchaseCampaign(req.institute, req.body, req.headers['idempotency-key']);
  res.status(replayed ? 200 : 201).json(campaign);
}));
router.get('/ads/campaigns', handle(async (req, res) => {
  const items = await AdCampaign.find({ institute: me(req) }).sort({ createdAt: -1 }).populate('service', 'name placement billingModel').lean();
  res.json(items.map(item => ({ ...item, ctr: item.impressions ? +(item.clicks / item.impressions * 100).toFixed(2) : 0 })));
}));
router.post('/ads/campaigns/:id/cancel', write, handle(async (req, res) => {
  res.json(await commerce.cancelOwnCampaign(req.institute, oid(req.params.id)));
}));

// ---------- Membership ----------

router.get('/membership', handle(async (req, res) => {
  const [plans, history] = await Promise.all([
    Plan.find({ status: 'active' }).sort({ sortOrder: 1, monthlyPrice: 1 }).lean(),
    Subscription.find({ institute: me(req) }).sort({ createdAt: -1 }).limit(20).lean(),
  ]);
  const usedTrials = new Set(history.filter(item => item.source === 'trial').map(item => String(item.plan)));
  res.json({
    current: req.access.plan, features: req.access.features, limits: req.access.limits,
    foundingPartner: Boolean(req.institute.foundingPartner),
    settings: publicSettings(await getSettings()),
    plans: plans.map(plan => ({
      ...plan, periodPrice: commerce.periodPrice(plan),
      yourPrice: Math.round(commerce.periodPrice(plan) * (100 - (req.institute.foundingPartner ? plan.foundingDiscountPct : 0)) / 100),
      trialAvailable: plan.trialDays > 0 && !usedTrials.has(String(plan._id)),
      featureLabels: plan.features.filter(key => FEATURES[key]).map(key => FEATURES[key].label),
    })),
    history,
  });
}));
router.post('/membership/trial', write, handle(async (req, res) => {
  res.status(201).json(await commerce.startTrial(req.institute, req.body.plan));
}));
router.post('/membership/purchase', write, rateLimit({ key: 'inst-plan-buy', windowMs: 60 * 60000, max: 10 }), handle(async (req, res) => {
  const { subscription, replayed } = await commerce.purchasePlan(req.institute, req.body.plan, req.headers['idempotency-key']);
  res.status(replayed ? 200 : 201).json(subscription);
}));

module.exports = router;
