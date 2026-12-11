const { AdService, AdCampaign, Plan, Subscription } = require('../models/commerce');
const Institute = require('../models/Institute');
const { WalletTransaction } = require('../models/money');
const wallet = require('./wallet');
const { getSettings, spendingAllowed } = require('./settings');
const { resolveAccess } = require('./features');
const { fail, addDays, str } = require('./util');
const { audit } = require('./audit');
const { notify } = require('./notify');

const LIVE_STATES = ['pending_approval', 'scheduled', 'active', 'paused'];
const startOfDay = date => { const value = new Date(date); value.setHours(0, 0, 0, 0); return value; };

// ---------- Advertising ----------

// Price is always computed here from the admin-defined service; the client
// only chooses a service, a start date and (for per-day services) a length.
async function quoteCampaign(institute, { serviceId, days, startAt }) {
  const service = await AdService.findById(serviceId).lean();
  if (!service || service.status !== 'active') fail(404, 'This advertising service is not available');
  const length = service.billingModel === 'fixed' ? service.durationDays : Number(days);
  if (!Number.isInteger(length) || length < service.minDays || length > service.maxDays) fail(400, `Choose between ${service.minDays} and ${service.maxDays} days`);
  const start = startOfDay(startAt ? new Date(startAt) : new Date());
  if (Number.isNaN(start.getTime())) fail(400, 'Invalid start date');
  if (start < startOfDay(new Date())) fail(400, 'Start date cannot be in the past');
  if (start > addDays(new Date(), 180)) fail(400, 'Start date must be within 180 days');
  const end = addDays(start, length);
  const listPrice = service.billingModel === 'per_day' ? service.price * length : service.price;
  const access = await resolveAccess(institute);
  const discountPct = Math.min(100, Math.max(0, access.adDiscountPct || 0));
  const amount = Math.round(listPrice * (100 - discountPct) / 100);
  let slotsLeft = null;
  if (service.slots > 0) {
    const overlapping = await AdCampaign.countDocuments({ service: service._id, status: { $in: LIVE_STATES }, startAt: { $lt: end }, endAt: { $gt: start } });
    slotsLeft = Math.max(0, service.slots - overlapping);
  }
  return { service, days: length, startAt: start, endAt: end, listPrice, discountPct, amount, slotsLeft };
}

async function purchaseCampaign(institute, body, idempotencyKey) {
  if (institute.status !== 'approved') fail(409, 'Your institute must be approved before buying advertising');
  const key = str(idempotencyKey, 80);
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(key)) fail(400, 'Missing or invalid Idempotency-Key header');
  const chargeKey = `ad:${institute._id}:${key}`;
  const previous = await WalletTransaction.findOne({ idempotencyKey: chargeKey }).lean();
  if (previous) {
    const existing = await AdCampaign.findOne({ chargeTxn: previous._id });
    if (existing) return { campaign: existing, replayed: true };
  }
  const settings = await getSettings({ fresh: true });
  const spend = spendingAllowed(settings);
  if (!spend.allowed) fail(409, 'Paid advertising is not open yet. Your free listing stays active.', 'monetization_off');
  const quote = await quoteCampaign(institute, body);
  if (quote.slotsLeft === 0) fail(409, 'No placements are free for those dates. Try another start date.', 'no_slots');
  const creative = { headline: str(body.headline, 90), targetCategory: str(body.targetCategory, 80).toLowerCase() };
  if (quote.service.placement === 'category_page' && !creative.targetCategory) fail(400, 'Choose the category page to advertise on');

  let txn = null;
  if (quote.amount > 0) {
    ({ txn } = await wallet.post({
      institute: institute._id, type: 'ad_purchase', amount: quote.amount, mode: spend.mode, idempotencyKey: chargeKey,
      description: `${quote.service.name} · ${quote.days} days`, reference: { kind: 'AdService', id: String(quote.service._id) },
      actor: { kind: 'institute', id: String(institute._id), label: institute.email },
    }));
    if (txn.status !== 'posted') fail(402, 'Payment from wallet failed', 'charge_failed');
  }
  const campaign = await AdCampaign.create({
    institute: institute._id, service: quote.service._id, placement: quote.service.placement,
    status: quote.service.requiresApproval ? 'pending_approval' : 'scheduled',
    startAt: quote.startAt, endAt: quote.endAt, days: quote.days, amount: quote.amount, mode: spend.mode,
    chargeTxn: txn?._id, creative,
  });
  await audit({ kind: 'institute', id: String(institute._id), label: institute.email }, 'ad.campaign_purchased', { entity: { kind: 'AdCampaign', id: String(campaign._id) }, institute: institute._id, details: { amount: quote.amount, service: quote.service.code, mode: spend.mode } });
  await notify({ audience: 'admin', type: 'ad.pending', title: 'New advertising campaign', body: `${institute.name} bought "${quote.service.name}" (${quote.days} days).`, link: '/admin/network/campaigns' });
  return { campaign, replayed: false };
}

