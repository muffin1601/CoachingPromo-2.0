"use client";
import { useState } from 'react';
import { useConfirm } from '@/components/ui';
import { notify } from '@/components/ui/admin';
import { adminApi, useAdminData, Loadable, Panel, Stat, Table, Badge, DateRange, CsvButton, RefreshButton, inr, date, istToday, query } from './shared';

const newKey = () => (crypto.randomUUID?.() || `${Date.now()}${Math.random()}`).replace(/[^A-Za-z0-9_-]/g, '');
const PLACEMENTS = { homepage_featured: 'Homepage featured listing', featured_banner: 'Featured institute banner', category_page: 'Category page ad', premium_placement: 'Premium placement', promo_campaign: 'Promotional campaign' };

// ---------- Wallets ----------

export function WalletsModule({ me }) {
  const [lowOnly, setLowOnly] = useState(false);
  const state = useAdminData(`/wallets${query({ lowBalance: lowOnly ? '1' : '', limit: 100 })}`);
  const [recon, setRecon] = useState(null);
  const [confirm, confirmDialog] = useConfirm();
  const [adjusting, setAdjusting] = useState(null);
  const [message, setMessage] = useState('');
  const adjust = async event => {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    if (!await confirm({ title: 'Post this wallet adjustment?', message: `${form.type.replace('_', ' ')} of ₹${form.amount} for ${adjusting.institute.name}. It is recorded permanently in the ledger and the audit log.`, confirmLabel: 'Post adjustment', tone: 'primary' })) return;
    try { await adminApi(`/wallets/${adjusting.institute._id}/adjust`, { method: 'POST', body: { ...form, amount: Number(form.amount) }, headers: { 'Idempotency-Key': adjusting.key } }); setMessage('Adjustment posted to the ledger'); setAdjusting(null); state.reload(); } catch (error) { setMessage(error.message); }
  };
  const freeze = async (row, frozen) => { const reason = await confirm({ title: frozen ? `Freeze ${row.institute?.name}'s wallet?` : `Unfreeze ${row.institute?.name}'s wallet?`, message: frozen ? 'The institute cannot spend or recharge until you unfreeze it.' : 'The institute can spend and recharge again.', confirmLabel: frozen ? 'Freeze wallet' : 'Unfreeze wallet', tone: frozen ? 'danger' : 'primary', input: { label: 'Reason (kept in the audit log)' } }); if (reason === null) return; try { await adminApi(`/wallets/${row.institute._id}/freeze`, { method: 'POST', body: { frozen, reason } }); state.reload(); notify.success(frozen ? 'Wallet frozen' : 'Wallet unfrozen'); } catch (error) { notify.error(error.message); } };
  return <>
    {confirmDialog}
    <p className="nwa-note">Balances change only through ledger entries. Manual adjustments require a reason, are recorded in the audit log and are made in the current wallet mode ({state.data?.mode || '…'}).</p>
    {message && <p className="nwa-note" role="status">{message}</p>}
    <Panel title="Wallets" actions={<><label className="nwa-inline"><input type="checkbox" checked={lowOnly} onChange={event => setLowOnly(event.target.checked)} /> Low live balance</label><button className="admin-btn admin-btn--ghost admin-btn--sm" onClick={() => adminApi('/wallets/reconcile').then(setRecon).catch(error => setRecon({ error: error.message }))}>Reconcile ledger</button><RefreshButton onClick={state.reload} /></>}>
      {recon && <p className={recon.mismatches?.length ? 'nwa-warn' : 'nwa-note'}>{recon.error || (recon.mismatches.length ? `${recon.mismatches.length} wallet(s) do not match the ledger: ${recon.mismatches.map(row => row.institute?.name).join(', ')}` : `All ${recon.checked} wallets match the ledger.`)}</p>}
      <Loadable state={state}>{data => <Table rows={data.items} empty="No wallets yet. Wallets are created on first use." columns={[
        ['Institute', row => <><strong>{row.institute?.name}</strong><span className="admin-sub">{row.institute?.city}</span></>],
        ['Live balance', row => inr(row.balances.live)], ['Test balance', row => inr(row.balances.test)],
        ['Recharges', row => `${row.rechargeCount || 0}${row.lastRechargeAt ? ` · last ${date(row.lastRechargeAt)}` : ''}`], ['Status', row => <Badge value={row.status} />],
        ['', row => me?.isSuperAdmin && <div className="admin-row-actions"><button className="admin-btn admin-btn--ghost admin-btn--sm" onClick={() => setAdjusting({ ...row, key: newKey() })}>Adjust</button><button className="admin-btn admin-btn--ghost admin-btn--sm" onClick={() => freeze(row, row.status !== 'frozen')}>{row.status === 'frozen' ? 'Unfreeze' : 'Freeze'}</button></div>],
      ]} />}</Loadable>
    </Panel>
    {me?.isSuperAdmin && <Panel title="Credit an institute by ID">
      <form className="nwa-row" onSubmit={event => { event.preventDefault(); const id = new FormData(event.currentTarget).get('id'); setAdjusting({ institute: { _id: id, name: id }, key: newKey() }); }}>
        <input name="id" placeholder="Institute ID (from Institutes → details)" required pattern="[a-f0-9]{24}" /><button className="admin-btn admin-btn--ghost admin-btn--sm">Open adjustment</button>
      </form>
    </Panel>}
    {adjusting && <div className="nwa-drawer" role="dialog" aria-modal="true" aria-label="Wallet adjustment" onMouseDown={event => event.target === event.currentTarget && setAdjusting(null)}><div className="nwa-drawer__box nwa-drawer__box--sm">
      <h2>Adjust wallet — {adjusting.institute.name}</h2>
      <form className="nwa-form" onSubmit={adjust}>
        <label>Type <select name="type"><option value="admin_credit">Credit (promotional / goodwill)</option><option value="refund">Refund</option><option value="service_charge">Service charge</option><option value="admin_debit">Debit (correction)</option></select></label>
        <label>Amount (₹) <input name="amount" type="number" min="1" step="0.01" required /></label>
        <label>Reason (shown to institute) <input name="reason" required maxLength={300} /></label>
        <div className="nwa-row"><button className="admin-btn admin-btn--primary">Post to ledger</button><button type="button" className="admin-btn admin-btn--ghost" onClick={() => setAdjusting(null)}>Cancel</button></div>
      </form>
    </div></div>}
  </>;
}

