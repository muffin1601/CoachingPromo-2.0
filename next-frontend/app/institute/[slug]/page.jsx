import { notFound } from 'next/navigation';
import Link from 'next/link';
import { BadgeCheck, Calendar, ExternalLink, Facebook, Globe, Instagram, Linkedin, MapPin, MessageCircle, Phone, Mail, Youtube, Tag, ArrowRight, Sparkles } from 'lucide-react';
import { getInstitute } from '@/lib/network';
import { siteUrl, productHref } from '@/lib/api';
import { jsonLd, breadcrumbSchema } from '@/lib/seo';
import { ViewTracker, ShareBar, EnquiryForm, CatalogueLink } from '@/components/network/InstituteClient';

export const revalidate = 60;

async function load(slug) {
  const data = await getInstitute(slug);
  if (!data?.institute) notFound();
  return data;
}
const abs = path => (!path ? null : /^https?:/.test(path) ? path : `${siteUrl}${path}`);
const describe = inst => (inst.description || `${inst.name} is a ${inst.typeLabel.toLowerCase()} in ${inst.city}, ${inst.state}.`).replace(/\s+/g, ' ').slice(0, 158);

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const { institute } = await load(slug);
  const title = `${institute.name}, ${institute.city} | ${institute.typeLabel} | CoachingPromo`;
  const path = `/institute/${institute.slug}`;
  const image = abs(institute.cover || institute.logo) || `${siteUrl}/logo.webp`;
  return {
    title, description: describe(institute),
    alternates: { canonical: path },
    openGraph: { title, description: describe(institute), url: path, siteName: 'CoachingPromo', locale: 'en_IN', type: 'website', images: [{ url: image }] },
    twitter: { card: 'summary_large_image', title, description: describe(institute), images: [image] },
    robots: { index: true, follow: true },
  };
}

const socialIcons = { facebook: Facebook, instagram: Instagram, youtube: Youtube, linkedin: Linkedin, x: ExternalLink };
const waLink = number => `https://wa.me/91${number}`;

