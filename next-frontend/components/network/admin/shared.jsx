"use client";
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { AlertCircle, Download, RefreshCw } from 'lucide-react';
import adminHttp from '@/react-source/components/Dashboard/adminHttp';

const BASE = '/api/network/admin';

export async function adminApi(path, { method = 'GET', body, headers } = {}) {
  try {
    const response = await adminHttp.request({ url: `${BASE}${path}`, method, data: body, headers });
    return response.data;
  } catch (error) {
    throw new Error(error?.response?.data?.message || 'Request failed');
  }
}

export async function adminDownload(path, filename) {
  const response = await adminHttp.get(`${BASE}${path}`, { responseType: 'blob' });
  const url = URL.createObjectURL(response.data);
  const link = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function useAdminData(path) {
  const [state, setState] = useState({ data: null, error: '', loading: true });
  const load = useCallback(() => {
    if (!path) return;
    setState(current => ({ ...current, loading: true }));
    adminApi(path).then(data => setState({ data, error: '', loading: false })).catch(error => setState({ data: null, error: error.message, loading: false }));
  }, [path]);
  useEffect(() => { load(); }, [load]);
  return { ...state, reload: load };
}

export function Loadable({ state, children }) {
  if (state.error) return <div className="admin-alert" role="alert"><AlertCircle size={18} aria-hidden="true" /> {state.error} <button type="button" className="admin-link" onClick={state.reload}>Try again</button></div>;
  if (!state.data) return <p className="admin-muted admin-state">Loading…</p>;
  return children(state.data);
}

export const inr = paise => `₹${(Number(paise || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
export const date = value => (value ? new Date(value).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
export const istToday = (offsetDays = 0) => new Date(Date.now() + 330 * 60000 + offsetDays * 86400000).toISOString().slice(0, 10);

export function DateRange({ value, onChange, extra }) {
  return <div className="nwa-filters">
    <label>From <input type="date" value={value.from} max={value.to} onChange={event => onChange({ ...value, from: event.target.value })} /></label>
    <label>To <input type="date" value={value.to} min={value.from} onChange={event => onChange({ ...value, to: event.target.value })} /></label>
    {[['7d', -6], ['30d', -29], ['90d', -89], ['12m', -364]].map(([label, offset]) => <button key={label} type="button" className="admin-btn admin-btn--ghost admin-btn--sm" onClick={() => onChange({ ...value, from: istToday(offset), to: istToday() })}>{label}</button>)}
    {extra}
  </div>;
}

export function Panel({ title, actions, children }) {
  return <section className="admin-card admin-panel nwa-panel">
    {(title || actions) && <div className="admin-panel__head nwa-panel__head">{title && <h2>{title}</h2>}<div className="nwa-row">{actions}</div></div>}
    {children}
  </section>;
}

export const CsvButton = ({ path, filename }) => <button type="button" className="admin-btn admin-btn--ghost admin-btn--sm" onClick={() => adminDownload(path, filename).catch(() => toast.error('Export failed. Please try again.'))}><Download size={15} aria-hidden="true" /> CSV</button>;
export const RefreshButton = ({ onClick }) => <button type="button" className="admin-btn admin-btn--ghost admin-btn--sm" onClick={onClick} aria-label="Refresh"><RefreshCw size={15} aria-hidden="true" /></button>;

export function Stat({ label, value, hint }) {
  return <div className="admin-card admin-stat nwa-stat"><span className="admin-stat__label">{label}</span><strong className="admin-stat__value">{value}</strong>{hint && <small className="admin-muted">{hint}</small>}</div>;
}

export function Table({ columns, rows, empty = 'Nothing to show yet.', rowKey = row => row._id }) {
  if (!rows?.length) return <p className="admin-empty nwa-empty">{empty}</p>;
  return <div className="admin-table-wrap"><table className="admin-table nwa-table"><thead><tr>{columns.map(([label], index) => <th key={index}>{label}</th>)}</tr></thead>
    <tbody>{rows.map((row, index) => <tr key={rowKey(row) ?? index}>{columns.map(([, render], index) => <td key={index}>{render(row)}</td>)}</tr>)}</tbody></table></div>;
}

export const Badge = ({ value }) => <span className={`nwa-badge nwa-badge--${String(value).replace(/[^a-z_]/gi, '')}`}>{String(value).replace(/_/g, ' ')}</span>;

export const query = params => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== null && value !== '') search.set(key, value);
  const text = search.toString();
  return text ? `?${text}` : '';
};
