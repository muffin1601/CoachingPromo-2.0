const express = require('express');
const mongoose = require('mongoose');
const Institute = require('../models/Institute');
const { InstituteEnquiry } = require('../models/engagement');
const { AdService, Plan } = require('../models/commerce');
const { handle, fail, str, int, normalizePhone, isEmail, escapeRegex, pagination } = require('../services/util');
const rateLimit = require('../services/rateLimit');
const { getSettings, publicSettings } = require('../services/settings');
const { publicView, homepagePartners, TYPE_LABELS } = require('../services/institutes');
const tracking = require('../services/tracking');
const { servingCampaigns, refreshCampaignStatuses } = require('../services/commerce');
const { qrFor } = require('../services/media');
const { notify } = require('../services/notify');
const deliveries = require('../../services/deliveries');
const { FEATURES } = require('../services/features');

const router = express.Router();
const visible = { status: 'approved', directoryVisible: { $ne: false } };
const cacheFor = seconds => (req, res, next) => { res.setHeader('Cache-Control', `public, max-age=${seconds}, stale-while-revalidate=${seconds * 5}`); next(); };

router.get('/settings', handle(async (req, res) => {
  const settings = await getSettings();
  const { promoDays, registrationOpen, instituteDiscountPct } = publicSettings(settings);
  res.json({ promoDays, registrationOpen, instituteDiscountPct });
}));

