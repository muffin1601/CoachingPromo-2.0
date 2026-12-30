"use client";
import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, BadgeCheck, Bell, Building2, ClipboardList, ClipboardCheck, Crown, ShoppingBag, ExternalLink, Eye, Inbox, LayoutDashboard, LogOut, Megaphone, Package, QrCode, Share2, Tag, TrendingUp, Wallet, Clock, Download, MousePointerClick } from 'lucide-react';
import { getSession, clearSession, instituteApi, downloadFile, formatDate, inr } from '@/lib/network-client';
import { ProfileTab, ShareTab, OffersTab } from './ProfileTabs';
import { ProductsTab, RequirementsTab, EnquiriesTab, StatsTab } from './PlanningTabs';
import { WalletTab, AdsTab, MembershipTab } from './MoneyTabs';
import InstituteServices from '@/react-source/components/Enquiry/InstituteServices';
import MyRequests from '@/react-source/components/Enquiry/MyRequests';
import { useCart } from '@/react-source/context/CartContext';

const TABS = [
  ['overview', 'Overview', LayoutDashboard],
  // Ordering from CoachingPromo: catalogue + cart + enquiry, and request status.
  ['catalogue', 'CoachingPromo catalogue', ShoppingBag], ['requests', 'My requests', ClipboardCheck],
  ['profile', 'Profile & page', Building2], ['share', 'Share & QR', QrCode],
  ['products', 'Products', Package], ['requirements', 'Requirement planner', ClipboardList], ['offers', 'Offers', Tag],
  ['enquiries', 'Enquiries', Inbox], ['stats', 'Visitor statistics', TrendingUp], ['wallet', 'Wallet', Wallet],
  ['ads', 'Advertising', Megaphone], ['membership', 'Membership', Crown], ['notifications', 'Notifications', Bell],
];

export default function DashboardApp() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTabState] = useState('overview');
  const { cartCount } = useCart();

  const load = useCallback(async () => {
    try { setData(await instituteApi('/me')); setError(''); } catch (loadError) { setError(loadError.message); }
  }, []);
  useEffect(() => {
    if (!getSession()?.token) { window.location.replace(`/institutes/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`); return; }
    const initial = new URLSearchParams(window.location.search).get('tab');
    if (TABS.some(([key]) => key === initial)) setTabState(initial);
    load();
  }, [load]);
  const setTab = key => {
    setTabState(key);
    // Only the tab survives a tab change: drop the catalogue's own view/filter parameters.
    const url = new URL(window.location.pathname, window.location.origin); url.searchParams.set('tab', key); window.history.replaceState(null, '', url);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const logout = () => { clearSession(); window.location.href = '/institutes/login'; };

  if (error && !data) return <div className="ds-container nw-dash-error"><p className="nw-error" role="alert">{error}</p><button className="ds-btn ds-btn--outline" onClick={load}>Try again</button></div>;
  if (!data) return <p role="status" className="nw-loading">Loading your dashboard…</p>;
  const inst = data.institute;
  const readOnly = ['rejected', 'suspended', 'archived'].includes(inst.status);
  const ctx = { data, reload: load, setTab, readOnly };

  return <div className="nw-dash">
    <aside className="nw-dash__side">
      <div className="nw-dash__brand">
        <span className="nw-logo">{inst.logo ? <img src={inst.logo} alt="" width="44" height="44" /> : <span aria-hidden="true">{inst.name.slice(0, 1)}</span>}</span>
        <span><strong>{inst.name}</strong><small>{inst.city}</small></span>
      </div>
      <nav aria-label="Dashboard"><ul>{TABS.map(([key, label, Icon]) => <li key={key}><button type="button" className={tab === key ? 'is-active' : ''} aria-current={tab === key ? 'page' : undefined} onClick={() => setTab(key)}><Icon aria-hidden="true" /><span>{label}</span>{key === 'enquiries' && data.counts.enquiriesNew > 0 && <em>{data.counts.enquiriesNew}</em>}{key === 'notifications' && data.counts.unreadNotifications > 0 && <em>{data.counts.unreadNotifications}</em>}{key === 'catalogue' && cartCount > 0 && <em aria-label={`${cartCount} in cart`}>{cartCount}</em>}</button></li>)}</ul></nav>
      <div className="nw-dash__side-foot">
        {inst.status === 'approved' && <a href={data.publicUrl} target="_blank" rel="noopener noreferrer" className="ds-btn ds-btn--outline ds-btn--sm ds-btn--block"><ExternalLink aria-hidden="true" /> View public page</a>}
        <button type="button" className="ds-btn ds-btn--ghost ds-btn--sm" onClick={logout}><LogOut aria-hidden="true" /> Sign out</button>
      </div>
    </aside>
    <main className="nw-dash__main">
      <StatusBanner data={data} reload={load} />
      {tab === 'overview' && <Overview {...ctx} />}
      {tab === 'catalogue' && <InstituteServices readOnly={readOnly} onViewRequests={() => setTab('requests')} />}
      {tab === 'requests' && <section aria-labelledby="rq-title"><header className="nw-dash__head"><h1 id="rq-title">My requests to CoachingPromo</h1><p className="nw-muted">Enquiries you sent from your cart, with their latest status.</p></header><MyRequests onBrowse={() => setTab('catalogue')} /></section>}
      {tab === 'profile' && <ProfileTab {...ctx} />}
      {tab === 'share' && <ShareTab {...ctx} />}
      {tab === 'products' && <ProductsTab {...ctx} />}
      {tab === 'requirements' && <RequirementsTab {...ctx} />}
      {tab === 'offers' && <OffersTab {...ctx} />}
      {tab === 'enquiries' && <EnquiriesTab {...ctx} />}
      {tab === 'stats' && <StatsTab {...ctx} />}
      {tab === 'wallet' && <WalletTab {...ctx} />}
      {tab === 'ads' && <AdsTab {...ctx} />}
      {tab === 'membership' && <MembershipTab {...ctx} />}
      {tab === 'notifications' && <NotificationsTab {...ctx} />}
    </main>
  </div>;
}

