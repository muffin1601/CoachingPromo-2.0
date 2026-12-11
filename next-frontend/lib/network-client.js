"use client";
// Browser helpers for institute accounts. The institute session is stored
// under its own key so it never mixes with the shop/admin "userInfo" login.
const SESSION_KEY = 'cpInstituteSession';
const BASE = '/api/network';

export function getSession() {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch { return null; }
}
export function setSession(session) { localStorage.setItem(SESSION_KEY, JSON.stringify(session)); }
export function clearSession() { localStorage.removeItem(SESSION_KEY); }

export class ApiError extends Error {
  constructor(status, body) { super(body?.message || 'Something went wrong. Please try again.'); this.status = status; this.code = body?.code; this.body = body; }
}

// fetch wrapper: JSON in/out, institute bearer token, typed errors.
export async function instituteApi(path, { method = 'GET', body, headers = {}, auth = true, raw = false } = {}) {
  const session = auth ? getSession() : null;
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: { ...(isForm || body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(session?.token ? { Authorization: `Bearer ${session.token}` } : {}), ...headers },
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  });
  if (raw && response.ok) return response;
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (response.status === 401 && auth) {
    clearSession();
    if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/institutes/login')) window.location.href = `/institutes/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
  }
  if (!response.ok) throw new ApiError(response.status, data);
  return data;
}

// Downloads an authenticated file (CSV/JSON export) without exposing the token in a URL.
export async function downloadFile(path, filename) {
  const response = await instituteApi(path, { raw: true });
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const newIdempotencyKey = () => (crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`).replace(/[^A-Za-z0-9_-]/g, '');

// Fire-and-forget analytics beacon.
export function track(payload) {
  try {
    const body = JSON.stringify(payload);
    if (navigator.sendBeacon) navigator.sendBeacon(`${BASE}/public/track`, new Blob([body], { type: 'application/json' }));
    else fetch(`${BASE}/public/track`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true });
  } catch { /* analytics must never break the page */ }
}

export const inr = paise => `₹${(Number(paise || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
export const formatDate = value => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};
export const mediaSrc = value => (!value ? null : /^https?:\/\//.test(value) || value.startsWith('/') ? value : `/uploads/${value}`);
