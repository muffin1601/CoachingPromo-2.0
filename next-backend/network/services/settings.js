const { NetworkSetting } = require('../models/engagement');

// Platform switches, cached briefly. Money switches fail closed: "live" wallet
// mode only takes effect when the server environment also approves it.
let cache = null;
let cachedAt = 0;
const TTL = 15000;

const liveApprovedByEnv = () => process.env.WALLET_LIVE_APPROVED === 'true';

async function getSettings({ fresh = false } = {}) {
  if (!fresh && cache && Date.now() - cachedAt < TTL) return cache;
  const doc = await NetworkSetting.findOneAndUpdate(
    { key: 'network' }, { $setOnInsert: { key: 'network' } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  ).lean();
  cache = doc; cachedAt = Date.now();
  return doc;
}
const clearSettingsCache = () => { cache = null; };

// The mode wallet operations actually run in right now.
function effectiveWalletMode(settings) {
  if (settings.walletMode === 'live') return liveApprovedByEnv() ? 'live' : 'disabled';
  return settings.walletMode === 'test' ? 'test' : 'disabled';
}

// Spending wallet credit on ads/memberships. Test mode always uses test credit;
// live spending additionally requires the monetisation launch switch.
function spendingAllowed(settings) {
  const mode = effectiveWalletMode(settings);
  if (mode === 'test') return { allowed: true, mode };
  if (mode === 'live' && settings.monetizationEnabled) return { allowed: true, mode };
  return { allowed: false, mode };
}

function publicSettings(settings) {
  const mode = effectiveWalletMode(settings);
  return {
    promoDays: settings.promoDays,
    instituteDiscountPct: settings.instituteDiscountPct ?? 20,
    registrationOpen: settings.registrationOpen,
    walletMode: mode,
    walletModeConfigured: settings.walletMode,
    liveApprovedByEnv: liveApprovedByEnv(),
    monetizationEnabled: Boolean(settings.monetizationEnabled),
    spendingAllowed: spendingAllowed(settings).allowed,
    minRecharge: settings.minRecharge,
    maxRecharge: settings.maxRecharge,
  };
}

module.exports = { getSettings, clearSettingsCache, effectiveWalletMode, spendingAllowed, publicSettings, liveApprovedByEnv };
