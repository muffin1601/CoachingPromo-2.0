"use client";
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart3, CalendarClock, Check, Download, Inbox, Lock, Mail, MessageCircle, Phone, Plus, Search, Trash2 } from 'lucide-react';
import { EmptyState, useConfirm } from '@/components/ui';
import { instituteApi, downloadFile, formatDate } from '@/lib/network-client';
import BarChart, { fillDays } from '../BarChart';
import { Notice, useNotice } from './ProfileTabs';

// ---------- Products ----------

export function ProductsTab({ data, readOnly }) {
  const [catalogue, setCatalogue] = useState(null);
  const [selected, setSelected] = useState(new Map());
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [dirty, setDirty] = useState(false);
  const [notice, wrap] = useNotice();
  const limit = data.access.limits.selectedProducts;

  useEffect(() => {
    Promise.all([fetch('/api/products/all?limit=400').then(res => res.json()), instituteApi('/me/products/selected')]).then(([all, mine]) => {
      setCatalogue((all?.items || []).filter(item => item.isActive !== false && item.category?.slug));
      setSelected(new Map(mine.items.map(item => [String(item.product._id), { quantity: item.quantity, note: item.note, showOnPage: item.showOnPage !== false }])));
    }).catch(() => setCatalogue([]));
  }, []);
  const categories = useMemo(() => [...new Map((catalogue || []).map(item => [item.category.slug, item.category.name])).entries()], [catalogue]);
  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    return (catalogue || []).filter(item => (!category || item.category.slug === category) && (!term || item.name.toLowerCase().includes(term))).slice(0, 120);
  }, [catalogue, query, category]);
  const toggle = id => {
    setSelected(current => {
      const next = new Map(current);
      if (next.has(id)) next.delete(id); else if (next.size < limit) next.set(id, { quantity: 0, note: '', showOnPage: true });
      return next;
    });
    setDirty(true);
  };
  const update = (id, patch) => { setSelected(current => new Map(current).set(id, { ...current.get(id), ...patch })); setDirty(true); };
  const save = () => wrap(async () => {
    await instituteApi('/me/products/selected', { method: 'PUT', body: { items: [...selected].map(([product, value]) => ({ product, ...value, quantity: Number(value.quantity) || 0 })) } });
    setDirty(false);
  }, 'Selection saved');
  const byId = new Map((catalogue || []).map(item => [String(item._id), item]));

  return <section aria-labelledby="pr-title">
    <header className="nw-dash__head nw-row-between"><div><h1 id="pr-title">Products</h1><p className="nw-muted">Choose the branded products your institute uses or plans to order. Selected products can appear on your page. {selected.size}/{limit} selected.</p></div>
      {!readOnly && <button className="ds-btn ds-btn--primary ds-btn--sm" disabled={!dirty} onClick={save}>Save selection</button>}</header>
    <Notice state={notice} />
    {selected.size > 0 && <div className="nw-card"><h2>Your selection</h2><div className="nw-table-wrap"><table className="nw-table"><thead><tr><th>Product</th><th>Planned qty</th><th>Note</th><th>On page</th><th><span className="ds-sr-only">Remove</span></th></tr></thead><tbody>
      {[...selected].map(([id, value]) => <tr key={id}><td>{byId.get(id)?.name || 'Product'}</td>
        <td><input type="number" min="0" className="nw-input-sm" value={value.quantity} disabled={readOnly} onChange={event => update(id, { quantity: event.target.value })} aria-label="Planned quantity" /></td>
        <td><input className="nw-input-sm" value={value.note} maxLength={300} disabled={readOnly} onChange={event => update(id, { note: event.target.value })} aria-label="Note" /></td>
        <td><input type="checkbox" checked={value.showOnPage} disabled={readOnly} onChange={event => update(id, { showOnPage: event.target.checked })} aria-label="Show on page" /></td>
        <td>{!readOnly && <button className="ds-btn ds-btn--ghost ds-btn--sm" onClick={() => toggle(id)} aria-label="Remove"><Trash2 aria-hidden="true" /></button>}</td></tr>)}
    </tbody></table></div></div>}
    <div className="nw-card">
      <div className="nw-toolbar">
        <label className="nw-search"><Search aria-hidden="true" /><span className="ds-sr-only">Search products</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search the catalogue" /></label>
        <select value={category} onChange={event => setCategory(event.target.value)} aria-label="Category"><option value="">All categories</option>{categories.map(([slug, name]) => <option key={slug} value={slug}>{name}</option>)}</select>
      </div>
      {!catalogue ? <p className="nw-muted">Loading catalogue…</p> : <div className="nw-pick-grid">{visible.map(item => {
        const id = String(item._id);
        const isOn = selected.has(id);
        const image = item.images?.find(media => media.type !== 'video')?.url;
        return <button key={id} type="button" className={`nw-pick${isOn ? ' is-on' : ''}`} onClick={() => !readOnly && toggle(id)} aria-pressed={isOn} disabled={readOnly || (!isOn && selected.size >= limit)}>
          <span className="nw-pick__media">{image && <img src={image} alt="" width="120" height="120" loading="lazy" />}{isOn && <Check className="nw-pick__check" aria-hidden="true" />}</span>
          <span className="nw-pick__name">{item.name}</span><small>{item.subcategory?.name || item.category.name}</small>
        </button>;
      })}</div>}
    </div>
  </section>;
}

