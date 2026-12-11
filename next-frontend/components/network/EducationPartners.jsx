"use client";
import { useMemo } from 'react';
import Link from 'next/link';
import { ArrowRight, BadgeCheck, MapPin } from 'lucide-react';
import { PartnerImpressions } from './InstituteClient';
import { track } from '@/lib/network-client';

// Homepage "Education Partners": admin-pinned, featured and rotating partner
// institutes, plus the registration call to action that drives sign-ups.
export default function EducationPartners({ data }) {
  const partners = data?.partners || [];
  const ids = useMemo(() => partners.map(item => item._id), [partners]);
  const campaigns = useMemo(() => partners.map(item => item.campaign).filter(Boolean), [partners]);
  return <section className="ds-section nw-home" aria-labelledby="home-network-title">
    <PartnerImpressions ids={ids} campaigns={campaigns} />
    <div className="ds-container">
      <div className="ds-section-head">
        <div>
          <p className="ds-eyebrow">CoachingPromo Institute Network</p>
          <h2 id="home-network-title" className="ds-title">Our Education Partners</h2>
          <p className="ds-lead">{data?.total ? `${data.total.toLocaleString('en-IN')} coaching institutes, schools and training centres are listed on CoachingPromo.` : 'Coaching institutes, schools and training centres listed on CoachingPromo.'} Visit their pages or list your own institute for free.</p>
        </div>
        <Link href="/institutes" className="ds-link">Browse all institutes <ArrowRight aria-hidden="true" /></Link>
      </div>
      {partners.length > 0 && <ul className="nw-home__grid">{partners.map(item => <li key={item._id}>
        <Link href={`/institute/${item.slug}?ref=homepage`} className="nw-home__card" onClick={() => { track({ id: item._id, event: 'hp_click', source: 'homepage' }); if (item.campaign) track({ event: 'ad_click', campaign: item.campaign }); }}>
          <span className="nw-logo">{item.logo ? <img src={item.logo} alt="" width="56" height="56" loading="lazy" decoding="async" /> : <span aria-hidden="true">{item.name.slice(0, 1)}</span>}</span>
          <span className="nw-home__text"><strong>{item.name}</strong><small><MapPin aria-hidden="true" /> {item.city}</small></span>
          {item.placement !== 'rotation' && <span className="nw-home__tag">{item.placement === 'pinned' ? <BadgeCheck aria-label="Partner" /> : 'Featured'}</span>}
        </Link>
      </li>)}</ul>}
      <div className="nw-home__cta">
        <div><strong>Run a coaching institute or school?</strong><span>Get a free page, QR code, partner badge and enquiries from students.</span></div>
        <Link href="/institutes/register?ref=homepage" className="ds-btn ds-btn--primary">Register your institute free</Link>
      </div>
    </div>
  </section>;
}
