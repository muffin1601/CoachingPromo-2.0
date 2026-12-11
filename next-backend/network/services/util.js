// Small, dependency-free helpers shared by the Institute Network routes.

class HttpError extends Error {
  constructor(status, message, code) { super(message); this.status = status; this.code = code; }
}
const fail = (status, message, code) => { throw new HttpError(status, message, code); };

// Wraps async route handlers so thrown HttpErrors become JSON responses.
const handle = fn => async (req, res, next) => {
  try { await fn(req, res, next); } catch (error) {
    if (error instanceof HttpError) return res.status(error.status).json({ message: error.message, code: error.code });
    if (error?.name === 'ValidationError' || error?.name === 'CastError') return res.status(400).json({ message: 'Invalid input', details: error.message });
    if (error?.code === 11000) return res.status(409).json({ message: 'A record with these details already exists', code: 'duplicate' });
    console.error('[network]', req.method, req.originalUrl, error?.message);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

const str = (value, max = 500) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const bool = value => value === true || value === 'true' || value === 1 || value === '1';
const int = (value, { min = -Infinity, max = Infinity, fallback = undefined } = {}) => {
  const number = Number(value);
  if (!Number.isFinite(number) || !Number.isInteger(number)) return fallback;
  return Math.min(max, Math.max(min, number));
};

// Indian mobile numbers: accept +91 / 0 prefixes and separators, store 10 digits.
function normalizePhone(value) {
  const digits = String(value || '').replace(/\D/g, '').replace(/^(?:91|0)(?=\d{10}$)/, '');
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}
const isEmail = value => typeof value === 'string' && value.length <= 160 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);

// Only http(s) links may be stored; blocks javascript: and data: URLs.
function safeUrl(value) {
  const text = str(value, 300);
  if (!text) return '';
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    return ['http:', 'https:'].includes(url.protocol) && url.hostname.includes('.') ? url.toString() : '';
  } catch { return ''; }
}

function slugify(value) {
  return String(value || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'institute';
}
const escapeRegex = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Business day in India Standard Time, used for daily analytics buckets.
const istDay = (date = new Date()) => new Date(date.getTime() + 330 * 60000).toISOString().slice(0, 10);
const addDays = (date, days) => new Date(new Date(date).getTime() + days * 86400000);

function parseRange(query, defaultDays = 30) {
  const to = query.to ? new Date(`${query.to}T23:59:59.999+05:30`) : new Date();
  const from = query.from ? new Date(`${query.from}T00:00:00+05:30`) : addDays(to, -defaultDays);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) fail(400, 'Invalid date range');
  return { from, to, fromDay: istDay(from), toDay: istDay(to) };
}

const clientIp = req => String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || '';

// CSV that opens cleanly in Excel (UTF-8 BOM) and neutralises formula injection.
function toCsv(rows, columns) {
  const cell = value => {
    let text = value instanceof Date ? value.toISOString() : value == null ? '' : String(value);
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const head = columns.map(([, label]) => cell(label)).join(',');
  const body = rows.map(row => columns.map(([key]) => cell(typeof key === 'function' ? key(row) : row[key])).join(','));
  return `﻿${[head, ...body].join('\r\n')}\r\n`;
}
function sendCsv(res, filename, rows, columns) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename.replace(/[^a-z0-9._-]/gi, '_')}"`);
  res.send(toCsv(rows, columns));
}

const rupees = paise => Math.round(Number(paise || 0)) / 100;
const pagination = (query, max = 100) => {
  const limit = int(query.limit, { min: 1, max, fallback: 25 });
  const page = int(query.page, { min: 1, max: 100000, fallback: 1 });
  return { limit, page, skip: (page - 1) * limit };
};

module.exports = {
  HttpError, fail, handle, str, bool, int, normalizePhone, isEmail, safeUrl, slugify, escapeRegex,
  istDay, addDays, parseRange, clientIp, toCsv, sendCsv, rupees, pagination,
};
