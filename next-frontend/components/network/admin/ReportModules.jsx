"use client";
import { useState } from 'react';
import { useConfirm } from '@/components/ui';
import { notify } from '@/components/ui/admin';
import BarChart, { fillDays } from '../BarChart';
import { adminApi, useAdminData, Loadable, Panel, Stat, Table, Badge, DateRange, CsvButton, RefreshButton, date, istToday, query } from './shared';

export function ProductSelectionModule() {
  const state = useAdminData('/reports/product-selection');
  return <Panel title="Products institutes have selected" actions={<><CsvButton path="/reports/product-selection?format=csv" filename="product-selection.csv" /><RefreshButton onClick={state.reload} /></>}>
    <Loadable state={state}>{rows => <Table rows={rows} empty="No product selections yet." columns={[
      ['Product', row => row.slug ? <a className="admin-link" href={`/product/${row.slug}`} target="_blank" rel="noopener noreferrer">{row.name}</a> : (row.name || 'Removed product')],
      ['Institutes', row => row.institutes], ['Planned quantity', row => row.quantity.toLocaleString('en-IN')], ['Cities', row => row.cityCount],
    ]} />}</Loadable>
  </Panel>;
}

export function DemandModule() {
  const [range, setRange] = useState({ from: istToday(-30), to: istToday(365), groupBy: 'month' });
  const state = useAdminData(`/reports/demand${query(range)}`);
  const setStatus = async (id, status) => { try { await adminApi(`/requirements/${id}`, { method: 'PATCH', body: { status } }); state.reload(); notify.success('Requirement updated'); } catch (error) { notify.error(error.message); } };
  return <>
    <DateRange value={range} onChange={setRange} extra={<label>Group by <select value={range.groupBy} onChange={event => setRange({ ...range, groupBy: event.target.value })}><option value="month">Month needed</option><option value="product">Product</option><option value="city">City</option></select></label>} />
    <Loadable state={state}>{data => <>
      <Panel title="Planned demand (planned + quote requested)" actions={<CsvButton path={`/reports/demand${query({ ...range, format: 'csv' })}`} filename="future-demand.csv" />}>
        <Table rowKey={row => String(row._id)} rows={data.grouped} empty="No planned requirements in this window." columns={[
          [data.groupBy === 'month' ? 'Month' : data.groupBy === 'city' ? 'City' : 'Item', row => row.label],
          ['Requirements', row => row.requirements], ['Institutes', row => row.institutes], ['Quantity', row => row.quantity.toLocaleString('en-IN')],
          ['Indicative budget', row => `₹${(row.budget || 0).toLocaleString('en-IN')}`], ['Quote requests', row => row.quoteRequests],
        ]} />
      </Panel>
      <Panel title="Open quote requests">
        <Table rows={data.quoteRequests} empty="No quote requests." columns={[
          ['Institute', row => <><strong>{row.institute?.name}</strong><span className="admin-sub">{row.institute?.city} · {row.institute?.phone}</span></>],
          ['Item', row => <>{row.product?.name || row.title}<span className="admin-sub">{row.notes}</span></>], ['Qty', row => row.quantity], ['Needed by', row => date(row.neededBy)],
          ['', row => <div className="admin-row-actions"><button className="admin-btn admin-btn--ghost admin-btn--sm" onClick={() => setStatus(row._id, 'ordered')}>Mark ordered</button><button className="admin-btn admin-btn--ghost admin-btn--sm" onClick={() => setStatus(row._id, 'planned')}>Back to planned</button></div>],
        ]} />
      </Panel>
    </>}</Loadable>
  </>;
}