async function refundCampaign(campaign, amount, actor, reason) {
  if (!campaign.chargeTxn || !campaign.amount) return null;
  const alreadyRefunded = campaign.refundTxn ? (await WalletTransaction.findById(campaign.refundTxn).lean())?.amount || 0 : 0;
  const value = Math.min(amount ?? campaign.amount, campaign.amount - alreadyRefunded);
  if (!Number.isInteger(value) || value <= 0) fail(400, 'Nothing left to refund');
  const { txn } = await wallet.post({
    institute: campaign.institute, type: 'refund', amount: value, mode: campaign.mode,
    idempotencyKey: `refund:campaign:${campaign._id}`, description: `Refund · ${reason}`,
    reference: { kind: 'AdCampaign', id: String(campaign._id) }, actor,
  });
  campaign.refundTxn = txn._id;
  return txn;
}

// Admin decisions. Rejection refunds in full automatically.
async function reviewCampaign(campaignId, action, admin, note = '') {
  const campaign = await AdCampaign.findById(campaignId);
  if (!campaign) fail(404, 'Campaign not found');
  const actor = { kind: 'admin', id: String(admin._id), label: admin.email };
  const transitions = {
    approve: [['pending_approval'], () => (campaign.startAt <= new Date() ? 'active' : 'scheduled')],
    reject: [['pending_approval'], () => 'rejected'],
    pause: [['active', 'scheduled'], () => 'paused'],
    resume: [['paused'], () => (campaign.endAt < new Date() ? 'completed' : campaign.startAt <= new Date() ? 'active' : 'scheduled')],
    cancel: [['pending_approval', 'scheduled', 'active', 'paused'], () => 'cancelled'],
  };
  const rule = transitions[action];
  if (!rule) fail(400, 'Unknown action');
  if (!rule[0].includes(campaign.status)) fail(409, `Cannot ${action} a ${campaign.status.replace('_', ' ')} campaign`);
  const from = campaign.status;
  campaign.status = rule[1]();
  campaign.reviewNote = str(note, 500);
  campaign.reviewedBy = admin._id;
  if (action === 'reject') await refundCampaign(campaign, undefined, actor, 'campaign not approved');
  await campaign.save();
  await audit(actor, `ad.campaign_${action}`, { entity: { kind: 'AdCampaign', id: String(campaign._id) }, institute: campaign.institute, details: { from, to: campaign.status, note } });
  const institute = await Institute.findById(campaign.institute).lean();
  await notify({ institute: campaign.institute, type: `ad.${action}`, title: `Advertising campaign ${campaign.status.replace('_', ' ')}`, body: note || `Your campaign is now ${campaign.status.replace('_', ' ')}.${action === 'reject' ? ' The full amount was refunded to your wallet.' : ''}`, link: '/institute-dashboard?tab=ads', emailTo: institute?.email });
  return campaign;
}

