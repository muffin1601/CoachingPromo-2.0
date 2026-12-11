"use client";
import { useCallback, useEffect, useState } from 'react';
import { Check, Download, FlaskConical, Info, Loader2, Printer, Receipt, X } from 'lucide-react';
import { instituteApi, downloadFile, formatDate, inr, newIdempotencyKey } from '@/lib/network-client';
import { Notice, useNotice } from './ProfileTabs';
import { useConfirm } from '@/components/ui';

const TYPE_LABELS = { recharge: 'Recharge', ad_purchase: 'Advertising', membership_purchase: 'Membership', service_charge: 'Service charge', admin_credit: 'Credit from CoachingPromo', admin_debit: 'Adjustment', refund: 'Refund' };
const PLACEMENT_LABELS = { homepage_featured: 'Homepage featured listing', featured_banner: 'Featured institute banner', category_page: 'Category page advertisement', premium_placement: 'Premium placement', promo_campaign: 'Promotional campaign' };

function ModeBanner({ settings }) {
  if (settings.walletMode === 'disabled') return <div className="nw-banner"><Info aria-hidden="true" /><div><strong>Paid services are not open yet</strong><p>Your free listing, page, QR code and enquiries are fully active. We’ll let you know before any optional paid services launch — nothing is ever charged automatically.</p></div></div>;
  if (settings.walletMode === 'test') return <div className="nw-banner nw-banner--test"><FlaskConical aria-hidden="true" /><div><strong>Test mode</strong><p>The wallet is being tested. Balances and payments here are test values, not real money.</p></div></div>;
  if (!settings.spendingAllowed) return <div className="nw-banner"><Info aria-hidden="true" /><div><strong>Recharges open, services launching soon</strong><p>You can add credit now; paid services will be available shortly.</p></div></div>;
  return null;
}

