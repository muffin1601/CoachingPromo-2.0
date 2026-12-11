const { Plan } = require('../models/commerce');

// Feature keys. FREE features stay available to every registered institute
// forever — including after the introductory period — so no institute ever
// has to pay to keep its profile or export its own data.
const FEATURES = {
  'profile.edit': { label: 'Profile management', free: true },
  'page.public': { label: 'Public institute page', free: true },
  'share.tools': { label: 'Share link, QR code & partner badge', free: true },
  'products.select': { label: 'Product browsing & selection', free: true },
  'requirements.basic': { label: 'Basic future requirement planning', free: true },
  'enquiries.basic': { label: 'Enquiries inbox', free: true },
  'offers.basic': { label: 'Offers on public page', free: true },
  'stats.basic': { label: 'Visitor statistics (30 days)', free: true },
  'data.export': { label: 'Download my data', free: true },
  'wallet.view': { label: 'Wallet & transaction history', free: true },
  'analytics.advanced': { label: 'Advanced analytics (12 months, sources, export)', free: false },
  'requirements.advanced': { label: 'Advanced product planning & quote requests', free: false },
  'page.priority_listing': { label: 'Priority position in directories', free: false },
  'support.priority': { label: 'Priority support', free: false },
};
const FREE_FEATURES = Object.keys(FEATURES).filter(key => FEATURES[key].free);
const FREE_LIMITS = { selectedProducts: 25, requirements: 10, offers: 3 };

const planActive = institute => institute.plan?.code && institute.plan.code !== 'free'
  && (!institute.plan.endsAt || new Date(institute.plan.endsAt) > new Date());

// Resolves the effective features and limits for one institute.
async function resolveAccess(institute) {
  let plan = null;
  if (planActive(institute)) plan = await Plan.findOne({ code: institute.plan.code }).lean();
  const freePlan = await Plan.findOne({ code: 'free' }).lean();
  const set = new Set(FREE_FEATURES);
  for (const key of plan?.features || []) if (FEATURES[key]) set.add(key);
  for (const key of institute.featureOverrides?.grant || []) if (FEATURES[key]) set.add(key);
  for (const key of institute.featureOverrides?.revoke || []) if (!FEATURES[key]?.free) set.delete(key);
  const baseLimits = { ...FREE_LIMITS, ...(freePlan?.limits || {}) };
  const limits = plan ? { ...baseLimits, ...Object.fromEntries(Object.entries(plan.limits || {}).map(([key, value]) => [key, Math.max(value, baseLimits[key] || 0)])) } : baseLimits;
  return {
    plan: plan ? { code: plan.code, name: plan.name, endsAt: institute.plan.endsAt, isTrial: institute.plan.isTrial } : { code: 'free', name: freePlan?.name || 'Free' },
    features: [...set],
    limits,
    adDiscountPct: plan?.adBenefits?.discountPct || 0,
  };
}

function requireFeature(key) {
  return async (req, res, next) => {
    try {
      req.access = req.access || await resolveAccess(req.institute);
      if (req.access.features.includes(key)) return next();
      return res.status(403).json({ message: `${FEATURES[key]?.label || key} is a premium feature. Upgrade your membership to use it.`, code: 'feature_locked', feature: key });
    } catch (error) { return next(error); }
  };
}

module.exports = { FEATURES, FREE_FEATURES, FREE_LIMITS, resolveAccess, requireFeature };