export function NotificationsModule() {
  const state = useAdminData('/notifications');
  const [result, setResult] = useState('');
  const [confirm, confirmDialog] = useConfirm();
  const send = async event => {
    event.preventDefault();
    const element = event.currentTarget;
    const form = Object.fromEntries(new FormData(element));
    if (!await confirm({ title: 'Send this message?', message: `“${form.title}” goes to ${form.audience} institutes${form.email ? ' and by email' : ''}. Sent messages cannot be recalled.`, confirmLabel: 'Send message', tone: 'primary' })) return;
    try { const res = await adminApi('/notifications/broadcast', { method: 'POST', body: { ...form, email: form.email === 'on' } }); setResult(`Sent to ${res.recipients} institutes.`); element.reset(); } catch (error) { setResult(error.message); }
  };
  return <>
    {confirmDialog}
    <Panel title="Send a message to institutes">
      <form className="nwa-form" onSubmit={send}>
        <div className="nwa-grid">
          <label>Audience <select name="audience"><option value="approved">All approved</option><option value="pending">Pending approval</option><option value="promo-ending">Free period ending ≤30 days</option><option value="free">On free plan</option><option value="city">One city</option></select></label>
          <label>City (for “one city”) <input name="city" /></label>
          <label className="nwa-span">Title <input name="title" required maxLength={160} /></label>
          <label className="nwa-span">Message <textarea name="body" rows={4} required maxLength={2000} /></label>
          <label>Link (optional) <input name="link" placeholder="/institute-dashboard?tab=membership" /></label>
          <label className="nwa-inline"><input type="checkbox" name="email" /> Also send by email</label>
        </div>
        {result && <p className="nwa-note" role="status">{result}</p>}
        <button className="admin-btn admin-btn--primary">Send</button>
      </form>
    </Panel>
    <Panel title="Admin notifications" actions={<button className="admin-btn admin-btn--ghost admin-btn--sm" onClick={() => adminApi('/notifications/read', { method: 'POST' }).then(state.reload)}>Mark all read</button>}>
      <Loadable state={state}>{rows => <Table rows={rows} empty="No notifications." columns={[
        ['', row => (row.readAt ? '' : '●')], ['Notification', row => <><strong>{row.title}</strong><span className="admin-sub">{row.body}</span></>],
        ['When', row => date(row.createdAt)], ['', row => row.link ? <a className="admin-link" href={row.link}>Open</a> : null],
      ]} />}</Loadable>
    </Panel>
  </>;
}

export function TrafficModule() {
  const [range, setRange] = useState({ from: istToday(-29), to: istToday() });
  const state = useAdminData(`/reports/traffic${query(range)}`);
  return <>
    <DateRange value={range} onChange={setRange} extra={<><CsvButton path={`/reports/traffic${query({ ...range, format: 'csv' })}`} filename="traffic-daily.csv" /><CsvButton path={`/reports/traffic${query({ ...range, format: 'csv', table: 'institutes' })}`} filename="traffic-institutes.csv" /></>} />
    <Loadable state={state}>{data => <>
      <div className="admin-stats nwa-stats">
        <Stat label="Page views" value={data.totals.views.toLocaleString('en-IN')} /><Stat label="Enquiries" value={data.totals.enquiries} />
        <Stat label="Catalogue clicks (referrals)" value={data.totals.siteClicks} /><Stat label="Shares" value={data.totals.shares} /><Stat label="QR downloads" value={data.totals.qrDownloads} />
      </div>
      <Panel title="Institute page views per day"><BarChart data={fillDays(data.daily, data.range.from, data.range.to)} valueKey="views" label="Page views" /></Panel>
      <Panel title="Referral sources"><Table rowKey={row => row.source} rows={data.sources} columns={[['Source', row => row.source], ['Views', row => row.views], ['Enquiries', row => row.enquiries], ['Catalogue clicks', row => row.siteClicks]]} /></Panel>
      <Panel title="Top institutes"><Table rows={data.topInstitutes} columns={[['Institute', row => row.slug ? <a className="admin-link" href={`/institute/${row.slug}`} target="_blank" rel="noopener noreferrer">{row.name}</a> : row.name], ['City', row => row.city], ['Views', row => row.views], ['Enquiries', row => row.enquiries], ['Catalogue clicks', row => row.siteClicks], ['Shares', row => row.shares]]} /></Panel>
    </>}</Loadable>
  </>;
}