function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise(resolve => {
    const script = Object.assign(document.createElement('script'), { src: 'https://checkout.razorpay.com/v1/checkout.js', async: true });
    script.onload = () => resolve(true); script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

// ---------- Wallet ----------

export function WalletTab({ data, readOnly, reload }) {
  const [wallet, setWallet] = useState(null);
  const [txns, setTxns] = useState(null);
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const [notice, wrap] = useNotice();
  const load = useCallback(() => {
    instituteApi('/me/wallet').then(setWallet).catch(() => setWallet(false));
    instituteApi('/me/wallet/transactions?limit=50').then(setTxns).catch(() => setTxns({ items: [] }));
  }, []);
  useEffect(() => { load(); }, [load]);
  if (wallet === null) return <p className="nw-muted">Loading…</p>;
  if (wallet === false) return <p className="nw-error">Could not load wallet.</p>;
  const { settings } = wallet;
  const mode = settings.walletMode;
  const balance = mode === 'disabled' ? 0 : wallet.wallet.balances[mode];

  // Starts checkout; credit is applied only after the server verifies the payment.
  const recharge = async event => {
    event.preventDefault();
    setBusy(true);
    await wrap(async () => {
      const order = await instituteApi('/me/wallet/recharge', { method: 'POST', body: { amount: Number(amount) } });
      if (!(await loadRazorpay())) throw new Error('Could not load the payment window. Check your connection.');
      await new Promise((resolve, reject) => {
        const checkout = new window.Razorpay({
          key: order.keyId, order_id: order.orderId, amount: order.amount, currency: 'INR', name: 'CoachingPromo', description: 'Wallet recharge',
          prefill: { name: data.institute.ownerName, email: data.institute.email, contact: data.institute.phone },
          theme: { color: '#0b1f3a' },
          handler: async response => {
            try {
              let result = await instituteApi('/me/wallet/recharge/confirm', { method: 'POST', body: { orderId: response.razorpay_order_id, paymentId: response.razorpay_payment_id, signature: response.razorpay_signature } });
              for (let attempt = 0; result.status !== 'paid' && attempt < 10; attempt += 1) {
                await new Promise(done => setTimeout(done, 2000));
                result = await instituteApi(`/me/wallet/recharge/${order.orderId}`);
              }
              if (result.status !== 'paid') throw new Error('Payment received and being confirmed. Your balance will update shortly.');
              resolve();
            } catch (error) { reject(error); }
          },
          modal: { ondismiss: () => reject(new Error('Payment cancelled')) },
        });
        checkout.open();
      });
      setAmount(''); load(); reload();
    }, 'Payment confirmed and credited to your wallet.');
    setBusy(false);
  };
  const openReceipt = id => instituteApi(`/me/wallet/transactions/${id}`).then(setReceipt).catch(() => {});

  return <section aria-labelledby="wl-title">
    <header className="nw-dash__head nw-row-between"><div><h1 id="wl-title">Wallet</h1><p className="nw-muted">Prepaid credit for optional advertising and premium services.</p></div>
      <button className="ds-btn ds-btn--outline ds-btn--sm" onClick={() => downloadFile('/me/wallet/transactions?format=csv', 'wallet-transactions.csv')}><Download aria-hidden="true" /> Statement CSV</button></header>
    <ModeBanner settings={settings} />
    <div className="nw-two">
      <div className="nw-card nw-balance"><span>Available balance{mode === 'test' ? ' (test)' : ''}</span><strong>{inr(balance)}</strong>{wallet.wallet.status === 'frozen' && <p className="nw-error">This wallet is on hold. Contact support.</p>}{wallet.wallet.lastRechargeAt && <small className="nw-muted">Last recharge {formatDate(wallet.wallet.lastRechargeAt)}</small>}</div>
      {mode !== 'disabled' && !readOnly && data.institute.status === 'approved' && <form className="nw-card" onSubmit={recharge}>
        <h2>Add credit</h2>
        <div className="nw-chips">{[1000, 2500, 5000, 10000].map(value => <button type="button" key={value} className={Number(amount) === value ? 'is-active' : ''} onClick={() => setAmount(String(value))}>₹{value.toLocaleString('en-IN')}</button>)}</div>
        <label className="nw-field"><span>Amount (₹)</span><input type="number" min={settings.minRecharge / 100} max={settings.maxRecharge / 100} step="1" required value={amount} onChange={event => setAmount(event.target.value)} /></label>
        <Notice state={notice} />
        <button className="ds-btn ds-btn--primary" disabled={busy || !amount}>{busy && <Loader2 className="nw-spin" aria-hidden="true" />} Recharge {amount ? `₹${Number(amount).toLocaleString('en-IN')}` : ''}</button>
        <p className="nw-small nw-muted">Secure payment by Razorpay. Credit is added after the payment is confirmed by the gateway.</p>
      </form>}
    </div>
    <div className="nw-card"><h2>Transactions</h2>
      {!txns ? <p className="nw-muted">Loading…</p> : !txns.items.length ? <p className="nw-muted">No transactions yet.</p> : <div className="nw-table-wrap"><table className="nw-table"><thead><tr><th>Date</th><th>Description</th><th>Amount</th><th>Balance</th><th>Status</th><th><span className="ds-sr-only">Receipt</span></th></tr></thead><tbody>
        {txns.items.map(txn => <tr key={txn._id}><td>{formatDate(txn.createdAt)}</td><td>{TYPE_LABELS[txn.type] || txn.type}<span className="nw-sub">{txn.description}{txn.mode === 'test' ? ' · test' : ''}</span></td>
          <td className={txn.direction === 'credit' ? 'nw-credit' : 'nw-debit'}>{txn.direction === 'credit' ? '+' : '−'}{inr(txn.amount)}</td><td>{txn.balanceAfter == null ? '—' : inr(txn.balanceAfter)}</td>
          <td><span className={`nw-status nw-status--${txn.status}`}>{txn.status}</span></td>
          <td>{txn.status === 'posted' && <button className="ds-btn ds-btn--ghost ds-btn--sm" onClick={() => openReceipt(txn._id)}><Receipt aria-hidden="true" /> Receipt</button>}</td></tr>)}
      </tbody></table></div>}
    </div>
    {receipt && <ReceiptModal receipt={receipt} onClose={() => setReceipt(null)} />}
  </section>;
}

function ReceiptModal({ receipt: { receipt, institute, issuer }, onClose }) {
  return <div className="nw-modal" role="dialog" aria-modal="true" aria-labelledby="rc-title" onMouseDown={event => event.target === event.currentTarget && onClose()}>
    <div className="nw-modal__box nw-receipt nw-print">
      <button type="button" className="nw-modal__close nw-noprint" onClick={onClose} aria-label="Close"><X aria-hidden="true" /></button>
      <header><img src="/logo.webp" alt="CoachingPromo" width="120" height="50" /><div><h2 id="rc-title">{receipt.direction === 'credit' ? 'Credit receipt' : 'Debit advice'}</h2><p>{receipt.receiptNo}</p></div></header>
      {receipt.mode === 'test' && <p className="nw-test-stamp">TEST MODE — NOT A REAL PAYMENT</p>}
      <dl>
        <dt>Date</dt><dd>{new Date(receipt.postedAt || receipt.createdAt).toLocaleString('en-IN')}</dd>
        <dt>Issued to</dt><dd>{institute.name}<br />{institute.ownerName}<br />{institute.address}, {institute.city}, {institute.state}<br />{institute.email} · +91 {institute.phone}</dd>
        <dt>Description</dt><dd>{TYPE_LABELS[receipt.type]} — {receipt.description}</dd>
        <dt>Amount</dt><dd><strong>{inr(receipt.amount)}</strong></dd>
        <dt>Wallet balance after</dt><dd>{inr(receipt.balanceAfter)}</dd>
        {receipt.payment && <><dt>Payment reference</dt><dd>{receipt.payment.gatewayPaymentId}<br /><small>Order {receipt.payment.gatewayOrderId}</small></dd></>}
      </dl>
      <p className="nw-small nw-muted">Issued by {issuer.name}, {issuer.site}. Wallet credit is a prepaid service credit for CoachingPromo services. This is a computer-generated receipt; a GST tax invoice is issued separately where applicable.</p>
      <button type="button" className="ds-btn ds-btn--dark ds-btn--sm nw-noprint" onClick={() => window.print()}><Printer aria-hidden="true" /> Print / save PDF</button>
    </div>
  </div>;
}

// ---------- Advertising ----------

export function AdsTab({ data, readOnly, reload }) {
  const [catalog, setCatalog] = useState(null);
  const [campaigns, setCampaigns] = useState(null);
  const [draft, setDraft] = useState(null);
  const [quote, setQuote] = useState(null);
  const [busy, setBusy] = useState(false);
  const [categories, setCategories] = useState([]);
  const [notice, wrap] = useNotice();
  const [confirm, confirmDialog] = useConfirm();
  const load = useCallback(() => {
    instituteApi('/me/ads/services').then(setCatalog).catch(() => setCatalog({ services: [], settings: {} }));
    instituteApi('/me/ads/campaigns').then(setCampaigns).catch(() => setCampaigns([]));
  }, []);
  useEffect(() => { load(); fetch('/api/categories/all').then(res => res.json()).then(list => setCategories(Array.isArray(list) ? list : list?.categories || [])).catch(() => {}); }, [load]);
  useEffect(() => {
    if (!draft) { setQuote(null); return; }
    const timer = setTimeout(() => instituteApi('/me/ads/quote', { method: 'POST', body: draft }).then(setQuote).catch(error => setQuote({ error: error.message })), 250);
    return () => clearTimeout(timer);
  }, [draft]);
  if (!catalog) return <p className="nw-muted">Loading…</p>;
  const settings = catalog.settings;
  const canBuy = settings.spendingAllowed && !readOnly && data.institute.status === 'approved';
  const buy = async () => {
    if (!quote || quote.error) return;
    if (!await confirm({ title: 'Book this campaign?', message: `${inr(quote.amount)} will be paid from your ${settings.walletMode === 'test' ? 'test ' : ''}wallet for “${quote.service.name}”. If the campaign is not approved you get a full refund.`, confirmLabel: `Pay ${inr(quote.amount)}`, tone: 'primary' })) return;
    setBusy(true);
    const ok = await wrap(async () => { await instituteApi('/me/ads/campaigns', { method: 'POST', body: draft, headers: { 'Idempotency-Key': draft.key } }); load(); reload(); }, 'Campaign booked. It starts after approval.');
    if (ok) setDraft(null);
    setBusy(false);
  };
  const cancel = async id => { if (await confirm({ title: 'Cancel this campaign?', message: 'It stops before it starts and the full amount goes back to your wallet.', confirmLabel: 'Cancel campaign', cancelLabel: 'Keep campaign' })) wrap(async () => { await instituteApi(`/me/ads/campaigns/${id}/cancel`, { method: 'POST' }); load(); reload(); }, 'Campaign cancelled and refunded.'); };
  const today = new Date().toISOString().slice(0, 10);
  return <section aria-labelledby="ad-title">
    <header className="nw-dash__head"><h1 id="ad-title">Advertising</h1><p className="nw-muted">Optional boosts for more visibility. Your free listing stays active either way.</p></header>
    <ModeBanner settings={settings} />
    {confirmDialog}<Notice state={notice} />
    {catalog.services.length > 0 && <div className="nw-plan-grid">{catalog.services.map(service => <div key={service._id} className={`nw-card nw-plan${draft?.serviceId === service._id ? ' is-active' : ''}`}>
      <p className="ds-eyebrow">{PLACEMENT_LABELS[service.placement]}</p><h2>{service.name}</h2><p className="nw-muted">{service.description}</p>
      <p className="nw-price">{inr(service.price)}<small>{service.billingModel === 'per_day' ? ' / day' : ` for ${service.durationDays} days`}</small></p>
      {catalog.discountPct > 0 && <p className="nw-small nw-ok">Your membership saves {catalog.discountPct}%</p>}
      {canBuy && <button className="ds-btn ds-btn--outline ds-btn--sm" onClick={() => setDraft({ serviceId: service._id, days: service.billingModel === 'per_day' ? service.minDays : undefined, startAt: today, key: newIdempotencyKey() })}>Choose</button>}
    </div>)}</div>}
    {!catalog.services.length && <div className="nw-card nw-empty"><p>No advertising options are available yet.</p></div>}
    {draft && <div className="nw-card">
      <h2>Book campaign</h2>
      <div className="nw-form-grid">
        <label className="nw-field"><span>Start date</span><input type="date" min={today} value={draft.startAt} onChange={event => setDraft({ ...draft, startAt: event.target.value })} /></label>
        {draft.days !== undefined && <label className="nw-field"><span>Number of days</span><input type="number" min="1" value={draft.days} onChange={event => setDraft({ ...draft, days: Number(event.target.value) })} /></label>}
        {catalog.services.find(service => service._id === draft.serviceId)?.placement === 'category_page' && <label className="nw-field"><span>Category page</span><select value={draft.targetCategory || ''} onChange={event => setDraft({ ...draft, targetCategory: event.target.value })}><option value="">Choose…</option>{categories.map(item => <option key={item.slug} value={item.slug}>{item.name}</option>)}</select></label>}
        <label className="nw-field"><span>Headline (optional)</span><input maxLength={90} value={draft.headline || ''} onChange={event => setDraft({ ...draft, headline: event.target.value })} placeholder="Admissions open for 2027 batch" /></label>
      </div>
      {quote?.error && <p className="nw-error">{quote.error}</p>}
      {quote && !quote.error && <p className="nw-quote">{quote.days} days · {formatDate(quote.startAt)} – {formatDate(quote.endAt)} · {quote.discountPct ? <><s>{inr(quote.listPrice)}</s> </> : null}<strong>{inr(quote.amount)}</strong>{quote.slotsLeft === 0 && <span className="nw-error"> · No slots free for these dates</span>}</p>}
      <div className="nw-row"><button className="ds-btn ds-btn--primary" disabled={busy || !quote || quote.error || quote.slotsLeft === 0} onClick={buy}>{busy && <Loader2 className="nw-spin" aria-hidden="true" />} Pay from wallet</button><button className="ds-btn ds-btn--ghost" onClick={() => setDraft(null)}>Cancel</button></div>
    </div>}
    <div className="nw-card"><h2>Your campaigns</h2>
      {!campaigns ? <p className="nw-muted">Loading…</p> : !campaigns.length ? <p className="nw-muted">No campaigns yet.</p> : <div className="nw-table-wrap"><table className="nw-table"><thead><tr><th>Service</th><th>Dates</th><th>Status</th><th>Impressions</th><th>Clicks</th><th>CTR</th><th>Spent</th><th><span className="ds-sr-only">Actions</span></th></tr></thead><tbody>
        {campaigns.map(item => <tr key={item._id}><td>{item.service?.name}{item.mode === 'test' && <span className="nw-sub">test</span>}</td><td>{formatDate(item.startAt)} – {formatDate(item.endAt)}</td><td><span className={`nw-status nw-status--${item.status}`}>{item.status.replace('_', ' ')}</span>{item.reviewNote && <span className="nw-sub">{item.reviewNote}</span>}</td>
          <td>{item.impressions.toLocaleString('en-IN')}</td><td>{item.clicks.toLocaleString('en-IN')}</td><td>{item.ctr}%</td><td>{inr(item.amount)}</td>
          <td>{!readOnly && ['pending_approval', 'scheduled'].includes(item.status) && new Date(item.startAt) > new Date() && <button className="ds-btn ds-btn--ghost ds-btn--sm" onClick={() => cancel(item._id)}>Cancel</button>}</td></tr>)}
      </tbody></table></div>}
    </div>
  </section>;
}

// ---------- Membership ----------

export function MembershipTab({ readOnly, reload }) {
  const [info, setInfo] = useState(null);
  const [notice, wrap] = useNotice();
  const [confirm, confirmDialog] = useConfirm();
  const load = useCallback(() => instituteApi('/me/membership').then(setInfo).catch(() => setInfo(false)), []);
  useEffect(() => { load(); }, [load]);
  if (info === null) return <p className="nw-muted">Loading…</p>;
  if (info === false) return <p className="nw-error">Could not load memberships.</p>;
  const trial = code => wrap(async () => { await instituteApi('/me/membership/trial', { method: 'POST', body: { plan: code } }); await load(); reload(); }, 'Your free trial has started.');
  const buy = async plan => {
    if (!await confirm({ title: `Upgrade to ${plan.name}?`, message: `${inr(plan.yourPrice)} will be paid from your ${info.settings.walletMode === 'test' ? 'test ' : ''}wallet for ${plan.durationDays} days. It does not renew automatically.`, confirmLabel: `Pay ${inr(plan.yourPrice)}`, tone: 'primary' })) return;
    wrap(async () => { await instituteApi('/me/membership/purchase', { method: 'POST', body: { plan: plan.code }, headers: { 'Idempotency-Key': newIdempotencyKey() } }); await load(); reload(); }, `${plan.name} is now active.`);
  };
  const paidPlans = info.plans.filter(plan => plan.code !== 'free');
  return <section aria-labelledby="mb-title">
    <header className="nw-dash__head"><h1 id="mb-title">Membership</h1><p className="nw-muted">Current plan: <strong>{info.current.name}</strong>{info.current.endsAt ? ` · until ${formatDate(info.current.endsAt)}` : ''}{info.current.isTrial ? ' (trial)' : ''}. Memberships never renew or charge automatically.</p></header>
    <ModeBanner settings={info.settings} />
    {confirmDialog}<Notice state={notice} />
    <div className="nw-card"><h2>Always free</h2><ul className="nw-features">{['Public institute page & directory listing', 'QR code, share links & partner badge', 'Enquiries inbox & CSV export', 'Product selection & basic requirement planning', 'Visitor statistics (30 days)', 'Download all your data'].map(item => <li key={item}><Check aria-hidden="true" /> {item}</li>)}</ul></div>
    {paidPlans.length > 0 ? <div className="nw-plan-grid">{paidPlans.map(plan => {
      const current = info.current.code === plan.code;
      return <div key={plan._id} className={`nw-card nw-plan${current ? ' is-active' : ''}`}>
        <h2>{plan.name}</h2><p className="nw-muted">{plan.description}</p>
        <p className="nw-price">{plan.yourPrice !== plan.periodPrice && <s>{inr(plan.periodPrice)}</s>} {inr(plan.yourPrice)}<small> / {plan.durationDays} days</small></p>
        {info.foundingPartner && plan.foundingDiscountPct > 0 && <p className="nw-small nw-ok">Founding Partner discount: {plan.foundingDiscountPct}% off</p>}
        <ul className="nw-features">{plan.featureLabels.map(label => <li key={label}><Check aria-hidden="true" /> {label}</li>)}<li><Check aria-hidden="true" /> Up to {plan.limits.selectedProducts} products, {plan.limits.requirements} requirements, {plan.limits.offers} offers</li>{plan.adBenefits?.discountPct > 0 && <li><Check aria-hidden="true" /> {plan.adBenefits.discountPct}% off advertising</li>}</ul>
        {current ? <p className="nw-ok">Your current plan</p> : !readOnly && <div className="nw-row nw-wrap">
          {plan.trialAvailable && <button className="ds-btn ds-btn--outline ds-btn--sm" onClick={() => trial(plan.code)}>Start {plan.trialDays}-day free trial</button>}
          {info.settings.spendingAllowed && <button className="ds-btn ds-btn--primary ds-btn--sm" onClick={() => buy(plan)}>Upgrade</button>}
        </div>}
      </div>;
    })}</div> : <div className="nw-card nw-empty"><p>Premium memberships are coming soon.</p></div>}
    {info.history.length > 0 && <div className="nw-card"><h2>History</h2><div className="nw-table-wrap"><table className="nw-table"><thead><tr><th>Plan</th><th>From</th><th>To</th><th>Source</th><th>Paid</th><th>Status</th></tr></thead><tbody>
      {info.history.map(item => <tr key={item._id}><td>{item.planCode}</td><td>{formatDate(item.startAt)}</td><td>{formatDate(item.endAt)}</td><td>{item.source}</td><td>{inr(item.amount)}{item.mode === 'test' ? ' (test)' : ''}</td><td>{item.status}</td></tr>)}
    </tbody></table></div></div>}
  </section>;
}
