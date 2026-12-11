"use client";
import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Check, ExternalLink, Pin, PinOff, Search, X } from 'lucide-react';
import BarChart, { fillDays } from '../BarChart';
import { useConfirm } from '@/components/ui';
import { notify } from '@/components/ui/admin';
import { adminApi, useAdminData, Loadable, Panel, Stat, Table, Badge, DateRange, CsvButton, RefreshButton, inr, date, istToday, query } from './shared';

// ---------- Overview (Business analytics) ----------

export function OverviewModule() {
  const [range, setRange] = useState({ from: istToday(-29), to: istToday(), mode: 'live' });
  const state = useAdminData(`/analytics/overview${query(range)}`);
  return <>
    <DateRange value={range} onChange={setRange} extra={<label>Money <select value={range.mode} onChange={event => setRange({ ...range, mode: event.target.value })}><option value="live">Live</option><option value="test">Test</option></select></label>} />
    <Loadable state={state}>{data => <>
      {data.settings.walletMode !== 'live' && <p className="nwa-note">Wallet mode: <strong>{data.settings.walletMode}</strong> · Monetisation {data.settings.monetizationEnabled ? 'on' : 'off'}. Revenue figures below show {data.mode} transactions.</p>}
      <h2 className="nwa-h">Institutes</h2>
      <div className="admin-stats nwa-stats">
        <Stat label="Registered" value={data.institutes.total} hint={`${data.institutes.newInRange} new in range`} />
        <Stat label="Approved" value={data.institutes.approved} />
        <Stat label="Pending" value={data.institutes.pending} />
        <Stat label="Active pages" value={data.institutes.activePages} />
        <Stat label="Free → paid" value={data.conversions.paidInstitutes} hint={`${data.conversions.rate}% of approved`} />
        <Stat label="Enquiries" value={data.enquiries} hint="in range" />
      </div>
      <h2 className="nwa-h">Traffic</h2>
      <div className="admin-stats nwa-stats">
        <Stat label="Institute page views" value={data.traffic.pageViews.toLocaleString('en-IN')} />
        <Stat label="Referral clicks to catalogue" value={data.traffic.referralClicks.toLocaleString('en-IN')} />
        <Stat label="Shares" value={data.traffic.shares} />
        <Stat label="Homepage impressions" value={data.traffic.homepageImpressions.toLocaleString('en-IN')} hint={`${data.traffic.homepageClicks} clicks`} />
        <Stat label="Ad impressions" value={data.ads.impressions.toLocaleString('en-IN')} hint={`${data.ads.clicks} clicks · CTR ${data.ads.ctr}%`} />
      </div>
      <Panel title="Institute page views per day"><BarChart data={fillDays(data.traffic.daily, data.range.from, data.range.to)} valueKey="views" label="Page views" /></Panel>
      <h2 className="nwa-h">Revenue ({data.mode})</h2>
      <div className="admin-stats nwa-stats">
        <Stat label="Wallet recharges" value={inr(data.revenue.recharges)} hint={`${data.revenue.rechargeCount} recharges`} />
        <Stat label="Advertising" value={inr(data.revenue.advertising)} />
        <Stat label="Memberships" value={inr(data.revenue.memberships)} />
        <Stat label="Refunds" value={inr(data.revenue.refunds)} />
        <Stat label="Repeat rechargers" value={data.revenue.repeatRechargeInstitutes} hint="institutes, all time" />
      </div>
      <Panel title="Monthly registrations"><Table rowKey={row => row.month} columns={[['Month', row => row.month], ['Registered', row => row.registered], ['Approved (now)', row => row.approved]]} rows={data.monthlyRegistrations} /></Panel>
    </>}</Loadable>
  </>;
}

// ---------- Institutes & approvals ----------

const STATUS_TABS = ['', 'pending', 'approved', 'rejected', 'suspended', 'archived'];