export function SettingsModule({ me }) {
  const state = useAdminData('/settings');
  const [message, setMessage] = useState('');
  const [jobs, setJobs] = useState(null);
  const [confirm, confirmDialog] = useConfirm();
  const save = async body => { setMessage(''); try { await adminApi('/settings', { method: 'PUT', body }); setMessage('Settings saved'); state.reload(); } catch (error) { setMessage(error.message); } };
  const general = event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    save({ promoDays: Number(form.get('promoDays')), homepageSlots: Number(form.get('homepageSlots')), instituteDiscountPct: Number(form.get('instituteDiscountPct')), registrationOpen: form.get('registrationOpen') === 'on', autoApprove: form.get('autoApprove') === 'on', foundingPartnerProgram: form.get('foundingPartnerProgram') === 'on', reminderDays: String(form.get('reminderDays')).split(',').map(Number).filter(Boolean) });
  };
  const money = async event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const walletMode = form.get('walletMode');
    const monetizationEnabled = form.get('monetizationEnabled') === 'on';
    const body = { walletMode, monetizationEnabled, lowBalanceThreshold: Number(form.get('lowBalance')), minRecharge: Number(form.get('minRecharge')), maxRecharge: Number(form.get('maxRecharge')) };
    if (walletMode === 'live' && state.data.walletMode !== 'live') {
      const typed = await confirm({ title: 'Switch on live payments?', message: 'Recharges will accept real money from institutes.', confirmLabel: 'Enable live payments', input: { label: 'Confirmation', match: 'ENABLE LIVE PAYMENTS' } });
      if (!typed) return;
      body.confirm = typed;
    } else if (monetizationEnabled && !state.data.monetizationEnabled) {
      const typed = await confirm({ title: 'Switch on monetisation?', message: 'Institutes will be able to spend wallet credit on paid services.', confirmLabel: 'Enable monetisation', input: { label: 'Confirmation', match: 'ENABLE MONETISATION' } });
      if (!typed) return;
      body.confirm = typed;
    }
    save(body);
  };
  const extendAll = async () => {
    const days = Number(await confirm({ title: 'Extend every free period?', message: 'This changes the free promotional period of every approved institute.', confirmLabel: 'Extend for all', tone: 'primary', input: { label: 'Days to add', type: 'number', min: 1, max: 365, defaultValue: '30' } }));
    if (!days) return;
    try { const res = await adminApi('/institutes/bulk/extend-promo', { method: 'POST', body: { days } }); setMessage(`Extended ${res.modified} institutes`); } catch (error) { setMessage(error.message); }
  };
  return <Loadable state={state}>{settings => <>
    {confirmDialog}
    {message && <p className="nwa-note" role="status">{message}</p>}
    <Panel title="Registration & free promotional period">
      <form className="nwa-form" onSubmit={general}>
        <div className="nwa-grid">
          <label>Free promotional period (days) <input name="promoDays" type="number" min="0" max="730" defaultValue={settings.promoDays} /><small>Applies to institutes approved from now on. Existing dates are not changed.</small></label>
          <label>Reminder days before end <input name="reminderDays" defaultValue={(settings.reminderDays || []).join(', ')} /><small>Comma separated, e.g. 30, 14, 7, 1</small></label>
          <label>Homepage partner slots <input name="homepageSlots" type="number" min="0" max="48" defaultValue={settings.homepageSlots} /></label>
          <label>Institute discount (%) <input name="instituteDiscountPct" type="number" min="0" max="90" step="1" required defaultValue={settings.instituteDiscountPct ?? 20} /><small>Off the sale price, approved institutes only. 0 = off.</small></label>
        </div>
        <div className="nwa-checks">
          <label><input type="checkbox" name="registrationOpen" defaultChecked={settings.registrationOpen} /> Registrations open</label>
          <label><input type="checkbox" name="autoApprove" defaultChecked={settings.autoApprove} /> Auto-approve after email verification (never for possible duplicates)</label>
          <label><input type="checkbox" name="foundingPartnerProgram" defaultChecked={settings.foundingPartnerProgram !== false} /> New sign-ups become Founding Partners</label>
        </div>
        <div className="nwa-row"><button className="admin-btn admin-btn--primary">Save</button>{me?.isSuperAdmin && <button type="button" className="admin-btn admin-btn--ghost" onClick={extendAll}>Extend everyone’s free period…</button>}</div>
      </form>
    </Panel>
    <Panel title="Wallet & monetisation (super admin)">
      <p className="nwa-note">Effective wallet mode: <Badge value={settings.effective.walletMode} /> · Monetisation: <Badge value={settings.monetizationEnabled ? 'on' : 'off'} /> · Server live approval (WALLET_LIVE_APPROVED): <Badge value={settings.liveApprovedByEnv ? 'yes' : 'no'} />. Live payments need both this switch and the server flag. Nothing is ever deducted automatically: institutes spend credit only by confirming a purchase.</p>
      <form className="nwa-form" onSubmit={money}>
        <fieldset disabled={!settings.isSuperAdmin} className="nwa-grid">
          <label>Wallet mode <select name="walletMode" defaultValue={settings.walletMode}><option value="disabled">Disabled</option><option value="test">Test (no real money)</option><option value="live">Live</option></select></label>
          <label>Low balance alert (₹) <input name="lowBalance" type="number" min="0" defaultValue={settings.lowBalanceThreshold / 100} /></label>
          <label>Minimum recharge (₹) <input name="minRecharge" type="number" min="1" defaultValue={settings.minRecharge / 100} /></label>
          <label>Maximum recharge (₹) <input name="maxRecharge" type="number" min="1" defaultValue={settings.maxRecharge / 100} /></label>
          <label className="nwa-inline"><input type="checkbox" name="monetizationEnabled" defaultChecked={settings.monetizationEnabled} /> Monetisation launched (live spending allowed)</label>
        </fieldset>
        {settings.isSuperAdmin ? <button className="admin-btn admin-btn--primary">Save money settings</button> : <p className="admin-muted">Only super admins (SUPER_ADMIN_EMAILS on the API server) can change these.</p>}
      </form>
    </Panel>
    <Panel title="Scheduled jobs" actions={<button className="admin-btn admin-btn--ghost admin-btn--sm" onClick={() => adminApi('/jobs/run', { method: 'POST' }).then(setJobs).catch(error => setJobs({ error: error.message }))}>Run now</button>}>
      <p className="admin-muted">Runs hourly: free-period reminders, campaign start/finish, membership expiry, ledger recovery.</p>
      {jobs && <pre className="nwa-pre">{JSON.stringify(jobs, null, 2)}</pre>}
    </Panel>
  </>}</Loadable>;
}