router.get('/directory', cacheFor(120), handle(async (req, res) => {
  const [cities, types, total] = await Promise.all([
    Institute.aggregate([{ $match: visible }, { $group: { _id: '$citySlug', city: { $first: '$city' }, state: { $first: '$state' }, count: { $sum: 1 } } }, { $sort: { count: -1, city: 1 } }, { $limit: 500 }]),
    Institute.aggregate([{ $match: visible }, { $group: { _id: '$type', count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
    Institute.countDocuments(visible),
  ]);
  res.json({
    total,
    cities: cities.map(row => ({ citySlug: row._id, city: row.city, state: row.state, count: row.count })),
    types: types.map(row => ({ type: row._id, label: TYPE_LABELS[row._id] || row._id, count: row.count })),
  });
}));

// URLs for the storefront sitemap: approved institute pages plus non-empty city and category directories.
router.get('/sitemap', cacheFor(300), handle(async (req, res) => {
  const [institutes, cities, types] = await Promise.all([
    Institute.find(visible).select('slug updatedAt').sort({ approvedAt: 1 }).limit(45000).lean(),
    Institute.distinct('citySlug', visible),
    Institute.distinct('type', visible),
  ]);
  res.json({ institutes: institutes.map(item => ({ slug: item.slug, updatedAt: item.updatedAt })), cities, types });
}));

router.get('/institutes', cacheFor(60), handle(async (req, res) => {
  const { limit, page, skip } = pagination(req.query, 48);
  const filter = { ...visible };
  if (req.query.city) filter.citySlug = str(req.query.city, 80).toLowerCase();
  if (req.query.type) filter.type = str(req.query.type, 40);
  const q = str(req.query.q, 80);
  if (q) filter.$or = [{ name: new RegExp(escapeRegex(q), 'i') }, { city: new RegExp(escapeRegex(q), 'i') }, { exams: new RegExp(`^${escapeRegex(q)}`, 'i') }];
  const [rows, total] = await Promise.all([
    // Featured, then members with the priority-listing feature, then earliest partners.
    Institute.find(filter).sort({ 'homepage.featuredUntil': -1, listingPriority: -1, 'homepage.pinned': -1, approvedAt: 1 }).skip(skip).limit(limit)
      .select('name slug logo city citySlug state type exams description partnerBadge foundingPartner homepage approvedAt updatedAt').lean(),
    Institute.countDocuments(filter),
  ]);
  res.json({ total, page, pages: Math.ceil(total / limit), items: rows.map(row => ({ ...publicView(row, { includeContact: false }), description: (row.description || '').slice(0, 220) })) });
}));

router.get('/institutes/:slug', handle(async (req, res) => {
  const institute = await Institute.findOne({ slug: String(req.params.slug).toLowerCase(), ...visible })
    .populate({ path: 'selectedProducts.product', select: 'name slug images category subcategory isActive', populate: [{ path: 'category', select: 'name slug' }, { path: 'subcategory', select: 'name slug' }] }).lean();
  if (!institute) return res.status(404).json({ message: 'Institute not found' });
  const products = (institute.selectedProducts || [])
    .filter(item => item.showOnPage !== false && item.product && item.product.isActive !== false && item.product.category?.slug && item.product.subcategory?.slug)
    .slice(0, 24)
    .map(item => ({
      _id: item.product._id, name: item.product.name, slug: item.product.slug,
      image: item.product.images?.find(media => media.type !== 'video')?.url || null,
      category: { name: item.product.category.name, slug: item.product.category.slug },
      subcategory: { name: item.product.subcategory.name, slug: item.product.subcategory.slug },
    }));
  const nearby = await Institute.find({ ...visible, citySlug: institute.citySlug, _id: { $ne: institute._id } }).limit(6).select('name slug logo city type').lean();
  res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
  res.json({ institute: { ...publicView(institute), products }, nearby: nearby.map(item => ({ name: item.name, slug: item.slug, logo: item.logo, city: item.city, typeLabel: TYPE_LABELS[item.type] })) });
}));

router.get('/institutes/:slug/qr.:format(svg|png)', rateLimit({ key: 'qr', windowMs: 60000, max: 60 }), handle(async (req, res) => {
  const institute = await Institute.findOne({ slug: String(req.params.slug).toLowerCase(), ...visible }).select('_id slug').lean();
  if (!institute) return res.status(404).json({ message: 'Institute not found' });
  const format = req.params.format;
  const body = await qrFor(institute.slug, format);
  if (req.query.download) {
    res.setHeader('Content-Disposition', `attachment; filename="coachingpromo-${institute.slug}-qr.${format}"`);
    tracking.record(institute._id, 'qr_download', 'direct').catch(() => {});
  }
  res.setHeader('Content-Type', format === 'png' ? 'image/png' : 'image/svg+xml');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.send(body);
}));

let partnersCache = { at: 0, data: null };
router.get('/homepage-partners', handle(async (req, res) => {
  if (!partnersCache.data || Date.now() - partnersCache.at > 60000) {
    const settings = await getSettings();
    await refreshCampaignStatuses().catch(() => {});
    const campaigns = await servingCampaigns('homepage_featured', { limit: settings.homepageSlots });
    const [total, partners] = await Promise.all([
      Institute.countDocuments(visible),
      homepagePartners({ slots: settings.homepageSlots, featuredCampaignInstitutes: campaigns.map(item => item.institute) }),
    ]);
    const campaignByInstitute = new Map(campaigns.map(item => [String(item.institute._id), String(item._id)]));
    partnersCache = { at: Date.now(), data: { total, partners: partners.map(item => ({ ...item, campaign: campaignByInstitute.get(String(item._id)) || null })) } };
  }
  res.setHeader('Cache-Control', 'public, max-age=60');
  res.json(partnersCache.data);
}));
router.clearPartnersCache = () => { partnersCache = { at: 0, data: null }; };

router.get('/ads', handle(async (req, res) => {
  const placement = str(req.query.placement, 40);
  if (!['featured_banner', 'category_page', 'premium_placement', 'promo_campaign', 'homepage_featured'].includes(placement)) fail(400, 'Unknown placement');
  const campaigns = await servingCampaigns(placement, { category: str(req.query.category, 80), limit: int(req.query.limit, { min: 1, max: 12, fallback: 3 }) });
  res.setHeader('Cache-Control', 'public, max-age=60');
  res.json(campaigns.map(item => ({
    campaign: item._id, headline: item.creative?.headline || '',
    institute: { name: item.institute.name, slug: item.institute.slug, logo: item.institute.logo, city: item.institute.city, typeLabel: TYPE_LABELS[item.institute.type] },
  })));
}));

router.get('/plans', cacheFor(300), handle(async (req, res) => {
  const plans = await Plan.find({ status: 'active' }).sort({ sortOrder: 1, monthlyPrice: 1 }).lean();
  res.json(plans.map(plan => ({
    code: plan.code, name: plan.name, description: plan.description, monthlyPrice: plan.monthlyPrice, durationDays: plan.durationDays,
    features: plan.features.filter(key => FEATURES[key]).map(key => ({ key, label: FEATURES[key].label })), adBenefits: plan.adBenefits, limits: plan.limits, trialDays: plan.trialDays,
  })));
}));

router.get('/ad-services', cacheFor(300), handle(async (req, res) => {
  const services = await AdService.find({ status: 'active' }).sort({ price: 1 }).select('code name description placement billingModel price durationDays minDays maxDays').lean();
  res.json(services);
}));

router.post('/institutes/:slug/enquiries', rateLimit({ key: 'inst-enquiry', windowMs: 10 * 60000, max: 5 }), handle(async (req, res) => {
  if (str(req.body.website_url)) return res.status(201).json({ success: true }); // honeypot
  const institute = await Institute.findOne({ slug: String(req.params.slug).toLowerCase(), ...visible }).select('_id name email').lean();
  if (!institute) fail(404, 'Institute not found');
  const name = str(req.body.name, 100);
  const phone = normalizePhone(req.body.phone);
  const email = str(req.body.email, 160).toLowerCase();
  if (!name) fail(400, 'Please enter your name');
  if (!phone) fail(400, 'Please enter a valid 10-digit mobile number');
  if (email && !isEmail(email)) fail(400, 'Please enter a valid email');
  const source = tracking.normalizeSource(req.body.source);
  const enquiry = new InstituteEnquiry({ institute: institute._id, name, phone, email, message: str(req.body.message, 1500), interest: str(req.body.interest, 120), source });
  const title = 'New enquiry from your CoachingPromo page';
  const summary = `${name} (${phone}) sent an enquiry${enquiry.interest ? ` about ${enquiry.interest}` : ''}.`;
  const link = '/institute-dashboard?tab=enquiries';
  const site = (process.env.PUBLIC_SITE_URL || process.env.FRONTEND_URL || 'https://www.coachingpromo.in').replace(/\/$/, '');
  // Saved with the enquiry, then sent and retried in the background.
  enquiry.outbox = [];
  if (institute.email) enquiry.outbox.push({ key: `institute-enquiry-email:${enquiry._id}`, kind: 'email', label: 'Email to institute', payload: { to: institute.email, subject: `${title} | CoachingPromo`, text: `${summary}\n\n${site}${link}\n\n— CoachingPromo Institute Network` } });
  enquiry.outbox.push(deliveries.crmMessage({
    name, phone, email, productName: enquiry.interest || undefined, category: `Institute: ${institute.name}`.slice(0, 200), formName: 'Institute page enquiry',
    message: [`Institute: ${institute.name} (${req.params.slug})`, enquiry.interest && `Interested in: ${enquiry.interest}`, `Referral source: ${source}`, enquiry.message && `Message: ${enquiry.message}`].filter(Boolean).join('\n'),
    pageUrl: `${site}/institute/${req.params.slug}`, externalId: `institute-enquiry-${enquiry._id}`,
  }));
  await enquiry.save();
  deliveries.sendOutbox(enquiry);
  await tracking.record(institute._id, 'enquiry', source);
  await notify({ institute: institute._id, type: 'enquiry.new', title, body: summary, link });
  // `crm: 'queued'`: the page need not copy this enquiry to the central CRM
  // itself, as it does with an older API (honeypot hits above get no id).
  res.status(201).json({ success: true, id: enquiry._id, crm: 'queued' });
}));

// Beacon endpoint for page views, shares, catalogue clicks and ad/homepage stats.
router.post('/track', rateLimit({ key: 'track', windowMs: 60000, max: 120 }), handle(async (req, res) => {
  const event = str(req.body.event, 30);
  if (event === 'hp_impression') {
    await tracking.recordHomepageImpressions(Array.isArray(req.body.ids) ? req.body.ids : []);
  } else if (event === 'ad_impression' || event === 'ad_click') {
    await tracking.recordAd(Array.isArray(req.body.campaigns) ? req.body.campaigns : [req.body.campaign], event === 'ad_click' ? 'click' : 'impression');
    if (event === 'ad_click' && req.body.slug) {
      const institute = await Institute.findOne({ slug: String(req.body.slug).toLowerCase(), status: 'approved' }).select('_id').lean();
      if (institute) await tracking.record(institute._id, 'view', 'ad').catch(() => {});
    }
  } else if (tracking.EVENT_FIELDS[event]) {
    const slug = str(req.body.slug, 120).toLowerCase();
    const id = str(req.body.id, 40);
    const institute = slug ? await Institute.findOne({ slug, status: 'approved' }).select('_id').lean()
      : mongoose.isValidObjectId(id) ? await Institute.findOne({ _id: id, status: 'approved' }).select('_id').lean() : null;
    if (institute) await tracking.record(institute._id, event, req.body.source);
  } else {
    fail(400, 'Unknown event');
  }
  res.status(204).end();
}));

module.exports = router;
