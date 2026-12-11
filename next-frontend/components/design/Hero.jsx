"use client";
import { useState, lazy, Suspense } from 'react';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight, CheckCircle2, PhoneCall } from 'lucide-react';
const EnquiryModal = lazy(() => import('@/react-source/components/EnquiryModal'));

const tiles = [
  ['/categories/apparel-accessories', '/assets/category/apparel.webp', 'Custom apparel for institutes, staff and students', 'Apparel'],
  ['/categories/bags', '/assets/category/bag.webp', 'Custom logo bags for students and faculty', 'Bags'],
  ['/categories/promotional-items', '/assets/category/promotional-items.webp', 'Promotional products and branded gifting', 'Gifts & awards'],
];

export default function Hero({ productCount = 0 }) {
  const [quoteOpen, setQuoteOpen] = useState(false);
  const points = [
    productCount > 0 ? `${Math.floor(productCount / 10) * 10}+ customisable products` : 'Customisable products',
    'Logo printing & embroidery',
    'Bulk and multi-branch orders',
    'Delivery across India',
  ];
  return <>
    <section className="ds-hero" aria-labelledby="home-hero-title">
      <div className="ds-container ds-hero__inner">
        <div>
          <p className="ds-eyebrow">Promotional products · Bulk orders · Pan-India</p>
          <h1 id="home-hero-title" className="ds-hero__title">Branded merchandise for <em>coaching institutes</em>, schools &amp; colleges</h1>
          <p className="ds-hero__lead">Custom T-shirts, hoodies, bags, stationery, trophies and student kits, printed with your logo, priced for bulk orders and delivered to every branch.</p>
          <div className="ds-hero__actions">
            <button type="button" className="ds-btn ds-btn--primary ds-btn--lg" onClick={() => setQuoteOpen(true)}>Get a bulk quote <ArrowRight aria-hidden="true" /></button>
            <Link href="#categories" className="ds-btn ds-btn--outline ds-btn--lg">Browse products</Link>
          </div>
          <ul className="ds-hero__points">{points.map(point => <li key={point}><CheckCircle2 aria-hidden="true" />{point}</li>)}</ul>
        </div>
        <div className="ds-hero__media">
          {tiles.map(([href, src, alt, label], index) => <Link key={href} href={href} className="ds-hero__tile">
            <img src={src} alt={alt} width="520" height="520" loading={index === 0 ? 'eager' : 'lazy'} fetchPriority={index === 0 ? 'high' : undefined} decoding="async" />
            <span>{label} <ArrowUpRight aria-hidden="true" /></span>
          </Link>)}
          <a className="ds-hero__card" href="tel:+918750708222">
            <PhoneCall aria-hidden="true" />
            <span><strong>Talk to our sales team</strong><small>+91 87507 08222</small></span>
          </a>
        </div>
      </div>
    </section>
    <Suspense fallback={null}>{quoteOpen && <EnquiryModal isOpen onClose={() => setQuoteOpen(false)} image="/assets/enquiry.webp" />}</Suspense>
  </>;
}