// ---------- Requirement planner ----------

export function RequirementsTab({ data, readOnly }) {
  const [list, setList] = useState(null);
  const [adding, setAdding] = useState(false);
  const [notice, wrap] = useNotice();
  const load = useCallback(() => instituteApi('/me/requirements').then(setList).catch(() => setList({ items: [] })), []);
  useEffect(() => { load(); }, [load]);
  const add = async event => {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    const ok = await wrap(async () => { await instituteApi('/me/requirements', { method: 'POST', body: { ...form, quantity: Number(form.quantity), budget: Number(form.budget) || 0 } }); await load(); }, 'Added to your plan');
    if (ok) setAdding(false);
  };
  const setStatus = (id, status) => wrap(async () => { await instituteApi(`/me/requirements/${id}`, { method: 'PUT', body: { status } }); await load(); }, status === 'quote-requested' ? 'Quote requested — our team will contact you.' : undefined);
  const [confirm, confirmDialog] = useConfirm();
  const remove = async id => { if (await confirm({ title: 'Remove this requirement?', message: 'It will be taken off your planner. You can add it again later.', confirmLabel: 'Remove' })) wrap(async () => { await instituteApi(`/me/requirements/${id}`, { method: 'DELETE' }); await load(); }); };
  if (!list) return <p className="nw-muted">Loading…</p>;
  const active = list.items.filter(item => item.status !== 'cancelled').length;
  return <section aria-labelledby="rq-title">
    <header className="nw-dash__head nw-row-between"><div><h1 id="rq-title">Requirement planner</h1><p className="nw-muted">Plan what you’ll need for admissions, events and the new session, so nothing is ordered at the last minute. {active}/{list.limit} planned.</p></div>
      {!readOnly && !adding && active < list.limit && <button className="ds-btn ds-btn--primary ds-btn--sm" onClick={() => setAdding(true)}><Plus aria-hidden="true" /> Add requirement</button>}</header>
    {confirmDialog}<Notice state={notice} />
    {adding && <form className="nw-card" onSubmit={add}><div className="nw-form-grid">
      <label className="nw-field nw-span-2"><span>What do you need?</span><input name="title" required maxLength={160} placeholder="e.g. Printed hoodies for JEE batch" /></label>
      <label className="nw-field"><span>Quantity</span><input name="quantity" type="number" min="1" required /></label>
      <label className="nw-field"><span>Needed by</span><input name="neededBy" type="date" required min={new Date().toISOString().slice(0, 10)} /></label>
      <label className="nw-field"><span>Occasion (optional)</span><input name="occasion" maxLength={80} placeholder="Admissions, annual day…" /></label>
      <label className="nw-field"><span>Indicative budget ₹ (optional)</span><input name="budget" type="number" min="0" /></label>
      <label className="nw-field nw-span-2"><span>Notes</span><textarea name="notes" rows={2} maxLength={1000} /></label>
    </div><div className="nw-row"><button className="ds-btn ds-btn--primary ds-btn--sm">Add</button><button type="button" className="ds-btn ds-btn--ghost ds-btn--sm" onClick={() => setAdding(false)}>Cancel</button></div></form>}
    {!list.items.length ? <div className="nw-card"><EmptyState icon={CalendarClock} title="Nothing planned yet" action={!readOnly && !adding && active < list.limit ? <button className="ds-btn ds-btn--primary ds-btn--sm" onClick={() => setAdding(true)}><Plus aria-hidden="true" /> Plan your first requirement</button> : null}>List what you will need for admissions, events or the new session. We will remind you before the date.</EmptyState></div> : <div className="nw-card nw-table-wrap"><table className="nw-table"><thead><tr><th>Item</th><th>Qty</th><th>Needed by</th><th>Status</th><th><span className="ds-sr-only">Actions</span></th></tr></thead><tbody>
      {list.items.map(item => <tr key={item._id}><td><strong>{item.title}</strong>{item.occasion && <span className="nw-sub">{item.occasion}</span>}</td><td>{item.quantity}</td><td>{formatDate(item.neededBy)}</td><td><span className={`nw-status nw-status--${item.status}`}>{item.status.replace('-', ' ')}</span></td>
        <td>{!readOnly && <div className="nw-row">
          {item.status === 'planned' && (list.advanced ? <button className="ds-btn ds-btn--outline ds-btn--sm" onClick={() => setStatus(item._id, 'quote-requested')}>Request quote</button> : <span className="nw-small nw-muted" title="Available on paid plans"><Lock aria-hidden="true" /> Quote</span>)}
          <button className="ds-btn ds-btn--ghost ds-btn--sm" onClick={() => remove(item._id)} aria-label="Remove"><Trash2 aria-hidden="true" /></button></div>}</td></tr>)}
    </tbody></table></div>}
    {!list.advanced && <p className="nw-small nw-muted">Want a quotation straight from your plan? Requesting quotes from the planner is part of the paid memberships — or just <a href="/contact">contact our team</a>.</p>}
  </section>;
}