// ---------- Ledger ----------

export function TransactionsModule() {
  const [filters, setFilters] = useState({ type: '', mode: '', status: '', from: '', to: '', page: 1 });
  const state = useAdminData(`/transactions${query({ ...filters, limit: 100 })}`);
  const set = patch => setFilters({ ...filters, ...patch, page: 1 });
  return <Panel title="Wallet ledger (immutable)" actions={<><CsvButton path={`/transactions${query({ ...filters, page: undefined, format: 'csv' })}`} filename="wallet-ledger.csv" /><RefreshButton onClick={state.reload} /></>}>
    <div className="nwa-filters">
      <select value={filters.type} onChange={event => set({ type: event.target.value })} aria-label="Type"><option value="">All types</option>{['recharge', 'ad_purchase', 'membership_purchase', 'service_charge', 'admin_credit', 'admin_debit', 'refund'].map(value => <option key={value} value={value}>{value.replace('_', ' ')}</option>)}</select>
      <select value={filters.mode} onChange={event => set({ mode: event.target.value })} aria-label="Mode"><option value="">Live + test</option><option value="live">Live</option><option value="test">Test</option></select>
      <select value={filters.status} onChange={event => set({ status: event.target.value })} aria-label="Status"><option value="">Any status</option><option value="posted">Posted</option><option value="failed">Failed</option><option value="pending">Pending</option></select>
      <label>From <input type="date" value={filters.from} onChange={event => set({ from: event.target.value })} /></label>
      <label>To <input type="date" value={filters.to} onChange={event => set({ to: event.target.value })} /></label>
    </div>
    <Loadable state={state}>{data => <>
      <Table rows={data.items} columns={[
        ['Date', row => new Date(row.createdAt).toLocaleString('en-IN')], ['Receipt', row => row.receiptNo || '—'], ['Institute', row => row.institute?.name],
        ['Type', row => <>{row.type.replace('_', ' ')}<span className="admin-sub">{row.description}</span></>],
        ['Amount', row => <span className={row.direction === 'credit' ? 'nwa-credit' : 'nwa-debit'}>{row.direction === 'credit' ? '+' : '−'}{inr(row.amount)}</span>],
        ['Balance after', row => (row.balanceAfter == null ? '—' : inr(row.balanceAfter))], ['Mode', row => <Badge value={row.mode} />], ['Status', row => <Badge value={row.status} />], ['By', row => row.actor?.label || row.actor?.kind],
      ]} />
      {data.pages > 1 && <div className="nwa-pager"><button className="admin-btn admin-btn--ghost admin-btn--sm" disabled={data.page <= 1} onClick={() => setFilters({ ...filters, page: data.page - 1 })}>Previous</button><span>Page {data.page} of {data.pages} · {data.total} entries</span><button className="admin-btn admin-btn--ghost admin-btn--sm" disabled={data.page >= data.pages} onClick={() => setFilters({ ...filters, page: data.page + 1 })}>Next</button></div>}
    </>}</Loadable>
  </Panel>;
}

