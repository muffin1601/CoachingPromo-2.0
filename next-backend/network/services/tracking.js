const mongoose = require('mongoose');
const Institute = require('../models/Institute');
const { InstituteDailyStat } = require('../models/engagement');
const { AdCampaign } = require('../models/commerce');
const { istDay } = require('./util');

// Traffic sources an institute's shared link can carry (?ref=...). Anything
// else is bucketed as "other" so the collection cannot be flooded with keys.
const SOURCES = ['direct', 'qr', 'whatsapp', 'facebook', 'instagram', 'x', 'linkedin', 'email', 'copy', 'badge', 'homepage', 'directory', 'search', 'ad', 'referral', 'other'];
const normalizeSource = value => {
  const text = String(value || '').toLowerCase().trim();
  if (!text) return 'direct';
  return SOURCES.includes(text) ? text : 'other';
};

const EVENT_FIELDS = {
  view: 'views', enquiry: 'enquiries', share: 'shares', qr_download: 'qrDownloads',
  site_click: 'siteClicks', hp_impression: 'homepageImpressions', hp_click: 'homepageClicks',
};
const COUNTER_FIELDS = { view: 'counters.pageViews', enquiry: 'counters.enquiries', site_click: 'counters.siteClicks' };

async function record(instituteId, event, source, amount = 1) {
  const field = EVENT_FIELDS[event];
  if (!field) return;
  await InstituteDailyStat.updateOne(
    { institute: instituteId, day: istDay(), source: normalizeSource(source) },
    { $inc: { [field]: amount } }, { upsert: true },
  );
  if (COUNTER_FIELDS[event]) await Institute.updateOne({ _id: instituteId }, { $inc: { [COUNTER_FIELDS[event]]: amount } });
}

// Homepage impressions arrive as one batch per page view.
async function recordHomepageImpressions(ids) {
  const valid = [...new Set(ids.filter(id => mongoose.isValidObjectId(id)).map(String))].slice(0, 48);
  if (!valid.length) return 0;
  const day = istDay();
  await InstituteDailyStat.bulkWrite(valid.map(id => ({ updateOne: { filter: { institute: id, day, source: 'homepage' }, update: { $inc: { homepageImpressions: 1 } }, upsert: true } })));
  return valid.length;
}

async function recordAd(campaignIds, kind) {
  const valid = [...new Set(campaignIds.filter(id => mongoose.isValidObjectId(id)).map(String))].slice(0, 24);
  if (!valid.length) return 0;
  await AdCampaign.updateMany({ _id: { $in: valid }, status: { $in: ['active', 'scheduled'] } }, { $inc: { [kind === 'click' ? 'clicks' : 'impressions']: 1 } });
  return valid.length;
}

// Daily series + source breakdown for one institute (or all, for admin).
async function summary({ institute, fromDay, toDay }) {
  const match = { day: { $gte: fromDay, $lte: toDay }, ...(institute ? { institute: new mongoose.Types.ObjectId(String(institute)) } : {}) };
  const sums = Object.fromEntries(Object.values(EVENT_FIELDS).map(field => [field, { $sum: `$${field}` }]));
  const [daily, sources, totals] = await Promise.all([
    InstituteDailyStat.aggregate([{ $match: match }, { $group: { _id: '$day', ...sums } }, { $sort: { _id: 1 } }]),
    InstituteDailyStat.aggregate([{ $match: match }, { $group: { _id: '$source', ...sums } }, { $sort: { views: -1 } }]),
    InstituteDailyStat.aggregate([{ $match: match }, { $group: { _id: null, ...sums } }]),
  ]);
  const empty = Object.fromEntries(Object.values(EVENT_FIELDS).map(field => [field, 0]));
  return {
    totals: { ...empty, ...(totals[0] || {}), _id: undefined },
    daily: daily.map(row => ({ day: row._id, ...row, _id: undefined })),
    sources: sources.map(row => ({ source: row._id, ...row, _id: undefined })),
  };
}

module.exports = { SOURCES, normalizeSource, EVENT_FIELDS, record, recordHomepageImpressions, recordAd, summary };