export function InstitutesModule({ preset = {}, me }) {
  const [filters, setFilters] = useState({ status: '', q: '', city: '', page: 1, ...preset });
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState(null);
  const [confirm, confirmDialog] = useConfirm();
  const state = useAdminData(`/institutes${query({ ...filters, limit: 50 })}`);
  useEffect(() => { const timer = setTimeout(() => setFilters(current => ({ ...current, q: search, page: 1 })), 300); return () => clearTimeout(timer); }, [search]);
  const act = async (id, action) => {
    let reason = '';
    if (['reject', 'suspend'].includes(action)) {
      reason = await confirm({ title: action === 'reject' ? 'Reject this institute?' : 'Suspend this institute?', message: action === 'reject' ? 'The institute is told why and can correct its details.' : 'Its public page goes offline until you restore it.', confirmLabel: action === 'reject' ? 'Reject' : 'Suspend', input: { label: 'Reason (sent to the institute)' } });
      if (!reason) return;
    }
    try { await adminApi(`/institutes/${id}/status`, { method: 'POST', body: { action, reason } }); state.reload(); notify.success(`Institute ${action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : action === 'suspend' ? 'suspended' : 'updated'}`); } catch (error) { notify.error(error.message); }
  };
  return <>
    {confirmDialog}
    <div className="admin-toolbar">
      <div className="admin-tabs" role="tablist">{STATUS_TABS.map(value => <button key={value || 'all'} type="button" role="tab" aria-selected={filters.status === value} className={`admin-tab${filters.status === value ? ' is-active' : ''}`} onClick={() => setFilters({ ...filters, status: value, page: 1 })}>{value || 'All'}{state.data?.statusCounts && <span>{value ? state.data.statusCounts[value] || 0 : Object.values(state.data.statusCounts).reduce((a, b) => a + b, 0)}</span>}</button>)}</div>
      <div className="admin-toolbar__right">
        <label className="admin-search"><Search size={16} aria-hidden="true" /><span className="ds-sr-only">Search</span><input type="search" placeholder="Name, email, phone, city" value={search} onChange={event => setSearch(event.target.value)} /></label>
        <label className="nwa-inline"><input type="checkbox" checked={Boolean(filters.duplicates)} onChange={event => setFilters({ ...filters, duplicates: event.target.checked ? '1' : '', page: 1 })} /> Possible duplicates</label>
        <label className="nwa-inline"><input type="checkbox" checked={Boolean(filters.promoEnding)} onChange={event => setFilters({ ...filters, promoEnding: event.target.checked ? '1' : '', page: 1 })} /> Promo ending ≤30d</label>
        <CsvButton path={`/institutes${query({ ...filters, format: 'csv', page: undefined })}`} filename="institutes.csv" />
        <RefreshButton onClick={state.reload} />
      </div>
    </div>
    <Loadable state={state}>{data => <>
      <Table rows={data.items} empty="No institutes match." columns={[
        ['Institute', row => <><button type="button" className="admin-link nwa-strong" onClick={() => setOpenId(row._id)}>{row.name}</button><span className="admin-sub">{row.city}, {row.state} · {row.type}</span>{row.possibleDuplicateOf?.length > 0 && <span className="nwa-warn">Possible duplicate of {row.possibleDuplicateOf.map(item => item.name).join(', ')}</span>}</>],
        ['Contact', row => <><span>{row.ownerName}</span><span className="admin-sub">{row.email}{row.emailVerified ? ' ✓' : ' (unverified)'}</span><span className="admin-sub">{row.phone}</span></>],
        ['Registered', row => date(row.createdAt)],
        ['Status', row => <><Badge value={row.status} /><span className="admin-sub">{row.plan?.code || 'free'} · {row.paidStatus}</span></>],
        ['Free period ends', row => date(row.promo?.endAt)],
        ['Views', row => row.counters?.pageViews || 0],
        ['', row => <div className="admin-row-actions">
          {row.status === 'pending' && <><button className="admin-btn admin-btn--primary admin-btn--sm" onClick={() => act(row._id, 'approve')}><Check size={14} /> Approve</button><button className="admin-btn admin-btn--ghost admin-btn--sm" onClick={() => act(row._id, 'reject')}>Reject</button></>}
          {row.status === 'approved' && <button className="admin-btn admin-btn--ghost admin-btn--sm" onClick={() => act(row._id, 'suspend')}>Suspend</button>}
          {['rejected', 'suspended', 'archived'].includes(row.status) && <button className="admin-btn admin-btn--ghost admin-btn--sm" onClick={() => act(row._id, 'reinstate')}>Approve</button>}
          {row.status === 'approved' && <a className="admin-icon-btn" href={`/institute/${row.slug}`} target="_blank" rel="noopener noreferrer" aria-label="Open public page"><ExternalLink size={15} /></a>}
        </div>],
      ]} />
      {data.pages > 1 && <div className="nwa-pager"><button className="admin-btn admin-btn--ghost admin-btn--sm" disabled={data.page <= 1} onClick={() => setFilters({ ...filters, page: data.page - 1 })}>Previous</button><span>Page {data.page} of {data.pages} · {data.total} institutes</span><button className="admin-btn admin-btn--ghost admin-btn--sm" disabled={data.page >= data.pages} onClick={() => setFilters({ ...filters, page: data.page + 1 })}>Next</button></div>}
    </>}</Loadable>
    {openId && <InstituteDrawer id={openId} me={me} onClose={() => { setOpenId(null); state.reload(); }} />}
  </>;
}