// ---------- Enquiries ----------

export function EnquiriesTab({ readOnly, reload, setTab }) {
  const [status, setStatus] = useState('');
  const [list, setList] = useState(null);
  const [page, setPage] = useState(1);
  const load = useCallback(() => instituteApi(`/me/enquiries?page=${page}${status ? `&status=${status}` : ''}`).then(setList).catch(() => setList({ items: [], total: 0 })), [page, status]);
  useEffect(() => { load(); }, [load]);
  const change = async (id, value) => { await instituteApi(`/me/enquiries/${id}`, { method: 'PATCH', body: { status: value } }).catch(() => {}); load(); reload(); };
  return <section aria-labelledby="en-title">
    <header className="nw-dash__head nw-row-between"><div><h1 id="en-title">Enquiries</h1><p className="nw-muted">Messages from students and parents who visited your page.</p></div>
      <button className="ds-btn ds-btn--outline ds-btn--sm" onClick={() => downloadFile('/me/enquiries?format=csv', 'enquiries.csv')}><Download aria-hidden="true" /> Export CSV</button></header>
    <div className="nw-tabs" role="tablist">{[['', 'All'], ['new', 'New'], ['contacted', 'Contacted'], ['closed', 'Closed']].map(([value, label]) => <button key={value} role="tab" aria-selected={status === value} className={status === value ? 'is-active' : ''} onClick={() => { setStatus(value); setPage(1); }}>{label}</button>)}</div>
    {!list ? <p className="nw-muted">Loading…</p> : !list.items.length ? <div className="nw-card"><EmptyState icon={Inbox} title={status ? `No ${status} enquiries` : "No enquiries yet"} action={!status && setTab ? <button className="ds-btn ds-btn--primary ds-btn--sm" onClick={() => setTab('share')}>Share your page</button> : null}>{status ? "Enquiries with this status will appear here." : "Students and parents can send enquiries from your public page. Share the link to start receiving them."}</EmptyState></div>
      : <ul className="nw-list">{list.items.map(item => <li key={item._id} className="nw-card nw-enq">
        <div><strong>{item.name}</strong> <span className={`nw-status nw-status--${item.status}`}>{item.status}</span><p className="nw-muted">{item.interest && <><b>{item.interest}</b> · </>}{item.message || 'No message'}</p><small>{formatDate(item.createdAt)} · via {item.source}</small></div>
        <div className="nw-row nw-wrap">
          <a className="nw-icon-btn" href={`tel:+91${item.phone}`} aria-label={`Call ${item.name}`}><Phone aria-hidden="true" /></a>
          <a className="nw-icon-btn" href={`https://wa.me/91${item.phone}`} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${item.name}`}><MessageCircle aria-hidden="true" /></a>
          {item.email && <a className="nw-icon-btn" href={`mailto:${item.email}`} aria-label={`Email ${item.name}`}><Mail aria-hidden="true" /></a>}
          {!readOnly && <select value={item.status} onChange={event => change(item._id, event.target.value)} aria-label="Status"><option value="new">New</option><option value="contacted">Contacted</option><option value="closed">Closed</option></select>}
        </div></li>)}</ul>}
    {list?.pages > 1 && <div className="nw-pager"><button className="ds-btn ds-btn--outline ds-btn--sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><span>Page {list.page} of {list.pages}</span><button className="ds-btn ds-btn--outline ds-btn--sm" disabled={page >= list.pages} onClick={() => setPage(page + 1)}>Next</button></div>}
  </section>;
}

// ---------- Statistics ----------

const SOURCE_LABELS = { direct: 'Direct', qr: 'QR code', whatsapp: 'WhatsApp', facebook: 'Facebook', instagram: 'Instagram', x: 'X', linkedin: 'LinkedIn', email: 'Email', copy: 'Copied link', badge: 'Partner badge', homepage: 'CoachingPromo homepage', directory: 'Directory', search: 'Search engines', ad: 'Advertising', referral: 'Referral', other: 'Other' };

export function StatsTab({ data }) {
  const advanced = data.access.features.includes('analytics.advanced');
  const [days, setDays] = useState(30);
  const [stats, setStats] = useState(null);
  useEffect(() => {
    const to = new Date(); const from = new Date(to.getTime() - (days - 1) * 86400000);
    const fmt = date => new Date(date.getTime() + 330 * 60000).toISOString().slice(0, 10);
    instituteApi(`/me/stats?from=${fmt(from)}&to=${fmt(to)}`).then(setStats).catch(() => setStats(false));
  }, [days]);
  if (stats === null) return <p className="nw-muted">Loading…</p>;
  if (stats === false) return <p className="nw-error">Could not load statistics.</p>;
  const series = fillDays(stats.daily, stats.range.from, stats.range.to);
  const t = stats.totals;
  return <section aria-labelledby="st-title">
    <header className="nw-dash__head nw-row-between"><div><h1 id="st-title">Visitor statistics</h1><p className="nw-muted">{stats.range.from} to {stats.range.to}</p></div>
      <div className="nw-row">
        <select value={days} onChange={event => setDays(Number(event.target.value))} aria-label="Period"><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option>{advanced && <option value={90}>Last 90 days</option>}{advanced && <option value={365}>Last 12 months</option>}</select>
        {advanced ? <button className="ds-btn ds-btn--outline ds-btn--sm" onClick={() => downloadFile(`/me/stats?format=csv&from=${stats.range.from}&to=${stats.range.to}`, 'page-stats.csv')}><Download aria-hidden="true" /> CSV</button> : <span className="nw-small nw-muted"><Lock aria-hidden="true" /> 12-month history & export on paid plans</span>}
      </div></header>
    <div className="nw-tiles nw-tiles--sm">
      {[['Page views', t.views], ['Enquiries', t.enquiries], ['Shares', t.shares], ['QR downloads', t.qrDownloads], ['Catalogue clicks', t.siteClicks], ['Homepage impressions', t.homepageImpressions]].map(([label, value]) => <div className="nw-tile nw-tile--static" key={label}><span>{label}</span><strong>{(value || 0).toLocaleString('en-IN')}</strong></div>)}
    </div>
    <div className="nw-card"><BarChart data={series} valueKey="views" label="Page views per day" /></div>
    <div className="nw-card"><h2>Where visitors come from</h2>
      {!stats.sources.length ? <EmptyState compact icon={BarChart3} title="No visits in this period">Try a longer date range, or share your page link to bring in visitors.</EmptyState> : <div className="nw-table-wrap"><table className="nw-table"><thead><tr><th>Source</th><th>Views</th><th>Enquiries</th><th>Share</th></tr></thead><tbody>
        {stats.sources.map(row => <tr key={row.source}><td>{SOURCE_LABELS[row.source] || row.source}</td><td>{row.views}</td><td>{row.enquiries}</td><td><span className="nw-meter" aria-hidden="true"><span style={{ width: `${t.views ? (row.views / t.views) * 100 : 0}%` }} /></span> {t.views ? Math.round((row.views / t.views) * 100) : 0}%</td></tr>)}
      </tbody></table></div>}
    </div>
  </section>;
}
