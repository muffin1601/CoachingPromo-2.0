// Registered-institute discount for catalogue enquiries.
// Only APPROVED institutes get it, and it applies to the price the public
// pays today: the sale price when there is one, otherwise the regular price.
// The percentage is an admin setting (Network settings, default 20).
const { getSettings } = require("../network/services/settings");

async function offerPct() {
  const settings = await getSettings();
  const pct = Number(settings.instituteDiscountPct ?? 20);
  return Number.isInteger(pct) && pct >= 0 && pct <= 90 ? pct : 0;
}

// What this institute gets right now.
async function discountFor(institute) {
  const offer = await offerPct();
  const eligible = institute?.status === "approved" && offer > 0;
  return { pct: eligible ? offer : 0, offerPct: offer, eligible, instituteStatus: institute?.status || "" };
}

// Public price today: a valid sale price below the regular price wins.
function basePrice(product) {
  const price = Number(product?.price) || 0;
  const sale = Number(product?.salePrice) || 0;
  return sale > 0 && sale < price ? sale : price;
}

const applyDiscount = (amount, pct) => Math.round(Number(amount) * (100 - pct)) / 100;

module.exports = { offerPct, discountFor, basePrice, applyDiscount };