// Institute can cancel before the campaign starts, for a full refund.
async function cancelOwnCampaign(institute, campaignId) {
  const campaign = await AdCampaign.findOne({ _id: campaignId, institute: institute._id });
  if (!campaign) fail(404, 'Campaign not found');
  if (!['pending_approval', 'scheduled'].includes(campaign.status) || campaign.startAt <= new Date()) fail(409, 'Only campaigns that have not started can be cancelled. Contact support for help.');
  const actor = { kind: 'institute', id: String(institute._id), label: institute.email };
  campaign.status = 'cancelled';
  await refundCampaign(campaign, undefined, actor, 'cancelled before start');
  await campaign.save();
  await audit(actor, 'ad.campaign_cancelled', { entity: { kind: 'AdCampaign', id: String(campaign._id) }, institute: institute._id });
  return campaign;
}

// Date-driven status changes. Runs from the scheduler and before ad serving.
async function refreshCampaignStatuses(now = new Date()) {
  const started = await AdCampaign.updateMany({ status: 'scheduled', startAt: { $lte: now }, endAt: { $gt: now } }, { $set: { status: 'active' } });
  const ended = await AdCampaign.updateMany({ status: { $in: ['scheduled', 'active'] }, endAt: { $lte: now } }, { $set: { status: 'completed' } });
  return { started: started.modifiedCount, ended: ended.modifiedCount };
}

async function servingCampaigns(placement, { category, limit = 6 } = {}) {
  const now = new Date();
  const filter = { placement, status: { $in: ['scheduled', 'active'] }, startAt: { $lte: now }, endAt: { $gt: now } };
  if (placement === 'category_page' && category) filter['creative.targetCategory'] = String(category).toLowerCase();
  const campaigns = await AdCampaign.find(filter).sort({ startAt: 1 }).limit(50)
    .populate({ path: 'institute', select: 'name slug logo city type status directoryVisible', match: { status: 'approved' } }).lean();
  const usable = campaigns.filter(item => item.institute);
  // Fair rotation among concurrent campaigns: shuffle per request.
  for (let i = usable.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [usable[i], usable[j]] = [usable[j], usable[i]]; }
  return usable.slice(0, limit);
}

// ---------- Memberships ----------

async function applySubscription(institute, plan, { source, days, discountPct = 0, amount = 0, mode = 'none', chargeTxn, note = '', markPaid = false }) {
  const now = new Date();
  await Subscription.updateMany({ institute: institute._id, status: 'active' }, { $set: { status: 'cancelled', note: 'replaced' } });
  const subscription = await Subscription.create({
    institute: institute._id, plan: plan._id, planCode: plan.code, status: 'active', source,
    startAt: now, endAt: addDays(now, days), listPrice: plan.monthlyPrice, discountPct, amount, mode, chargeTxn, note,
  });
  await Institute.updateOne({ _id: institute._id }, { $set: {
    plan: { code: plan.code, subscription: subscription._id, endsAt: subscription.endAt, isTrial: source === 'trial' },
    listingPriority: (plan.features || []).includes('page.priority_listing') ? 1 : 0,
    // Only real (live) money or an admin-confirmed offline payment counts as "paid".
    paidStatus: plan.code === 'free' ? 'free' : (source === 'wallet' && mode === 'live') || (source === 'admin' && markPaid) ? 'paid' : 'trial',
  } });
  return subscription;
}

// Plan price for one period: monthlyPrice pro-rated to the plan duration.
const periodPrice = plan => Math.round(plan.monthlyPrice * plan.durationDays / 30);