// ---------- Payments ----------

export function PaymentsModule() {
  const [status, setStatus] = useState('');
  const state = useAdminData(`/payments${query({ status, limit: 100 })}`);
  return <Loadable state={state}>{data => <>
    <div className="admin-stats nwa-stats">
      <Stat label="Razorpay key" value={data.gateway.keyConfigured ? data.gateway.keyMode || 'unknown' : 'not set'} />
      <Stat label="Webhook secret" value={data.gateway.webhookSecretConfigured ? 'configured' : 'missing'} hint="RAZORPAY_WEBHOOK_SECRET" />
    </div>
    <p className="nwa-note">Webhook URL for Razorpay: <code>{typeof window !== 'undefined' ? window.location.origin : ''}/api/network/payments/razorpay/webhook</code> — events: payment.captured, order.paid, payment.failed.</p>
    <Panel title="Recharge payments" actions={<><select value={status} onChange={event => setStatus(event.target.value)} aria-label="Status"><option value="">All</option><option value="created">Created</option><option value="paid">Paid</option><option value="failed">Failed</option></select><RefreshButton onClick={state.reload} /></>}>
      <Table rows={data.items} empty="No recharge payments yet." columns={[
        ['Created', row => new Date(row.createdAt).toLocaleString('en-IN')], ['Institute', row => row.institute?.name], ['Amount', row => inr(row.amount)],
        ['Mode', row => <Badge value={row.mode} />], ['Status', row => <><Badge value={row.status} />{row.failureReason && <span className="admin-sub">{row.failureReason}</span>}</>],
        ['Gateway refs', row => <><span className="admin-sub">{row.gatewayOrderId}</span><span className="admin-sub">{row.gatewayPaymentId}</span></>], ['Paid', row => date(row.paidAt)],
      ]} />
    </Panel>
    <Panel title="Recent webhook events"><Table rows={data.webhooks} empty="No webhook events received." columns={[['Received', row => new Date(row.createdAt).toLocaleString('en-IN')], ['Event', row => row.event], ['Event ID', row => <code className="nwa-code">{row.eventId}</code>], ['Outcome', row => <Badge value={row.outcome} />]]} /></Panel>
  </>}</Loadable>;
}

// ---------- Advertising services ----------