function InstituteDrawer({ id, me, onClose }) {
  const state = useAdminData(`/institutes/${id}`);
  const plans = useAdminData('/plans');
  const [message, setMessage] = useState('');
  const run = async (fn, ok) => { setMessage(''); try { await fn(); setMessage(ok); state.reload(); } catch (error) { setMessage(error.message); } };
  const saveAdmin = event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = {
      slug: form.get('slug'),
      homepage: { listed: form.get('listed') === 'on', pinned: form.get('pinned') === 'on', order: Number(form.get('order')) || 0, featuredUntil: form.get('featuredUntil') || null },
      partnerBadge: form.get('partnerBadge') === 'on', directoryVisible: form.get('directoryVisible') === 'on', foundingPartner: form.get('foundingPartner') === 'on',
      featureOverrides: { grant: form.getAll('grant'), revoke: [] },
      ...(form.get('promoEnd') ? { promo: { endAt: `${form.get('promoEnd')}T23:59:59+05:30` } } : {}),
    };
    run(() => adminApi(`/institutes/${id}`, { method: 'PATCH', body }), 'Saved');
  };
  return <div className="nwa-drawer" role="dialog" aria-modal="true" aria-label="Institute details" onMouseDown={event => event.target === event.currentTarget && onClose()}>
    <div className="nwa-drawer__box">
      <button type="button" className="admin-icon-btn nwa-drawer__close" onClick={onClose} aria-label="Close"><X size={18} /></button>
      <Loadable state={state}>{({ institute: inst, wallet, campaigns, subscriptions, counts, stats }) => <>
        <header className="nwa-drawer__head">{inst.logo && <img src={inst.logo} alt="" width="56" height="56" />}<div><h2>{inst.name}</h2><p className="admin-muted">{inst.city}, {inst.state} · <Badge value={inst.status} /> · /institute/{inst.slug}</p></div></header>
        {message && <p className="nwa-note" role="status">{message}</p>}
        <dl className="nwa-dl">
          <dt>Owner</dt><dd>{inst.ownerName} · {inst.email} · {inst.phone} {inst.whatsapp && `· WA ${inst.whatsapp}`}</dd>
          <dt>Address</dt><dd>{inst.address} {inst.pincode}</dd>
          <dt>Registered</dt><dd>{date(inst.createdAt)} {inst.registrationSource && `via ${inst.registrationSource}`} {inst.referredBy && `· referred by ${inst.referredBy.name}`}</dd>
          <dt>Free period</dt><dd>{date(inst.promo?.startAt)} – {date(inst.promo?.endAt)}</dd>
          <dt>Plan</dt><dd>{inst.plan?.code} {inst.plan?.endsAt && `until ${date(inst.plan.endsAt)}`} · {inst.paidStatus}</dd>
          <dt>Wallet</dt><dd>Live {inr(wallet?.balances?.live)} · Test {inr(wallet?.balances?.test)} {wallet?.status === 'frozen' && '(frozen)'}</dd>
          <dt>Activity (30d)</dt><dd>{stats.totals.views} views · {stats.totals.enquiries} enquiries · {stats.totals.siteClicks} catalogue clicks · {counts.requirements} requirements · {counts.referrals} referrals</dd>
          {inst.possibleDuplicateOf?.length > 0 && <><dt>Duplicates?</dt><dd>{inst.possibleDuplicateOf.map(item => <span key={item._id} className="nwa-warn">{item.name} ({item.status}) {item.email} {item.phone}</span>)}<button type="button" className="admin-link" onClick={() => run(() => adminApi(`/institutes/${id}`, { method: 'PATCH', body: { clearDuplicates: true } }), 'Duplicate flag cleared')}>Not a duplicate</button></dd></>}
        </dl>
        <form className="nwa-form" onSubmit={saveAdmin} key={inst.updatedAt}>
          <h3>Visibility & promotion</h3>
          <div className="nwa-grid">
            <label>Page URL slug <input name="slug" defaultValue={inst.slug} /></label>
            <label>Free period ends <input type="date" name="promoEnd" defaultValue={inst.promo?.endAt?.slice(0, 10)} /></label>
            <label>Featured until <input type="date" name="featuredUntil" defaultValue={inst.homepage?.featuredUntil?.slice(0, 10)} /></label>
            <label>Homepage order <input type="number" name="order" defaultValue={inst.homepage?.order || 0} /></label>
          </div>
          <div className="nwa-checks">
            <label><input type="checkbox" name="listed" defaultChecked={inst.homepage?.listed !== false} /> In homepage rotation</label>
            <label><input type="checkbox" name="pinned" defaultChecked={inst.homepage?.pinned} /> Pinned on homepage</label>
            <label><input type="checkbox" name="directoryVisible" defaultChecked={inst.directoryVisible !== false} /> Visible in directory</label>
            <label><input type="checkbox" name="partnerBadge" defaultChecked={inst.partnerBadge !== false} /> Partner badge</label>
            <label><input type="checkbox" name="foundingPartner" defaultChecked={inst.foundingPartner} /> Founding partner</label>
          </div>
          <h3>Extra feature access</h3>
          <div className="nwa-checks">{(me?.features || []).filter(feature => !feature.free).map(feature => <label key={feature.key}><input type="checkbox" name="grant" value={feature.key} defaultChecked={inst.featureOverrides?.grant?.includes(feature.key)} /> {feature.label}</label>)}</div>
          <button className="admin-btn admin-btn--primary">Save</button>
        </form>
        <div className="nwa-form">
          <h3>Membership</h3>
          <form className="nwa-row" onSubmit={event => { event.preventDefault(); const form = new FormData(event.currentTarget); run(() => adminApi(`/institutes/${id}/plan`, { method: 'POST', body: { plan: form.get('plan'), days: Number(form.get('days')) || undefined, markPaid: form.get('markPaid') === 'on', note: form.get('note') } }), 'Plan assigned'); }}>
            <select name="plan" required>{(plans.data || []).map(plan => <option key={plan.code} value={plan.code}>{plan.name}</option>)}</select>
            <input name="days" type="number" min="1" placeholder="Days" className="nwa-narrow" />
            <input name="note" placeholder="Note" />
            <label className="nwa-inline"><input type="checkbox" name="markPaid" /> Paid offline</label>
            <button className="admin-btn admin-btn--ghost admin-btn--sm">Assign</button>
          </form>
          <form className="nwa-row" onSubmit={event => { event.preventDefault(); run(() => adminApi(`/institutes/${id}/extend-promo`, { method: 'POST', body: { days: Number(new FormData(event.currentTarget).get('days')) } }), 'Free period extended'); }}>
            <span>Extend free period by</span><input name="days" type="number" min="1" max="365" defaultValue="30" className="nwa-narrow" /><span>days</span><button className="admin-btn admin-btn--ghost admin-btn--sm">Extend</button>
          </form>
        </div>
        {subscriptions.length > 0 && <><h3>Subscriptions</h3><Table rows={subscriptions} columns={[['Plan', row => row.planCode], ['Source', row => row.source], ['Period', row => `${date(row.startAt)} – ${date(row.endAt)}`], ['Amount', row => `${inr(row.amount)} ${row.mode}`], ['Status', row => <Badge value={row.status} />]]} /></>}
        {campaigns.length > 0 && <><h3>Campaigns</h3><Table rows={campaigns} columns={[['Service', row => row.service?.name], ['Dates', row => `${date(row.startAt)} – ${date(row.endAt)}`], ['Status', row => <Badge value={row.status} />], ['Amount', row => inr(row.amount)]]} /></>}
        {!me?.isSuperAdmin && <p className="admin-muted nwa-small">Wallet adjustments need a super admin.</p>}
      </>}</Loadable>
    </div>
  </div>;
}