function StatusBanner({ data, reload }) {
  const inst = data.institute;
  const [code, setCode] = useState('');
  const [message, setMessage] = useState('');
  const verify = async event => {
    event.preventDefault();
    try { await instituteApi('/auth/verify-email', { method: 'POST', body: { code } }); setMessage(''); reload(); } catch (error) { setMessage(error.message); }
  };
  const resend = async () => { try { const result = await instituteApi('/auth/resend-otp', { method: 'POST' }); setMessage(result.devOtp ? `Development code: ${result.devOtp}` : 'A new code has been sent to your email.'); } catch (error) { setMessage(error.message); } };
  return <>
    {!inst.emailVerified && <div className="nw-banner nw-banner--warn"><AlertTriangle aria-hidden="true" /><div><strong>Verify your email</strong><p>Enter the 6-digit code we emailed to {inst.email}.</p>
      <form className="nw-otp nw-otp--inline" onSubmit={verify}><input aria-label="Verification code" value={code} onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" placeholder="6-digit code" /><button className="ds-btn ds-btn--dark ds-btn--sm" disabled={code.length !== 6}>Verify</button><button type="button" className="nw-link" onClick={resend}>Resend code</button></form>
      {message && <p className="nw-small" role="status">{message}</p>}</div></div>}
    {inst.status === 'pending' && <div className="nw-banner"><Clock aria-hidden="true" /><div><strong>Awaiting approval</strong><p>Your page goes live once our team approves it, usually within one working day. Complete your profile meanwhile.</p></div></div>}
    {['rejected', 'suspended', 'archived'].includes(inst.status) && <div className="nw-banner nw-banner--danger"><AlertTriangle aria-hidden="true" /><div><strong>Your listing is {inst.status}</strong><p>{inst.statusReason || 'Contact CoachingPromo support for details.'} You can still view and download your data.</p></div></div>}
  </>;
}

