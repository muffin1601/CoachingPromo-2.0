"use client";
import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, Facebook, Linkedin, Mail, MessageCircle, QrCode, Send, Share2, X } from 'lucide-react';
import { track } from '@/lib/network-client';
import useFormReady from '@/react-source/utils/useFormReady';
import FormStatus from '@/react-source/components/FormStatus';

// Records one page view per browser session, attributed to ?ref=<source>.
export function ViewTracker({ slug }) {
  useEffect(() => {
    const key = `cp-iv:${slug}`;
    try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, '1'); } catch { /* private mode */ }
    const source = new URLSearchParams(window.location.search).get('ref') || (document.referrer && !document.referrer.includes(window.location.host) ? (/google|bing|duckduckgo|yahoo/.test(document.referrer) ? 'search' : 'other') : 'direct');
    track({ slug, event: 'view', source });
  }, [slug]);
  return null;
}

// Catalogue links on an institute page count as referral traffic to CoachingPromo.
export function CatalogueLink({ slug, href, className, children }) {
  return <a href={href} className={className} onClick={() => track({ slug, event: 'site_click', source: 'direct' })}>{children}</a>;
}

export function ShareBar({ slug, name, url }) {
  const [copied, setCopied] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [canShare, setCanShare] = useState(false);
  useEffect(() => { setCanShare(typeof navigator.share === 'function'); }, []);
  const withRef = source => `${url}?ref=${source}`;
  const text = `Visit ${name} on CoachingPromo`;
  const links = [
    ['whatsapp', 'WhatsApp', MessageCircle, `https://wa.me/?text=${encodeURIComponent(`${text}: ${withRef('whatsapp')}`)}`],
    ['facebook', 'Facebook', Facebook, `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(withRef('facebook'))}`],
    ['linkedin', 'LinkedIn', Linkedin, `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(withRef('linkedin'))}`],
    ['x', 'X', Send, `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(withRef('x'))}`],
    ['email', 'Email', Mail, `mailto:?subject=${encodeURIComponent(text)}&body=${encodeURIComponent(withRef('email'))}`],
  ];
  const copy = async () => {
    try { await navigator.clipboard.writeText(withRef('copy')); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* clipboard blocked */ }
    track({ slug, event: 'share', source: 'copy' });
  };
  const nativeShare = async () => {
    try { await navigator.share({ title: name, text, url: withRef('other') }); track({ slug, event: 'share', source: 'other' }); } catch { /* cancelled */ }
  };
  return <div className="nw-share">
    <p className="nw-share__label"><Share2 aria-hidden="true" /> Share this page</p>
    <div className="nw-share__row">
      {links.map(([source, label, Icon, href]) => <a key={source} className={`nw-share__btn nw-share__btn--${source}`} href={href} target="_blank" rel="noopener noreferrer" onClick={() => track({ slug, event: 'share', source })} aria-label={`Share on ${label}`}><Icon aria-hidden="true" /><span>{label}</span></a>)}
      <button type="button" className="nw-share__btn" onClick={copy} aria-label={copied ? "Link copied" : "Copy link"}>{copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}<span>{copied ? 'Copied' : 'Copy link'}</span></button>
      <button type="button" className="nw-share__btn" onClick={() => setQrOpen(true)} aria-label="Show QR code"><QrCode aria-hidden="true" /><span>QR code</span></button>
      {canShare && <button type="button" className="nw-share__btn nw-share__btn--native" onClick={nativeShare} aria-label="More sharing options"><Share2 aria-hidden="true" /><span>More</span></button>}
    </div>
    {qrOpen && <div className="nw-modal" role="dialog" aria-modal="true" aria-labelledby="qr-title" onMouseDown={event => event.target === event.currentTarget && setQrOpen(false)} onKeyDown={event => event.key === 'Escape' && setQrOpen(false)}>
      <div className="nw-modal__box nw-modal__box--sm">
        <button type="button" className="nw-modal__close" onClick={() => setQrOpen(false)} aria-label="Close" autoFocus><X aria-hidden="true" /></button>
        <h2 id="qr-title">Scan to open this page</h2>
        <img src={`/api/network/public/institutes/${slug}/qr.svg`} alt={`QR code for ${name}`} width="240" height="240" className="nw-qr" />
        <a className="ds-btn ds-btn--outline ds-btn--sm" href={`/api/network/public/institutes/${slug}/qr.png?download=1`} download><Download aria-hidden="true" /> Download PNG</a>
      </div>
    </div>}
  </div>;
}

