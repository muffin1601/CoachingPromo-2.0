const Institute = require('./models/Institute');
const { getSettings } = require('./services/settings');
const { notify } = require('./services/notify');
const { addDays } = require('./services/util');

// Scheduled housekeeping. Every task is idempotent, so running it twice (or on
// two servers) is harmless. Nothing here ever charges an institute.

async function promoReminders(now = new Date()) {
  const settings = await getSettings({ fresh: true });
  const reminderDays = [...(settings.reminderDays || [])].sort((a, b) => a - b);
  if (!reminderDays.length) return 0;
  const horizon = addDays(now, Math.max(...reminderDays));
  const due = await Institute.find({ status: 'approved', 'promo.endAt': { $gt: now, $lte: horizon } }).select('name email promo').limit(5000);
  let sent = 0;
  for (const institute of due) {
    const daysLeft = Math.ceil((institute.promo.endAt - now) / 86400000);
    const threshold = reminderDays.find(days => daysLeft <= days); // tightest reminder that applies
    if (!threshold || (institute.promo.notified || []).includes(threshold)) continue;
    await notify({
      institute: institute._id, type: 'promo.ending',
      title: `Your free promotion ends in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`,
      body: `Your free CoachingPromo promotional period ends on ${institute.promo.endAt.toDateString()}. Your public page and directory listing stay free and online after that. If you would like extra visibility — featured homepage placement, category advertising or premium analytics — you can explore the optional paid services from your dashboard. Nothing is charged automatically.`,
      link: '/institute-dashboard?tab=membership', dedupeKey: `promo-end:${institute._id}:${threshold}`, emailTo: institute.email,
    });
    await Institute.updateOne({ _id: institute._id }, { $addToSet: { 'promo.notified': threshold } });
    sent += 1;
  }
  // Day-after notice: the free period has ended, the free listing remains.
  const ended = await Institute.find({ status: 'approved', 'promo.endAt': { $lte: now, $gt: addDays(now, -3) }, 'promo.notified': { $ne: 0 } }).select('name email').limit(5000);
  for (const institute of ended) {
    await notify({
      institute: institute._id, type: 'promo.ended', title: 'Your free promotional period has ended',
      body: 'Your institute page, QR code, enquiries and directory listing remain free and online. Optional paid services are available whenever you want more visibility.',
      link: '/institute-dashboard?tab=membership', dedupeKey: `promo-ended:${institute._id}`, emailTo: institute.email,
    });
    await Institute.updateOne({ _id: institute._id }, { $addToSet: { 'promo.notified': 0 } });
    sent += 1;
  }
  return sent;
}

async function runJobs() {
  const { refreshCampaignStatuses, expireSubscriptions } = require('./services/commerce');
  const { recoverPending } = require('./services/wallet');
  const result = {};
  for (const [name, task] of [['promoReminders', promoReminders], ['campaigns', refreshCampaignStatuses], ['subscriptions', expireSubscriptions], ['ledgerRecovery', recoverPending]]) {
    try { result[name] = await task(); } catch (error) { result[name] = { error: error.message }; console.error(`[network job] ${name} failed:`, error.message); }
  }
  return result;
}

function startScheduler({ intervalMs = 60 * 60 * 1000 } = {}) {
  const tick = () => runJobs().catch(() => {});
  const first = setTimeout(tick, 30000);
  const timer = setInterval(tick, intervalMs);
  first.unref?.(); timer.unref?.();
  return () => { clearTimeout(first); clearInterval(timer); };
}

module.exports = { runJobs, startScheduler, promoReminders };