export default async function Page({ params }) {
  const { slug } = await params;
  const { institute: inst, nearby = [] } = await load(slug);
  const url = `${siteUrl}/institute/${inst.slug}`;
  const schema = {
    '@context': 'https://schema.org', '@type': inst.type === 'school' ? 'School' : inst.type === 'college' ? 'CollegeOrUniversity' : 'EducationalOrganization',
    '@id': `${url}#org`, name: inst.name, url, description: describe(inst),
    ...(inst.logo ? { logo: abs(inst.logo), image: abs(inst.cover || inst.logo) } : {}),
    address: { '@type': 'PostalAddress', streetAddress: inst.address, addressLocality: inst.city, addressRegion: inst.state, postalCode: inst.pincode || undefined, addressCountry: 'IN' },
    ...(inst.phone ? { telephone: `+91${inst.phone}` } : {}),
    ...(inst.email ? { email: inst.email } : {}),
    ...(inst.established ? { foundingDate: String(inst.established) } : {}),
    sameAs: [inst.website, ...Object.values(inst.social || {})].filter(Boolean),
  };
  const crumbs = breadcrumbSchema([['Home', '/'], ['Institutes', '/institutes'], [inst.city, `/institutes/city/${inst.citySlug}`], [inst.name, `/institute/${inst.slug}`]]);
  const socials = Object.entries(inst.social || {}).filter(([, value]) => value);

  return <div className="nw-page">
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(schema) }} />
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(crumbs) }} />
    <ViewTracker slug={inst.slug} />

    <section className={`nw-hero${inst.cover ? ' nw-hero--cover' : ''}`} style={inst.cover ? { '--nw-cover': `url(${JSON.stringify(inst.cover)})` } : undefined}>
      <div className="ds-container nw-hero__inner">
        <nav className="nw-crumbs" aria-label="Breadcrumb"><Link href="/">Home</Link><span aria-hidden="true">/</span><Link href="/institutes">Institutes</Link><span aria-hidden="true">/</span><Link href={`/institutes/city/${inst.citySlug}`}>{inst.city}</Link></nav>
        <div className="nw-hero__head">
          <div className="nw-logo nw-logo--lg">{inst.logo ? <img src={inst.logo} alt={`${inst.name} logo`} width="112" height="112" /> : <span aria-hidden="true">{inst.name.slice(0, 1)}</span>}</div>
          <div>
            <p className="nw-hero__type">{inst.typeLabel}{inst.established ? ` · Since ${inst.established}` : ''}</p>
            <h1 className="nw-hero__title">{inst.name}</h1>
            <p className="nw-hero__place"><MapPin aria-hidden="true" /> {inst.city}, {inst.state}</p>
            <div className="nw-hero__badges">
              {inst.partnerBadge && <span className="nw-badge nw-badge--partner"><BadgeCheck aria-hidden="true" /> CoachingPromo Education Partner</span>}
              {inst.foundingPartner && <span className="nw-badge nw-badge--founding"><Sparkles aria-hidden="true" /> Founding Partner</span>}
              {inst.exams.map(exam => <span key={exam} className="nw-badge">{exam}</span>)}
            </div>
          </div>
        </div>
        <div className="nw-hero__actions">
          <a href="#enquire" className="ds-btn ds-btn--primary">Send enquiry</a>
          {inst.phone && <a href={`tel:+91${inst.phone}`} className="ds-btn ds-btn--outline"><Phone aria-hidden="true" /> Call</a>}
          {inst.whatsapp && <a href={waLink(inst.whatsapp)} className="ds-btn ds-btn--outline" target="_blank" rel="noopener noreferrer"><MessageCircle aria-hidden="true" /> WhatsApp</a>}
        </div>
      </div>
    </section>

    <div className="ds-container nw-layout">
      <div className="nw-main">
        {inst.description && <section className="nw-card" aria-labelledby="about-title"><h2 id="about-title">About {inst.name}</h2><div className="nw-prose">{inst.description.split(/\n{2,}/).map((para, index) => <p key={index}>{para}</p>)}</div></section>}

        {inst.offers.length > 0 && <section className="nw-card" aria-labelledby="offers-title">
          <h2 id="offers-title">Current offers</h2>
          <ul className="nw-offers">{inst.offers.map(offer => <li key={offer._id}><Tag aria-hidden="true" /><div><strong>{offer.title}</strong>{offer.description && <p>{offer.description}</p>}{offer.validUntil && <small><Calendar aria-hidden="true" /> Valid until {new Date(offer.validUntil).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</small>}</div></li>)}</ul>
        </section>}

        {inst.products.length > 0 && <section className="nw-card" aria-labelledby="products-title">
          <h2 id="products-title">Merchandise we use</h2>
          <p className="nw-muted">Branded products {inst.name} has chosen from the CoachingPromo catalogue.</p>
          <div className="nw-products">{inst.products.map(product => <CatalogueLink key={product._id} slug={inst.slug} href={`${productHref(product)}?ref=inst_${inst.slug}`} className="nw-product">
            <span className="nw-product__media">{product.image ? <img src={product.image} alt={product.name} width="160" height="160" loading="lazy" /> : null}</span>
            <span className="nw-product__name">{product.name}</span>
          </CatalogueLink>)}</div>
        </section>}

        <section className="nw-card" aria-labelledby="share-title">
          <h2 id="share-title" className="ds-sr-only">Share</h2>
          <ShareBar slug={inst.slug} name={inst.name} url={url} />
        </section>
      </div>

      <aside className="nw-side">
        <EnquiryForm slug={inst.slug} name={inst.name} offers={inst.offers} />
        <section className="nw-card nw-contact" aria-labelledby="contact-title">
          <h2 id="contact-title">Contact & address</h2>
          <ul>
            <li><MapPin aria-hidden="true" /><span>{inst.address}{inst.pincode ? ` – ${inst.pincode}` : ''}<br />{inst.city}, {inst.state}</span></li>
            {inst.phone && <li><Phone aria-hidden="true" /><a href={`tel:+91${inst.phone}`}>+91 {inst.phone}</a></li>}
            {inst.email && <li><Mail aria-hidden="true" /><a href={`mailto:${inst.email}`}>{inst.email}</a></li>}
            {inst.website && <li><Globe aria-hidden="true" /><a href={inst.website} target="_blank" rel="noopener nofollow ugc">{inst.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}</a></li>}
          </ul>
          {socials.length > 0 && <div className="nw-socials">{socials.map(([key, href]) => { const Icon = socialIcons[key] || ExternalLink; return <a key={key} href={href} target="_blank" rel="noopener nofollow ugc" aria-label={key}><Icon aria-hidden="true" /></a>; })}</div>}
          <a className="nw-map-link" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${inst.name} ${inst.address} ${inst.city}`)}`} target="_blank" rel="noopener noreferrer">Open in Google Maps <ArrowRight aria-hidden="true" /></a>
        </section>
      </aside>
    </div>

    {nearby.length > 0 && <section className="ds-section ds-section--tint" aria-labelledby="nearby-title">
      <div className="ds-container">
        <h2 id="nearby-title" className="ds-title">More institutes in {inst.city}</h2>
        <div className="nw-grid">{nearby.map(item => <Link key={item.slug} href={`/institute/${item.slug}?ref=directory`} className="nw-mini"><span className="nw-logo">{item.logo ? <img src={item.logo} alt="" width="48" height="48" loading="lazy" /> : <span aria-hidden="true">{item.name.slice(0, 1)}</span>}</span><span><strong>{item.name}</strong><small>{item.typeLabel}</small></span></Link>)}</div>
      </div>
    </section>}

    <section className="nw-join">
      <div className="ds-container nw-join__inner">
        <div><p className="ds-eyebrow">For institutes</p><h2>Get your institute listed on CoachingPromo — free</h2><p>Your own page, QR code and enquiries from students and parents.</p></div>
        <Link href="/institutes/register?ref=institute-page" className="ds-btn ds-btn--primary ds-btn--lg">Register your institute</Link>
      </div>
    </section>
  </div>;
}
