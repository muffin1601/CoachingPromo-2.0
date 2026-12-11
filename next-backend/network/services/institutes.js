const crypto = require('node:crypto');
const Institute = require('../models/Institute');
const { INSTITUTE_TYPES } = require('../models/Institute');
const { getSettings } = require('./settings');
const { str, normalizePhone, isEmail, safeUrl, slugify, escapeRegex, addDays, fail, int } = require('./util');
const { notify } = require('./notify');
const { publicPageUrl } = require('./media');

const TYPE_LABELS = {
  'coaching-institute': 'Coaching Institute', school: 'School', college: 'College / University',
  'training-centre': 'Training Centre', 'tuition-centre': 'Tuition Centre', 'skill-centre': 'Skill Development Centre', other: 'Educational Institute',
};

// Validates and normalises profile fields. `partial` is used for edits.
function profileInput(body, { partial = false } = {}) {
  const out = {};
  const required = (key, value, message) => { if (!partial && !value) fail(400, message); if (value || !partial) out[key] = value; };
  if (!partial || body.name !== undefined) required('name', str(body.name, 140), 'Institute name is required');
  if (!partial || body.ownerName !== undefined) required('ownerName', str(body.ownerName, 100), 'Owner name is required');
  if (!partial || body.phone !== undefined) {
    const phone = normalizePhone(body.phone);
    if (!phone) fail(400, 'Enter a valid 10-digit mobile number');
    out.phone = phone;
  }
  if (body.whatsapp !== undefined) {
    if (body.whatsapp && !normalizePhone(body.whatsapp)) fail(400, 'Enter a valid WhatsApp number');
    out.whatsapp = body.whatsapp ? normalizePhone(body.whatsapp) : '';
  }
  if (!partial || body.city !== undefined) { required('city', str(body.city, 80), 'City is required'); if (out.city) out.citySlug = slugify(out.city); }
  if (!partial || body.state !== undefined) required('state', str(body.state, 80), 'State is required');
  if (!partial || body.address !== undefined) required('address', str(body.address, 400), 'Address is required');
  if (body.pincode !== undefined) {
    const pin = str(body.pincode, 10);
    if (pin && !/^\d{6}$/.test(pin)) fail(400, 'Enter a valid 6-digit PIN code');
    out.pincode = pin;
  }
  if (body.description !== undefined) out.description = str(body.description, 3000);
  if (body.type !== undefined) out.type = INSTITUTE_TYPES.includes(body.type) ? body.type : 'other';
  if (body.exams !== undefined) {
    const list = Array.isArray(body.exams) ? body.exams : String(body.exams).split(',');
    out.exams = [...new Set(list.map(value => str(String(value), 40)).filter(Boolean))].slice(0, 12);
  }
  if (body.website !== undefined) out.website = safeUrl(body.website);
  if (body.social && typeof body.social === 'object') {
    for (const key of ['facebook', 'instagram', 'youtube', 'linkedin', 'x']) if (body.social[key] !== undefined) out[`social.${key}`] = safeUrl(body.social[key]);
  }
  if (body.established !== undefined) out.established = int(body.established, { min: 1800, max: new Date().getFullYear(), fallback: undefined });
  return out;
}

async function uniqueSlug(name, city, excludeId) {
  const base = slugify(`${name}-${city}`);
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const candidate = attempt === 0 ? base : `${base}-${attempt + 1}`;
    const clash = await Institute.exists({ slug: candidate, ...(excludeId ? { _id: { $ne: excludeId } } : {}) });
    if (!clash) return candidate;
  }
  return `${base}-${crypto.randomBytes(3).toString('hex')}`;
}