async function purchasePlan(institute, planCode, idempotencyKey) {
  const plan = await Plan.findOne({ code: String(planCode || '').toLowerCase(), status: 'active' });
  if (!plan || plan.code === 'free') fail(404, 'Plan not available');
  const key = str(idempotencyKey, 80);
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(key)) fail(400, 'Missing or invalid Idempotency-Key header');
  const chargeKey = `plan:${institute._id}:${key}`;
  const previous = await WalletTransaction.findOne({ idempotencyKey: chargeKey }).lean();
  if (previous) {
    const subscription = await Subscription.findOne({ chargeTxn: previous._id });
    if (subscription) return { subscription, replayed: true };
  }
  const settings = await getSettings({ fresh: true });
  const spend = spendingAllowed(settings);
  if (!spend.allowed) fail(409, 'Paid memberships are not open yet.', 'monetization_off');
  const discountPct = institute.foundingPartner ? plan.foundingDiscountPct : 0;
  const amount = Math.round(periodPrice(plan) * (100 - discountPct) / 100);
  let txn = null;
  if (amount > 0) {
    ({ txn } = await wallet.post({
      institute: institute._id, type: 'membership_purchase', amount, mode: spend.mode, idempotencyKey: chargeKey,
      description: `${plan.name} membership · ${plan.durationDays} days`, reference: { kind: 'Plan', id: String(plan._id) },
      actor: { kind: 'institute', id: String(institute._id), label: institute.email },
    }));
    if (txn.status !== 'posted') fail(402, 'Payment from wallet failed', 'charge_failed');
  }
  const subscription = await applySubscription(institute, plan, { source: 'wallet', days: plan.durationDays, discountPct, amount, mode: spend.mode, chargeTxn: txn?._id });
  await audit({ kind: 'institute', id: String(institute._id), label: institute.email }, 'membership.purchased', { entity: { kind: 'Subscription', id: String(subscription._id) }, institute: institute._id, details: { plan: plan.code, amount, mode: spend.mode } });
  return { subscription, replayed: false };
}

async function startTrial(institute, planCode) {
  const plan = await Plan.findOne({ code: String(planCode || '').toLowerCase(), status: 'active' });
  if (!plan || !plan.trialDays) fail(404, 'No trial is available for this plan');
  const used = await Subscription.exists({ institute: institute._id, plan: plan._id, source: 'trial' });
  if (used) fail(409, 'You have already used the trial for this plan');
  if (institute.plan?.code && institute.plan.code !== 'free' && institute.plan.endsAt > new Date()) fail(409, 'You already have an active membership');
  const subscription = await applySubscription(institute, plan, { source: 'trial', days: plan.trialDays, note: 'free trial' });
  await audit({ kind: 'institute', id: String(institute._id), label: institute.email }, 'membership.trial_started', { institute: institute._id, details: { plan: plan.code } });
  return subscription;
}

// No auto-renewal and no automatic charges: expired plans fall back to Free.
async function expireSubscriptions(now = new Date()) {
  const due = await Subscription.find({ status: 'active', endAt: { $lte: now } }).limit(500);
  for (const subscription of due) {
    subscription.status = 'expired';
    await subscription.save();
    const stillCurrent = await Institute.findOne({ _id: subscription.institute, 'plan.subscription': subscription._id });
    if (stillCurrent) {
      await Institute.updateOne({ _id: subscription.institute }, { $set: { plan: { code: 'free' }, listingPriority: 0, paidStatus: subscription.source === 'trial' ? 'free' : 'lapsed' } });
      await notify({ institute: subscription.institute, type: 'membership.expired', title: 'Your membership has ended', body: `Your ${subscription.planCode} membership ended. Your public page and free features stay active. You can renew any time from your dashboard.`, link: '/institute-dashboard?tab=membership', dedupeKey: `plan-expired:${subscription._id}`, emailTo: stillCurrent.email });
    }
  }
  return due.length;
}

module.exports = {
  quoteCampaign, purchaseCampaign, reviewCampaign, cancelOwnCampaign, refundCampaign, refreshCampaignStatuses, servingCampaigns,
  applySubscription, purchasePlan, startTrial, expireSubscriptions, periodPrice, LIVE_STATES,
};
