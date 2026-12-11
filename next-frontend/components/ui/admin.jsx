"use client";
// Admin building blocks: panel, toolbar, pagination, thumbnail and toast helpers.
// Styles: styles/ui.css (tables, toolbar, pagination) + styles/admin.css (panel).
import { ImageOff, Search } from 'lucide-react';
import { toast } from 'react-toastify';

export const notify = {
  success: message => toast.success(message, { autoClose: 3000 }),
  error: message => toast.error(message, { autoClose: 6000 }),
};

/** Best-effort readable message from an axios/fetch error. */
export const errorMessage = (error, fallback = 'Something went wrong. Please try again.') =>
  error?.response?.data?.message || error?.message || fallback;

export function AdminPanel({ title, description, actions, children, className = '' }) {
  return <section className={`adm-panel ${className}`}>
    {(title || actions) && <header className="adm-panel__head">
      <div>{title && <h2>{title}</h2>}{description && <p>{description}</p>}</div>
      {actions && <div className="adm-panel__actions">{actions}</div>}
    </header>}
    {children}
  </section>;
}

/** Search input for toolbars. Submits on Enter when wrapped in a form, or filters live via onChange. */
export function SearchInput({ value, onChange, placeholder = 'Search', label = 'Search' }) {
  return <label className="ui-search">
    <span className="ds-sr-only">{label}</span>
    <Search aria-hidden="true" />
    <input type="search" value={value} onChange={event => onChange(event.target.value)} placeholder={placeholder} />
  </label>;
}

/** Compact page list: 1 … 4 5 6 … 20. */
export function Pagination({ page, totalPages, onPage, summary }) {
  if (!totalPages || totalPages < 2) return summary ? <div className="ui-pagination"><span>{summary}</span></div> : null;
  const pages = new Set([1, totalPages, page - 1, page, page + 1]);
  const list = [...pages].filter(p => p >= 1 && p <= totalPages).sort((a, b) => a - b);
  const items = [];
  list.forEach((p, index) => {
    if (index > 0 && p - list[index - 1] > 1) items.push(<span key={`gap-${p}`} className="ui-pagination__gap" aria-hidden="true">…</span>);
    items.push(<button key={p} type="button" onClick={() => onPage(p)} aria-current={p === page ? 'page' : undefined} aria-label={`Page ${p}`}>{p}</button>);
  });
  return <nav className="ui-pagination" aria-label="Pagination">
    <span>{summary || `Page ${page} of ${totalPages}`}</span>
    <div className="ui-pagination__pages">
      <button type="button" onClick={() => onPage(page - 1)} disabled={page <= 1}>Previous</button>
      {items}
      <button type="button" onClick={() => onPage(page + 1)} disabled={page >= totalPages}>Next</button>
    </div>
  </nav>;
}

/** Small square image for table rows, with a neutral placeholder. */
export function Thumb({ src, alt = '' }) {
  if (!src) return <span className="ui-table__thumb ui-table__thumb--empty" aria-hidden="true"><ImageOff /></span>;
  // Some stored URLs use http://; serve them over https to avoid mixed content.
  return <img className="ui-table__thumb" src={String(src).replace(/^http:\/\//, 'https://')} alt={alt} width="44" height="44" loading="lazy" decoding="async" />;
}

/** Loading rows for tables. */
export function SkeletonRows({ columns, rows = 5 }) {
  return Array.from({ length: rows }, (_, row) => <tr key={row} aria-hidden="true">
    {Array.from({ length: columns }, (__, col) => <td key={col}><span className="ui-skeleton" style={{ width: col === 0 ? '70%' : '50%' }} /></td>)}
  </tr>);
}