function Overview({ data, setTab }) {
  const inst = data.institute;
  const promo = data.promo;
  const checklist = [
    ['Upload your logo', Boolean(inst.logo), 'profile'], ['Add a description', (inst.description || '').length > 40, 'profile'],
    ['Add a cover banner', Boolean(inst.cover), 'profile'], ['Choose products you use', data.counts.selectedProducts > 0, 'products'],
    ['Publish an offer', data.counts.offers > 0, 'offers'], ['Share your page link', inst.counters?.pageViews > 0, 'share'],
  ];
  const done = checklist.filter(([, ok]) => ok).length;
  return <section aria-labelledby="ov-title">
    <header className="nw-dash__head"><h1 id="ov-title">Welcome, {inst.ownerName.split(' ')[0]}</h1><p className="nw-muted">Here’s how {inst.name} is doing on CoachingPromo.</p></header>
    <div className="nw-tiles">
      <Tile icon={Eye} label="Page views (all time)" value={(inst.counters?.pageViews || 0).toLocaleString('en-IN')} onClick={() => setTab('stats')} />
      <Tile icon={Inbox} label="New enquiries" value={data.counts.enquiriesNew} onClick={() => setTab('enquiries')} />
      <Tile icon={MousePointerClick} label="Catalogue clicks" value={(inst.counters?.siteClicks || 0).toLocaleString('en-IN')} onClick={() => setTab('stats')} />
      <Tile icon={Crown} label="Membership" value={data.access.plan.name} onClick={() => setTab('membership')} />
    </div>
    <div className="nw-two">
      <div className="nw-card">
        <h2>Free promotional period</h2>
        {promo.endAt ? <>
          <p className="nw-big">{promo.active ? `${promo.daysLeft} days left` : 'Ended'}</p>
          <p className="nw-muted">{formatDate(promo.startAt)} – {formatDate(promo.endAt)}</p>
          <div className="nw-progress" aria-hidden="true"><span style={{ width: `${promo.active ? Math.max(4, 100 - (promo.daysLeft / Math.max(1, (new Date(promo.endAt) - new Date(promo.startAt)) / 86400000)) * 100) : 100}%` }} /></div>
          <p className="nw-small">{promo.active ? 'You get free homepage promotion during this period.' : 'Your page and directory listing stay free. Optional paid services are available for extra visibility.'} Nothing is ever charged automatically.</p>
        </> : <p className="nw-muted">Starts when your institute is approved.</p>}
      </div>
      <div className="nw-card">
        <h2>Make your page stand out <small className="nw-muted">{done}/{checklist.length}</small></h2>
        <ul className="nw-checklist">{checklist.map(([label, ok, target]) => <li key={label} className={ok ? 'is-done' : ''}><BadgeCheck aria-hidden="true" /><button type="button" className="nw-link" onClick={() => setTab(target)}>{label}</button></li>)}</ul>
      </div>
    </div>
    <div className="nw-card nw-cta-card">
      <ShoppingBag aria-hidden="true" />
      <div><h2>Need promotional products for your institute?</h2><p className="nw-muted">Browse T-shirts, bags, diaries and more, add what you need to your cart and send us one enquiry. No online payment.</p></div>
      <button type="button" className="ds-btn ds-btn--primary" onClick={() => setTab('catalogue')}>Browse the catalogue</button>
    </div>
    <div className="nw-card nw-cta-card">
      <Share2 aria-hidden="true" />
      <div><h2>Share your page to get more enquiries</h2><p className="nw-muted">Institutes that share their link on WhatsApp and print the QR on posters get the most visitors.</p></div>
      <button type="button" className="ds-btn ds-btn--primary" onClick={() => setTab('share')}>Open share tools</button>
    </div>
    <div className="nw-card nw-row-between">
      <div><h2>Your data</h2><p className="nw-muted">Download your profile, enquiries and records any time — always free.</p></div>
      <button type="button" className="ds-btn ds-btn--outline" onClick={() => downloadFile('/me/export', `coachingpromo-${inst.slug}-data.json`)}><Download aria-hidden="true" /> Download my data</button>
    </div>
    {data.settings.walletMode !== 'disabled' && <p className="nw-small nw-muted">Wallet balance: {inr(data.wallet.balances[data.settings.walletMode])}{data.settings.walletMode === 'test' ? ' (test mode)' : ''}</p>}
  </section>;
}

function Tile({ icon: Icon, label, value, onClick }) {
  return <button type="button" className="nw-tile" onClick={onClick}><Icon aria-hidden="true" /><span>{label}</span><strong>{value}</strong></button>;
}

function NotificationsTab({ reload, setTab }) {
  const open = link => {
    const url = new URL(link, window.location.origin);
    if (url.pathname === '/institute-dashboard') setTab(url.searchParams.get('tab') || 'overview');
    else window.location.href = url.pathname + url.search;
  };
  const [items, setItems] = useState(null);
  useEffect(() => {
    instituteApi('/me/notifications').then(list => { setItems(list); if (list.some(item => !item.readAt)) instituteApi('/me/notifications/read', { method: 'POST', body: {} }).then(reload); }).catch(() => setItems([]));
  }, [reload]);
  return <section aria-labelledby="nt-title">
    <header className="nw-dash__head"><h1 id="nt-title">Notifications</h1></header>
    {!items ? <p className="nw-muted">Loading…</p> : !items.length ? <div className="nw-card nw-empty"><Bell aria-hidden="true" /><p>No notifications yet.</p></div>
      : <ul className="nw-notes">{items.map(item => <li key={item._id} className={item.readAt ? '' : 'is-unread'}><div><strong>{item.title}</strong><p>{item.body}</p><small>{formatDate(item.createdAt)}</small></div>{item.link?.startsWith('/') && <button type="button" className="nw-link" onClick={() => open(item.link)}>Open</button>}</li>)}</ul>}
  </section>;
}