async function uniqueReferralCode() {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = `CP${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    if (!(await Institute.exists({ referralCode: code }))) return code;
  }
  return `CP${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
}

// Likely duplicates (same name in the same city) are flagged for the admin
// rather than rejected, since branches of one brand can be legitimate.
async function findPossibleDuplicates(name, citySlug, excludeId) {
  const pattern = new RegExp(`^${escapeRegex(name.trim())}$`, 'i');
  const rows = await Institute.find({ name: pattern, citySlug, ...(excludeId ? { _id: { $ne: excludeId } } : {}) }).select('_id').limit(5).lean();
  return rows.map(row => row._id);
}

// Approval fixes the free promotional window for this institute.
async function approve(institute, admin, { promoDays } = {}) {
  const settings = await getSettings({ fresh: true });
  const days = Number.isInteger(promoDays) ? promoDays : settings.promoDays;
  const now = new Date();
  institute.status = 'approved';
  institute.statusReason = '';
  institute.approvedAt = institute.approvedAt || now;
  if (admin) institute.approvedBy = admin._id;
  if (!institute.promo?.startAt) institute.promo = { startAt: now, endAt: addDays(now, days), notified: [] };
  await institute.save();
  await notify({
    institute: institute._id, type: 'institute.approved', title: 'Your institute page is live',
    body: `Congratulations! ${institute.name} is now listed on CoachingPromo. Share your page with students and parents: ${publicPageUrl(institute.slug)}`,
    link: '/institute-dashboard?tab=share', dedupeKey: `approved:${institute._id}`, emailTo: institute.email,
  });
  return institute;
}

function publicView(institute, { includeContact = true } = {}) {
  const promoActive = institute.promo?.endAt && new Date(institute.promo.endAt) > new Date();
  return {
    _id: institute._id, name: institute.name, slug: institute.slug, type: institute.type, typeLabel: TYPE_LABELS[institute.type] || 'Educational Institute',
    exams: institute.exams || [], ownerName: institute.ownerName, city: institute.city, citySlug: institute.citySlug, state: institute.state,
    address: institute.address, pincode: institute.pincode, description: institute.description, logo: institute.logo, cover: institute.cover,
    website: institute.website, social: institute.social, established: institute.established,
    ...(includeContact ? { phone: institute.phone, whatsapp: institute.whatsapp, email: institute.email } : {}),
    partnerBadge: institute.partnerBadge !== false, foundingPartner: Boolean(institute.foundingPartner),
    featured: Boolean(institute.homepage?.featuredUntil && new Date(institute.homepage.featuredUntil) > new Date()),
    promoActive: Boolean(promoActive),
    offers: (institute.offers || []).filter(offer => offer.active && (!offer.validUntil || new Date(offer.validUntil) >= new Date())).map(({ _id, title, description, validUntil }) => ({ _id, title, description, validUntil })),
    approvedAt: institute.approvedAt, updatedAt: institute.updatedAt,
  };
}

// Education Partners on the homepage: admin-pinned first (in admin order),
// then active featured placements, then a daily rotation through every other
// eligible institute, so each partner gets fair exposure.
async function homepagePartners({ slots, featuredCampaignInstitutes = [] }) {
  const base = { status: 'approved', directoryVisible: { $ne: false } };
  const fields = 'name slug logo city citySlug type homepage partnerBadge foundingPartner';
  const pinned = await Institute.find({ ...base, 'homepage.pinned': true }).sort({ 'homepage.order': 1, approvedAt: 1 }).limit(slots).select(fields).lean();
  const seen = new Set(pinned.map(item => String(item._id)));
  const list = [...pinned.map(item => ({ ...item, placement: 'pinned' }))];
  const featured = await Institute.find({ ...base, 'homepage.featuredUntil': { $gt: new Date() } }).sort({ 'homepage.order': 1 }).limit(slots).select(fields).lean();
  for (const item of [...featuredCampaignInstitutes, ...featured]) {
    if (list.length >= slots) break;
    if (!seen.has(String(item._id))) { seen.add(String(item._id)); list.push({ ...item, placement: 'featured' }); }
  }
  if (list.length < slots) {
    const poolFilter = { ...base, 'homepage.listed': { $ne: false }, _id: { $nin: [...seen] } };
    const poolSize = await Institute.countDocuments(poolFilter);
    if (poolSize) {
      const need = Math.min(slots - list.length, poolSize);
      const dayIndex = Math.floor(Date.now() / 86400000);
      const offset = (dayIndex * need) % poolSize;
      let rotation = await Institute.find(poolFilter).sort({ approvedAt: 1, _id: 1 }).skip(offset).limit(need).select(fields).lean();
      if (rotation.length < need) rotation = rotation.concat(await Institute.find(poolFilter).sort({ approvedAt: 1, _id: 1 }).limit(need - rotation.length).select(fields).lean());
      for (const item of rotation) list.push({ ...item, placement: 'rotation' });
    }
  }
  return list.slice(0, slots).map(item => ({
    _id: item._id, name: item.name, slug: item.slug, logo: item.logo, city: item.city, type: item.type,
    typeLabel: TYPE_LABELS[item.type], placement: item.placement, foundingPartner: Boolean(item.foundingPartner),
  }));
}

module.exports = { TYPE_LABELS, profileInput, uniqueSlug, uniqueReferralCode, findPossibleDuplicates, approve, publicView, homepagePartners, isEmail };