export function EnquiryForm({ slug, name, offers = [] }) {
  const ready = useFormReady();
  const sending = useRef(false); // a quick double click can beat the disabled button
  const [state, setState] = useState('idle');
  const [error, setError] = useState('');
  const submit = async event => {
    event.preventDefault();
    if (sending.current) return;
    sending.current = true;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const source = new URLSearchParams(window.location.search).get('ref') || 'direct';
    setState('sending'); setError('');
    try {
      const response = await fetch(`/api/network/public/institutes/${encodeURIComponent(slug)}/enquiries`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...fields, source }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Could not send your enquiry.');
      // The backend normally sends the CRM copy; otherwise send it from here,
      // tagged with the institute. Only for enquiries the backend stored (it returns no id for spam-trap hits).
      if (data.id && data.crm !== 'queued') {
        const message = [`Institute: ${name} (${slug})`, fields.interest && `Interested in: ${fields.interest}`, `Referral source: ${source}`, fields.message && `Message: ${fields.message}`].filter(Boolean).join('\n');
        fetch('/api/crm', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
          body: JSON.stringify({ name: fields.name, phone: fields.phone, email: fields.email, message, productName: fields.interest || undefined, category: `Institute: ${name}`, formName: 'Institute page enquiry', pageUrl: window.location.href, externalId: `institute-enquiry-${data.id}` }),
        }).then(res => { if (!res.ok) console.error('CRM institute enquiry copy failed', res.status); })
          .catch(err => console.error('CRM institute enquiry copy failed', err?.message));
      }
      setState('sent');
    } catch (submitError) { setError(submitError instanceof TypeError ? 'We could not send your enquiry. Please check your connection and try again.' : submitError.message); setState('idle'); } finally { sending.current = false; }
  };
  if (state === 'sent') return <div className="nw-enquiry nw-enquiry--done" role="status"><Check aria-hidden="true" /><h3>Enquiry sent</h3><p>{name} will contact you soon.</p></div>;
  return <form className="nw-enquiry" method="post" onSubmit={submit} id="enquire">
    <h2>Send an enquiry</h2>
    <p className="nw-muted">Your details go directly to {name}.</p>
    <label className="nw-field"><span>Your name</span><input name="name" required maxLength={100} autoComplete="name" /></label>
    <label className="nw-field"><span>Mobile number</span><input name="phone" required inputMode="tel" pattern="[0-9+\s\-]{10,15}" autoComplete="tel" /></label>
    <label className="nw-field"><span>Email <small>(optional)</small></span><input name="email" type="email" maxLength={160} autoComplete="email" /></label>
    {offers.length > 0 && <label className="nw-field"><span>Interested in</span><select name="interest" defaultValue=""><option value="">General enquiry</option>{offers.map(offer => <option key={offer._id} value={offer.title}>{offer.title}</option>)}</select></label>}
    <label className="nw-field"><span>Message</span><textarea name="message" rows={3} maxLength={1500} placeholder="Course, batch timing, fees…" /></label>
    <input type="text" name="website_url" tabIndex={-1} autoComplete="off" className="nw-hp" aria-hidden="true" />
    {error && <p className="nw-error" role="alert">{error}</p>}
    <button type="submit" className="ds-btn ds-btn--primary ds-btn--block" autoComplete="off" disabled={!ready || state === 'sending'}>{state === 'sending' ? 'Sending…' : 'Send enquiry'}</button>
    <FormStatus ready={ready} />
  </form>;
}

// Homepage Education Partners: counts impressions once per view, and clicks.
export function PartnerImpressions({ ids, campaigns }) {
  useEffect(() => {
    if (ids.length) track({ event: 'hp_impression', ids });
    if (campaigns.length) track({ event: 'ad_impression', campaigns });
  }, [ids, campaigns]);
  return null;
}