export function AdServicesModule() {
  const state = useAdminData('/ad-services');
  const [editing, setEditing] = useState(null);
  const [message, setMessage] = useState('');
  const save = async event => {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    const body = { ...form, price: Number(form.price), durationDays: Number(form.durationDays), minDays: Number(form.minDays), maxDays: Number(form.maxDays), slots: Number(form.slots), requiresApproval: form.requiresApproval === 'on', status: form.status };
    try { await adminApi(editing === 'new' ? '/ad-services' : `/ad-services/${editing._id}`, { method: editing === 'new' ? 'POST' : 'PUT', body }); setEditing(null); setMessage('Saved'); state.reload(); } catch (error) { setMessage(error.message); }
  };
  const current = editing && editing !== 'new' ? editing : {};
  return <>
    {message && <p className="nwa-note" role="status">{message}</p>}
    <Panel title="Advertising services" actions={<button className="admin-btn admin-btn--primary admin-btn--sm" onClick={() => setEditing('new')}>New service</button>}>
      <Loadable state={state}>{rows => <Table rows={rows} empty="No services yet. Create Homepage featured listing, Category page ad, etc." columns={[
        ['Service', row => <><strong>{row.name}</strong><span className="admin-sub">{row.code}</span></>], ['Placement', row => PLACEMENTS[row.placement]],
        ['Price', row => `${inr(row.price)} ${row.billingModel === 'per_day' ? '/ day' : `/ ${row.durationDays} days`}`], ['Slots', row => row.slots || '∞'],
        ['Approval', row => (row.requiresApproval ? 'Required' : 'Auto')], ['Status', row => <Badge value={row.status} />],
        ['', row => <button className="admin-btn admin-btn--ghost admin-btn--sm" onClick={() => setEditing(row)}>Edit</button>],
      ]} />}</Loadable>
    </Panel>
    {editing && <Panel title={editing === 'new' ? 'New advertising service' : `Edit ${current.name}`}>
      <form className="nwa-form" onSubmit={save} key={current._id || 'new'}>
        <div className="nwa-grid">
          <label>Name <input name="name" required defaultValue={current.name} /></label>
          <label>Code <input name="code" defaultValue={current.code} placeholder="auto from name" /></label>
          <label>Placement <select name="placement" defaultValue={current.placement || 'homepage_featured'}>{Object.entries(PLACEMENTS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label>Billing model <select name="billingModel" defaultValue={current.billingModel || 'fixed'}><option value="fixed">Fixed price per campaign</option><option value="per_day">Price per day</option></select></label>
          <label>Price (₹) <input name="price" type="number" min="0" step="1" required defaultValue={current.price != null ? current.price / 100 : ''} /></label>
          <label>Duration (days, fixed) <input name="durationDays" type="number" min="1" max="365" defaultValue={current.durationDays || 30} /></label>
          <label>Min days (per-day) <input name="minDays" type="number" min="1" max="365" defaultValue={current.minDays || 1} /></label>
          <label>Max days (per-day) <input name="maxDays" type="number" min="1" max="365" defaultValue={current.maxDays || 90} /></label>
          <label>Concurrent slots (0 = unlimited) <input name="slots" type="number" min="0" defaultValue={current.slots || 0} /></label>
          <label>Status <select name="status" defaultValue={current.status || 'inactive'}><option value="inactive">Inactive</option><option value="active">Active</option></select></label>
          <label className="nwa-span">Description <textarea name="description" rows={2} defaultValue={current.description} /></label>
          <label className="nwa-inline"><input type="checkbox" name="requiresApproval" defaultChecked={current.requiresApproval !== false} /> Admin approval required before going live</label>
        </div>
        <div className="nwa-row"><button className="admin-btn admin-btn--primary">Save</button><button type="button" className="admin-btn admin-btn--ghost" onClick={() => setEditing(null)}>Cancel</button></div>
      </form>
    </Panel>}
  </>;
}

// ---------- Campaigns ----------

export function CampaignsModule({ me }) {
  const [status, setStatus] = useState('');
  const state = useAdminData(`/campaigns${query({ status })}`);
  const [confirm, confirmDialog] = useConfirm();
  const act = async (row, action) => {
    const note = ['reject', 'pause', 'cancel'].includes(action) ? await confirm({ title: `${action[0].toUpperCase()}${action.slice(1)} this campaign?`, message: action === 'reject' ? 'The institute is refunded in full automatically.' : action === 'cancel' ? 'Cancelling before the start date refunds the institute in full.' : 'The campaign stops showing until it is resumed.', confirmLabel: `${action[0].toUpperCase()}${action.slice(1)} campaign`, input: { label: 'Note for the institute', required: false } }) : '';
    if (note === null) return;
    try { await adminApi(`/campaigns/${row._id}/${action}`, { method: 'POST', body: { note } }); state.reload(); notify.success(`Campaign ${action === 'approve' ? 'approved' : action === 'resume' ? 'resumed' : `${action}${action.endsWith('e') ? 'd' : 'ed'}`}`); } catch (error) { notify.error(error.message); }
  };
  const refund = async row => {
    const max = (row.amount / 100).toFixed(2);
    const amount = await confirm({ title: 'Refund this campaign?', message: `Up to ₹${max} goes back to the institute's wallet. Only one refund is allowed per campaign.`, confirmLabel: 'Issue refund', tone: 'primary', input: { label: 'Refund amount (₹)', type: 'number', min: 0, max, step: '0.01', defaultValue: max } });
    if (!amount) return;
    try { await adminApi(`/campaigns/${row._id}/refund`, { method: 'POST', body: { amount: Number(amount), reason: 'admin refund' } }); state.reload(); notify.success('Refund issued'); } catch (error) { notify.error(error.message); }
  };
  return <>{confirmDialog}<Panel title="Campaigns" actions={<><select value={status} onChange={event => setStatus(event.target.value)} aria-label="Status"><option value="">All</option>{['pending_approval', 'scheduled', 'active', 'paused', 'completed', 'rejected', 'cancelled'].map(value => <option key={value} value={value}>{value.replace('_', ' ')}</option>)}</select><CsvButton path={`/campaigns${query({ status, format: 'csv' })}`} filename="campaigns.csv" /><RefreshButton onClick={state.reload} /></>}>
    <Loadable state={state}>{rows => <Table rows={rows} empty="No campaigns." columns={[
      ['Institute', row => <><strong>{row.institute?.name}</strong><span className="admin-sub">{row.institute?.city}</span></>],
      ['Service', row => <>{row.service?.name}<span className="admin-sub">{PLACEMENTS[row.placement]}{row.creative?.targetCategory && ` · ${row.creative.targetCategory}`}</span>{row.creative?.headline && <span className="admin-sub">“{row.creative.headline}”</span>}</>],
      ['Dates', row => `${date(row.startAt)} – ${date(row.endAt)}`], ['Status', row => <Badge value={row.status} />],
      ['Impr. / clicks / CTR', row => `${row.impressions} / ${row.clicks} / ${row.ctr}%`], ['Amount', row => <>{inr(row.amount)}<span className="admin-sub">{row.mode}{row.refundTxn ? ' · refunded' : ''}</span></>],
      ['', row => <div className="admin-row-actions">
        {row.status === 'pending_approval' && <><button className="admin-btn admin-btn--primary admin-btn--sm" onClick={() => act(row, 'approve')}>Approve</button><button className="admin-btn admin-btn--ghost admin-btn--sm" onClick={() => act(row, 'reject')}>Reject + refund</button></>}
        {['active', 'scheduled'].includes(row.status) && <button className="admin-btn admin-btn--ghost admin-btn--sm" onClick={() => act(row, 'pause')}>Pause</button>}
        {row.status === 'paused' && <button className="admin-btn admin-btn--ghost admin-btn--sm" onClick={() => act(row, 'resume')}>Resume</button>}
        {['scheduled', 'active', 'paused'].includes(row.status) && <button className="admin-btn admin-btn--ghost admin-btn--sm" onClick={() => act(row, 'cancel')}>Cancel</button>}
        {me?.isSuperAdmin && row.amount > 0 && !row.refundTxn && ['cancelled', 'completed', 'paused'].includes(row.status) && <button className="admin-btn admin-btn--ghost admin-btn--sm" onClick={() => refund(row)}>Refund</button>}
      </div>],
    ]} />}</Loadable>
  </Panel></>;
}

// ---------- Plans ----------

export function PlansModule({ me }) {
  const state = useAdminData('/plans');
  const [editing, setEditing] = useState(null);
  const [message, setMessage] = useState('');
  const save = async event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = {
      name: form.get('name'), code: form.get('code'), description: form.get('description'), monthlyPrice: Number(form.get('monthlyPrice')), durationDays: Number(form.get('durationDays')),
      features: form.getAll('features'), adBenefits: { discountPct: Number(form.get('adDiscount')), note: form.get('adNote') },
      limits: { selectedProducts: Number(form.get('limitProducts')), requirements: Number(form.get('limitRequirements')), offers: Number(form.get('limitOffers')) },
      trialDays: Number(form.get('trialDays')), foundingDiscountPct: Number(form.get('foundingDiscountPct')), sortOrder: Number(form.get('sortOrder')), status: form.get('status'),
    };
    try { await adminApi(editing === 'new' ? '/plans' : `/plans/${editing._id}`, { method: editing === 'new' ? 'POST' : 'PUT', body }); setEditing(null); setMessage('Plan saved'); state.reload(); } catch (error) { setMessage(error.message); }
  };
  const current = editing && editing !== 'new' ? editing : {};
  return <>
    <p className="nwa-note">The <strong>free</strong> plan (code “free”) sets the limits every institute gets. Free features are always included; tick premium features for paid plans. Plans never renew automatically.</p>
    {message && <p className="nwa-note" role="status">{message}</p>}
    <Panel title="Membership plans" actions={<button className="admin-btn admin-btn--primary admin-btn--sm" onClick={() => setEditing('new')}>New plan</button>}>
      <Loadable state={state}>{rows => <Table rows={rows} empty="No plans yet. Create Free, Growth and Premium." columns={[
        ['Plan', row => <><strong>{row.name}</strong><span className="admin-sub">{row.code}</span></>], ['Monthly price', row => inr(row.monthlyPrice)], ['Period', row => `${row.durationDays} days = ${inr(row.periodPrice)}`],
        ['Trial', row => (row.trialDays ? `${row.trialDays} days` : '—')], ['Founding discount', row => `${row.foundingDiscountPct}%`], ['Institutes', row => row.institutes], ['Status', row => <Badge value={row.status} />],
        ['', row => <button className="admin-btn admin-btn--ghost admin-btn--sm" onClick={() => setEditing(row)}>Edit</button>],
      ]} />}</Loadable>
    </Panel>
    {editing && <Panel title={editing === 'new' ? 'New plan' : `Edit ${current.name}`}>
      <form className="nwa-form" onSubmit={save} key={current._id || 'new'}>
        <div className="nwa-grid">
          <label>Name <input name="name" required defaultValue={current.name} /></label>
          <label>Code <input name="code" defaultValue={current.code} disabled={current.code === 'free'} placeholder="free / growth / premium" /></label>
          <label>Monthly price (₹) <input name="monthlyPrice" type="number" min="0" defaultValue={current.monthlyPrice != null ? current.monthlyPrice / 100 : 0} /></label>
          <label>Duration (days) <input name="durationDays" type="number" min="1" defaultValue={current.durationDays || 30} /></label>
          <label>Trial days <input name="trialDays" type="number" min="0" defaultValue={current.trialDays || 0} /></label>
          <label>Founding partner discount % <input name="foundingDiscountPct" type="number" min="0" max="100" defaultValue={current.foundingDiscountPct || 0} /></label>
          <label>Advertising discount % <input name="adDiscount" type="number" min="0" max="100" defaultValue={current.adBenefits?.discountPct || 0} /></label>
          <label>Advertising benefit note <input name="adNote" defaultValue={current.adBenefits?.note} /></label>
          <label>Max selected products <input name="limitProducts" type="number" min="0" defaultValue={current.limits?.selectedProducts ?? 25} /></label>
          <label>Max requirements <input name="limitRequirements" type="number" min="0" defaultValue={current.limits?.requirements ?? 10} /></label>
          <label>Max offers <input name="limitOffers" type="number" min="0" defaultValue={current.limits?.offers ?? 3} /></label>
          <label>Sort order <input name="sortOrder" type="number" defaultValue={current.sortOrder || 0} /></label>
          <label>Status <select name="status" defaultValue={current.status || 'inactive'}><option value="inactive">Inactive</option><option value="active">Active</option></select></label>
          <label className="nwa-span">Description <textarea name="description" rows={2} defaultValue={current.description} /></label>
        </div>
        <h3>Premium features included</h3>
        <div className="nwa-checks">{(me?.features || []).filter(feature => !feature.free).map(feature => <label key={feature.key}><input type="checkbox" name="features" value={feature.key} defaultChecked={current.features?.includes(feature.key)} /> {feature.label}</label>)}</div>
        <div className="nwa-row"><button className="admin-btn admin-btn--primary">Save plan</button><button type="button" className="admin-btn admin-btn--ghost" onClick={() => setEditing(null)}>Cancel</button></div>
      </form>
    </Panel>}
  </>;
}

// ---------- Revenue ----------

export function RevenueModule() {
  const [range, setRange] = useState({ from: istToday(-89), to: istToday(), mode: 'live', interval: 'month' });
  const state = useAdminData(`/reports/revenue${query(range)}`);
  return <>
    <DateRange value={range} onChange={setRange} extra={<>
      <label>Mode <select value={range.mode} onChange={event => setRange({ ...range, mode: event.target.value })}><option value="live">Live</option><option value="test">Test</option></select></label>
      <label>By <select value={range.interval} onChange={event => setRange({ ...range, interval: event.target.value })}><option value="month">Month</option><option value="day">Day</option></select></label>
      <CsvButton path={`/reports/revenue${query({ ...range, format: 'csv' })}`} filename="revenue.csv" /></>} />
    <Loadable state={state}>{data => {
      const sum = key => data.series.reduce((total, row) => total + (row[key] || 0), 0);
      return <>
        <div className="admin-stats nwa-stats">
          <Stat label="Wallet recharges (cash in)" value={inr(sum('recharge'))} /><Stat label="Advertising (credit used)" value={inr(sum('ad_purchase'))} />
          <Stat label="Memberships (credit used)" value={inr(sum('membership_purchase'))} /><Stat label="Refunds" value={inr(sum('refund'))} /><Stat label="Promotional credits" value={inr(sum('admin_credit'))} />
        </div>
        <Panel title={`Revenue by ${data.series.length && data.series[0].period.length > 7 ? 'day' : 'month'} (${data.mode})`}><Table rowKey={row => row.period} rows={data.series} empty="No transactions in this range." columns={[
          ['Period', row => row.period], ['Recharges', row => `${inr(row.recharge)} (${row.recharges})`], ['Advertising', row => inr(row.ad_purchase)], ['Memberships', row => inr(row.membership_purchase)], ['Service charges', row => inr(row.service_charge)], ['Refunds', row => inr(row.refund)],
        ]} /></Panel>
        <Panel title="Top spending institutes"><Table rows={data.topSpenders} columns={[['Institute', row => row.name], ['Spent', row => inr(row.spent)]]} /></Panel>
      </>;
    }}</Loadable>
  </>;
}
