"use client";
import Link from 'next/link';
import { ArrowRight, BadgePercent, Building2, CheckCircle2, Megaphone, MessageSquareText, QrCode, Sparkles } from 'lucide-react';

// Homepage "Register your institute free" announcement: a slim bar above the
// hero and a benefits band below it. Figures come from the live Network
// settings (discount %, free promotion days). If they could not be loaded,
// those claims are left out rather than guessed; if registration is closed,
// nothing is shown.
const REGISTER = '/institutes/register';
const track = (placement) => window.gtag?.('event', 'register_cta_click', { placement });

export function RegisterAnnouncementBar({ offer }) {
  if (!offer || offer.registrationOpen === false) return null;
  const pct = Number(offer.instituteDiscountPct) || 0;
  return <div className="cp-announce" role="region" aria-label="Institute registration offer">
    <div className="ds-container cp-announce__inner">
      <Sparkles aria-hidden="true" className="cp-announce__icon" />
      <p><strong>Institutes: register free</strong><span className="cp-announce__extra"> and get a free institute page{pct > 0 ? <>, plus <b>{pct}% off</b> every CoachingPromo order</> : ''}.</span></p>
      <Link href={`${REGISTER}?ref=home-announcement`} className="cp-announce__cta" onClick={() => track('home-announcement')}>Register free <ArrowRight aria-hidden="true" /></Link>
    </div>
  </div>;
}

export default function RegisterAnnouncement({ offer }) {
  if (!offer || offer.registrationOpen === false) return null;
  const pct = Number(offer.instituteDiscountPct) || 0;
  const days = Number(offer.promoDays) || 0;
  const benefits = [
    [Building2, 'Free institute page', 'Your own page in the CoachingPromo directory, ready to share.'],
    days > 0 && [Megaphone, `${days} days free promotion`, 'Featured to visitors on the CoachingPromo homepage.'],
    [MessageSquareText, 'Student enquiries', 'Students and parents contact you directly from your page.'],
    [QrCode, 'QR code & partner badge', 'Print it on posters, prospectuses and your website.'],
    pct > 0 && [BadgePercent, `${pct}% off every order`, 'On all CoachingPromo products, once your institute is approved.'],
  ].filter(Boolean);
  return <section className="cp-register-band" aria-labelledby="home-register-title">
    <div className="ds-container cp-register-band__inner">
      <div className="cp-register-band__copy">
        <p className="cp-register-band__eyebrow"><Sparkles aria-hidden="true" /> Free for coaching institutes, schools &amp; colleges</p>
        <h2 id="home-register-title">Register your institute <em>free</em>{pct > 0 ? <> and save {pct}% on every order</> : null}</h2>
        <p>Join the CoachingPromo Institute Network to get more students and better prices on your merchandise. It takes about two minutes, and there is nothing to pay.</p>
        <div className="cp-register-band__actions">
          <Link href={`${REGISTER}?ref=home-band`} className="ds-btn ds-btn--primary ds-btn--lg" onClick={() => track('home-band')}>Register your institute free <ArrowRight aria-hidden="true" /></Link>
          <Link href="/institutes/login" className="cp-register-band__signin">Already registered? Sign in</Link>
        </div>
        <p className="cp-register-band__fine"><CheckCircle2 aria-hidden="true" /> No payment, no card. Nothing is ever charged automatically.</p>
      </div>
      <ul className="cp-register-band__list">
        {benefits.map(([Icon, title, text]) => <li key={title}><Icon aria-hidden="true" /><span><strong>{title}</strong><small>{text}</small></span></li>)}
      </ul>
    </div>
  </section>;
}