export function AuditModule() {
  const [filters, setFilters] = useState({ action: '', page: 1 });
  const state = useAdminData(`/audit${query({ ...filters, limit: 100 })}`);
  return <Panel title="Audit log" actions={<><select value={filters.action} onChange={event => setFilters({ action: event.target.value, page: 1 })} aria-label="Action"><option value="">All actions</option><option value="wallet.">Wallet</option><option value="payment.">Payments</option><option value="ad.">Advertising</option><option value="admin.">Admin</option><option value="membership.">Memberships</option><option value="institute.">Institutes</option></select><RefreshButton onClick={state.reload} /></>}>
    <Loadable state={state}>{data => <>
      <Table rows={data.items} columns={[['When', row => new Date(row.createdAt).toLocaleString('en-IN')], ['Actor', row => `${row.actor?.kind}: ${row.actor?.label || row.actor?.id || ''}`], ['Action', row => row.action], ['Details', row => <code className="nwa-code">{JSON.stringify(row.details || {}).slice(0, 240)}</code>]]} />
      {data.pages > 1 && <div className="nwa-pager"><button className="admin-btn admin-btn--ghost admin-btn--sm" disabled={data.page <= 1} onClick={() => setFilters({ ...filters, page: data.page - 1 })}>Previous</button><span>Page {data.page} of {data.pages}</span><button className="admin-btn admin-btn--ghost admin-btn--sm" disabled={data.page >= data.pages} onClick={() => setFilters({ ...filters, page: data.page + 1 })}>Next</button></div>}
    </>}</Loadable>
  </Panel>;
}