// ---------- Homepage promotion ----------

export function HomepageModule() {
  const state = useAdminData('/homepage');
  const [pinned, setPinned] = useState(null);
  const [search, setSearch] = useState('');
  const [results, setResults] = useState([]);
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState(null);
  useEffect(() => { if (state.data) setPinned(state.data.pinned.map(item => ({ id: item._id, name: item.name, city: item.city, pinned: true }))); }, [state.data]);
  useEffect(() => { fetch('/api/network/public/homepage-partners').then(res => res.json()).then(setPreview).catch(() => {}); }, [state.data]);
  useEffect(() => {
    if (search.length < 2) { setResults([]); return undefined; }
    const timer = setTimeout(() => adminApi(`/institutes${query({ q: search, status: 'approved', limit: 8 })}`).then(data => setResults(data.items)).catch(() => {}), 300);
    return () => clearTimeout(timer);
  }, [search]);
  const move = (index, delta) => setPinned(list => { const next = [...list]; const [item] = next.splice(index, 1); next.splice(index + delta, 0, item); return next; });
  const save = async () => {
    const removed = state.data.pinned.filter(item => !pinned.some(entry => entry.id === item._id)).map(item => ({ id: item._id, pinned: false, order: 0 }));
    try { await adminApi('/homepage/order', { method: 'PUT', body: { items: [...pinned.map((item, order) => ({ id: item.id, pinned: true, order })), ...removed] } }); setMessage('Homepage order saved'); state.reload(); } catch (error) { setMessage(error.message); }
  };
  return <Loadable state={state}>{data => <>
    <p className="nwa-note">The Education Partners section shows {data.slots} institutes: pinned first (in this order), then featured, then a daily rotation through {data.poolSize} eligible approved institutes. Change the slot count in Settings.</p>
    {message && <p className="nwa-note" role="status">{message}</p>}
    <Panel title="Pinned institutes" actions={<button className="admin-btn admin-btn--primary admin-btn--sm" onClick={save}>Save order</button>}>
      <label className="admin-search nwa-search"><Search size={16} aria-hidden="true" /><input type="search" placeholder="Find an approved institute to pin" value={search} onChange={event => setSearch(event.target.value)} /></label>
      {results.length > 0 && <ul className="nwa-results">{results.filter(item => !pinned?.some(entry => entry.id === item._id)).map(item => <li key={item._id}><span>{item.name} · {item.city}</span><button className="admin-btn admin-btn--ghost admin-btn--sm" onClick={() => { setPinned([...(pinned || []), { id: item._id, name: item.name, city: item.city }]); setSearch(''); }}><Pin size={14} /> Pin</button></li>)}</ul>}
      {!pinned?.length ? <p className="admin-muted">Nothing pinned. The section uses featured placements and rotation.</p> : <ol className="nwa-order">{pinned.map((item, index) => <li key={item.id}><span>{index + 1}. {item.name} <small className="admin-muted">{item.city}</small></span><span className="admin-row-actions">
        <button className="admin-icon-btn" disabled={index === 0} onClick={() => move(index, -1)} aria-label="Move up"><ArrowUp size={14} /></button>
        <button className="admin-icon-btn" disabled={index === pinned.length - 1} onClick={() => move(index, 1)} aria-label="Move down"><ArrowDown size={14} /></button>
        <button className="admin-icon-btn" onClick={() => setPinned(pinned.filter(entry => entry.id !== item.id))} aria-label="Unpin"><PinOff size={14} /></button></span></li>)}</ol>}
    </Panel>
    <Panel title="Featured placements (admin-granted or paid)"><Table rows={data.featured} empty="No featured institutes right now." columns={[['Institute', row => row.name], ['City', row => row.city], ['Featured until', row => date(row.homepage?.featuredUntil)]]} /></Panel>
    {preview && <Panel title="Live homepage preview (cached up to 60s)"><Table rows={preview.partners} columns={[['#', row => preview.partners.indexOf(row) + 1], ['Institute', row => row.name], ['City', row => row.city], ['Placement', row => <Badge value={row.placement} />]]} /></Panel>}
    {data.unlisted.length > 0 && <Panel title="Excluded from rotation"><Table rows={data.unlisted} columns={[['Institute', row => row.name], ['City', row => row.city]]} /></Panel>}
  </>}</Loadable>;
}
