"use client";
import { useState, lazy, Suspense } from 'react';
import Link from 'next/link';
import {
  ArrowRight, ArrowUpRight, BadgePercent, Boxes, Building2, ClipboardCheck, Factory, FileImage, GraduationCap,
  Headphones, Layers, MessageCircle, Palette, PenTool, Phone, School, Shirt, Star, Tag, Truck, Users, Wallet,
} from 'lucide-react';
import Hero from './Hero';
import HeroSlider from './HeroSlider';
import Categories from './Categories';
import ProductCard from './ProductCard';
import PageMeta from '@/react-source/components/PageMeta';
import CatalogueCTA from '@/react-source/components/CatalogueCTA';
import BlogSection from '@/react-source/components/BlogSection';
import HomeFAQ from '@/react-source/components/HomeFAQ';
import EducationPartners from '@/components/network/EducationPartners';
import RegisterAnnouncement, { RegisterAnnouncementBar } from '@/components/network/RegisterAnnouncement';
const EnquiryModal = lazy(() => import('@/react-source/components/EnquiryModal'));

const values = [
  [Palette, 'Custom branding', 'Logo printing, embroidery & personalisation'],
  [Boxes, 'Bulk order support', 'Pricing scaled to your quantity'],
  [Headphones, 'Product guidance', 'Help choosing materials and finishes'],
  [Truck, 'Pan-India delivery', 'Dispatch to every branch address'],
];

// Most-requested product lines (curated by the sales team; images are owned assets).
const productLines = [
  ['Polo T-Shirts', 'Apparel', '/apparel-accessories/polo-t-shirts', 'polo.webp'],
  ['Round Neck T-Shirts', 'Apparel', '/apparel-accessories/round-neck-t-shirts', 'round.webp'],
  ['Hoodies & Jackets', 'Apparel', '/apparel-accessories/hoodies-jackets', 'hoodie.webp'],
  ['Institute Backpacks', 'Bags', '/bags/institute-backpacks', 'bag.webp'],
  ['Tote Bags', 'Bags', '/bags/tote-bag', 'tote.webp'],
  ['Water Bottles', 'Promotional', '/promotional-items/water-bottle', 'bottle.webp'],
  ['Diary Sets', 'Promotional', '/promotional-items/diary-set', 'diary.webp'],
  ['Trophies', 'Awards', '/promotional-items/trophy', 'trophy.webp'],
  ['Notebooks', 'Stationery', '/stationery/notebook', 'notbook.webp'],
  ['Customised Pens', 'Stationery', '/stationery/customized-pens', 'pen.webp'],
];

const reasons = [
  [ClipboardCheck, 'Low minimum order quantities', 'Small-quantity orders for coaching institutes, schools, colleges and training centres, without extra premium charges.'],
  [Wallet, 'Bulk discounts for education', 'Volume-based pricing on custom merchandise, student kits, apparel and promotional items.'],
  [PenTool, 'Custom printing & branding', 'Logo printing, institute branding, student personalisation and design support.'],
  [Truck, 'Fast, reliable delivery', 'Pan-India dispatch to coaching institutes, academies and educational organisations.'],
  [Building2, 'Pan-India institute coverage', 'We supply coaching centres, schools, colleges and universities in every region.'],
  [Headphones, 'Dedicated expert support', 'Help with product selection, branding, order planning and institute requirements.'],
];

const bulkPoints = [
  [Layers, 'Multi-branch orders', 'One order, split by branch, size and quantity, with matching branding everywhere.'],
  [Palette, 'Branding methods', 'Screen printing, embroidery, heat transfer or digital print, matched to the product.'],
  [FileImage, 'Artwork support', 'Send your logo in any format. We will advise on placement and colours.'],
  [Factory, 'Consistent reorders', 'Your approved artwork is kept on record so the next batch matches the first.'],
];

const steps = [
  [MessageCircle, 'Share your requirement', 'Tell us the product, quantity, branding and delivery city by form, phone or WhatsApp.'],
  [Tag, 'Receive your quotation', 'We confirm pricing, MOQ, branding method and dispatch timeline for your order.'],
  [ClipboardCheck, 'Approve the design', 'Review the logo placement and colours before anything goes into production.'],
  [Truck, 'Production & delivery', 'Most orders are delivered within 5–12 working days, depending on quantity.'],
];

const navigator = [
  ['Start with what you need to make.', [
    ['Apparel', 'Teacher jackets & staff uniforms', '/apparel-accessories/uniform-jackets'],
    ['T-shirts', 'Coaching institute polo T-shirts', '/apparel-accessories/polo-t-shirts'],
    ['Winter wear', 'Custom hoodies for institutes', '/custom-hoodies-for-coaching-institutes'],
    ['Student kits', 'Admission and welcome kits', '/solutions/student-welcome-kits'],
    ['Academic', 'Custom notebooks & registers', '/stationery/notebook'],
    ['Convocation', 'Degree certificate folders', '/stationery/graduation-degree-folders'],
    ['Planning', 'Branded coaching diaries', '/promotional-items/diary-set'],
    ['All products', 'Browse promotional products', '/categories/promotional-items'],
  ]],
  ['Plan by programme', [
    ['Welcome', 'Student welcome and admission kits', '/solutions/student-welcome-kits'],
    ['Events', 'Fests, seminars and workshops', '/solutions/event-merchandise-for-educational-institutions'],
    ['Gifting', 'Faculty and institutional gifting', '/solutions/corporate-gifting-for-educational-institutions'],
    ['Graduation', 'Convocation and graduation products', '/solutions/convocation-products'],
    ['Schools', 'Custom school merchandise', '/industries/schools'],
    ['Colleges', 'College and university merchandise', '/industries/colleges-universities'],
    ['Training', 'Training institute merchandise', '/industries/training-institutes'],
    ['Guide', 'Plan promotional products', '/guides/promotional-product-planning-for-coaching-institutes'],
  ]],
];

const clients = [
  ['Basu Classes', 'Coaching institute', '/clients/client (3).webp', 'We are extremely pleased with the services provided by MF Global Services. Their team has demonstrated great expertise in delivering high-quality educational promotional products such as T-shirts, bags, ID cards and customised items. Quality, design and timely delivery always exceeded expectations.'],
  ['Photon Classes', 'Coaching institute', '/clients/client (1).webp', 'Their team is highly professional and experienced in delivering top-quality promotional products such as T-shirts, hoodies, bags and ID cards. Product quality, branding precision and timely delivery exceeded expectations. Highly recommended!'],
  ['Chemistry Solutions', 'Institution', '/clients/client (2).webp', 'Great experience working with MF Global Services. From custom T-shirts, hoodies, bags and ID cards, everything was timely and excellent quality. Creative designs, durable materials and smooth service.'],
];

const audiences = [
  [GraduationCap, 'Coaching institutes', '/guides/promotional-product-planning-for-coaching-institutes'],
  [School, 'Schools', '/industries/schools'],
  [Building2, 'Colleges & universities', '/industries/colleges-universities'],
  [Users, 'Training institutes', '/industries/training-institutes'],
];

function SectionHead({ eyebrow, title, lead, id, action, center }) {
  return <div className={`ds-section-head${center ? ' ds-section-head--center' : ''}`}>
    <div>
      {eyebrow && <p className="ds-eyebrow">{eyebrow}</p>}
      <h2 id={id} className="ds-title">{title}</h2>
      {lead && <p className="ds-lead">{lead}</p>}
    </div>
    {action}
  </div>;
}

export default function Home({ catalogue = {}, partners = null, offer = null, slides = [] }) {
  const { featured = [], offers = [], productCount = 0 } = catalogue;
  const [quote, setQuote] = useState(null);
  const openQuote = (product) => setQuote({ productName: product?.name, image: product?.image || '/assets/enquiry.webp' });
  return <div className="cp-home">
    <PageMeta title="Promotional Products for Coaching Institutes - CoachingPromo" description="Custom T-shirts, Bags, Stationery & Gifts for Coaching Institutes. Fast delivery, bulk orders & logo branding. Boost your Coaching brand today!" canonical={process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'} />

    <RegisterAnnouncementBar offer={offer} />
    {/* Admin-managed slides when there are any; otherwise the built-in hero. */}
    {slides.length ? <HeroSlider slides={slides} /> : <Hero productCount={productCount} />}
    <RegisterAnnouncement offer={offer} />

    <section className="ds-values" aria-label="Why institutes order from us">
      <div className="ds-container"><ul>{values.map(([Icon, title, text]) => <li key={title}><Icon aria-hidden="true" /><span><strong>{title}</strong><small>{text}</small></span></li>)}</ul></div>
    </section>

    <Categories />

    <section className="ds-section ds-section--tint" aria-labelledby="home-lines-title">
      <div className="ds-container">
        <SectionHead id="home-lines-title" eyebrow="Best sellers" title="Most requested by institutes" lead="The product lines coaching centres and schools order most often for admissions, staff and events." action={<Link href="/categories/apparel-accessories" className="ds-link">View all products <ArrowRight aria-hidden="true" /></Link>} />
        <div className="ds-line-grid">{productLines.map(([name, group, href, image]) => <Link key={href} href={href} className="ds-card ds-card--hover ds-line-card">
          <div className="ds-line-card__media"><img src={`/assets/home-subcat/${image}`} alt={`Custom ${name.toLowerCase()} for institutes`} width="300" height="300" loading="lazy" decoding="async" /></div>
          <div className="ds-line-card__body"><span><small>{group}</small><strong>{name}</strong></span><ArrowUpRight aria-hidden="true" /></div>
        </Link>)}</div>
      </div>
    </section>

    {featured.length > 0 && <section className="ds-section" aria-labelledby="home-featured-title">
      <div className="ds-container">
        <SectionHead id="home-featured-title" eyebrow="Featured products" title="Ready to brand with your logo" lead="Hand-picked products from our catalogue, each available with custom printing for bulk orders." action={<Link href="/search?q=custom" className="ds-link">Search the catalogue <ArrowRight aria-hidden="true" /></Link>} />
        <div className="ds-grid ds-grid--4">{featured.map(product => <ProductCard key={product._id} product={product} onQuote={openQuote} />)}</div>
      </div>
    </section>}

    <section className="ds-section ds-section--tint ds-section--line" aria-labelledby="home-why-title">
      <div className="ds-container ds-why">
        <div className="ds-why__intro">
          <p className="ds-eyebrow">Why CoachingPromo</p>
          <h2 id="home-why-title" className="ds-title">A merchandise partner built for education</h2>
          <p className="ds-lead">We work only with coaching institutes, schools, colleges and training centres, so we understand admission seasons, batch launches and convocation deadlines.</p>
          <div className="ds-hero__actions"><Link href="/about" className="ds-btn ds-btn--outline">About CoachingPromo</Link></div>
        </div>
        <div className="ds-why__grid">{reasons.map(([Icon, title, text]) => <article key={title} className="ds-card ds-feature"><Icon aria-hidden="true" /><h3>{title}</h3><p>{text}</p></article>)}</div>
      </div>
    </section>

    <section className="ds-section ds-bulk" aria-labelledby="home-bulk-title">
      <div className="ds-container">
        <div>
          <p className="ds-eyebrow">Bulk orders & customisation</p>
          <h2 id="home-bulk-title" className="ds-title">From one batch to every branch, branded the same way</h2>
          <p className="ds-lead">Plan uniforms, student kits and event merchandise in a single order. Try your logo on a T-shirt in our online designer, then send it to us for a quotation.</p>
          <div className="ds-bulk__tools">
            <button type="button" className="ds-btn ds-btn--primary" onClick={() => openQuote(null)}>Plan a bulk order <ArrowRight aria-hidden="true" /></button>
            <a href="/customize/roundneck" className="ds-btn ds-btn--on-dark"><Shirt aria-hidden="true" /> Design a round-neck T-shirt</a>
            <a href="/customize/polotshirt" className="ds-btn ds-btn--on-dark"><Shirt aria-hidden="true" /> Design a polo T-shirt</a>
          </div>
        </div>
        <ul className="ds-bulk__list">{bulkPoints.map(([Icon, title, text]) => <li key={title}><Icon aria-hidden="true" /><h3>{title}</h3><p>{text}</p></li>)}</ul>
      </div>
    </section>

    <section className="ds-section" aria-labelledby="home-steps-title">
      <div className="ds-container">
        <SectionHead id="home-steps-title" eyebrow="How it works" title="Four steps from enquiry to delivery" center />
        <ol className="ds-steps">{steps.map(([Icon, title, text]) => <li key={title} className="ds-card ds-step"><Icon aria-hidden="true" /><h3>{title}</h3><p>{text}</p></li>)}</ol>
      </div>
    </section>

    <section className="ds-section ds-section--tint ds-section--line" aria-labelledby="home-partners-title">
      <div className="ds-container ds-partners">
        <div>
          <p className="ds-eyebrow">Our clients</p>
          <h2 id="home-partners-title" className="ds-title">Trusted by institutes across India</h2>
          <p className="ds-lead">Coaching leaders preparing students for IIT-JEE and NEET, skill development institutes and academic study centres choose CoachingPromo for their branded merchandise.</p>
          <nav className="ds-audience" aria-label="Merchandise by institution type">{audiences.map(([Icon, label, href]) => <Link key={href} href={href}><Icon aria-hidden="true" />{label}</Link>)}</nav>
        </div>
        <div className="ds-logo-row">{clients.map(([name, , logo]) => <div key={name} className="ds-card ds-logo-tile"><img src={logo} alt={`${name} logo`} width="150" height="64" loading="lazy" decoding="async" /><span>{name}</span></div>)}</div>
      </div>
    </section>

    <EducationPartners data={partners} />

    {offers.length > 0 && <section className="ds-section" aria-labelledby="home-offers-title">
      <div className="ds-container">
        <div className="ds-card ds-offer">
          <div>
            <p className="ds-eyebrow"><BadgePercent size={16} aria-hidden="true" /> Special offers</p>
            <h2 id="home-offers-title" className="ds-title">Current offers for institutes</h2>
            <p className="ds-lead">Limited-period pricing on selected products. Share your quantity to lock in the offer.</p>
            <div className="ds-hero__actions"><Link href="/offers" className="ds-btn ds-btn--primary">View all offers <ArrowRight aria-hidden="true" /></Link></div>
          </div>
          <div className="ds-offer__grid">{offers.slice(0, 2).map(product => <ProductCard key={product._id} product={product} badge="Offer" onQuote={openQuote} />)}</div>
        </div>
      </div>
    </section>}

    <section className={`ds-section${offers.length ? ' ds-section--tint ds-section--line' : ''}`} aria-labelledby="home-reviews-title">
      <div className="ds-container">
        <SectionHead id="home-reviews-title" eyebrow="Testimonials" title="What our clients say" />
        <div className="ds-quotes">{clients.map(([name, role, logo, text]) => <figure key={name} className="ds-card ds-quote">
          <div className="ds-quote__stars" role="img" aria-label="Rated 5 out of 5">{[0, 1, 2, 3, 4].map(index => <Star key={index} aria-hidden="true" />)}</div>
          <blockquote>“{text}”</blockquote>
          <figcaption><img src={logo} alt="" width="52" height="52" loading="lazy" decoding="async" /><span><strong>{name}</strong><small>{role}</small></span></figcaption>
        </figure>)}</div>
      </div>
    </section>

    <section className="ds-section ds-section--line" aria-labelledby="home-need-title">
      <div className="ds-container">
        <SectionHead id="home-need-title" eyebrow="Find what you need" title="Shop by need and programme" />
        <div className="ds-need">{navigator.map(([heading, links]) => <div key={heading}><h3>{heading}</h3><ul>{links.map(([label, title, href]) => <li key={`${heading}-${href}`}><Link href={href}><span><small>{label}</small><strong>{title}</strong></span><ArrowUpRight aria-hidden="true" /></Link></li>)}</ul></div>)}</div>
      </div>
    </section>

    <section className="ds-section ds-section--tint ds-section--line" aria-labelledby="home-cta-title">
      <div className="ds-container">
        <div className="ds-cta">
          <div>
            <h2 id="home-cta-title">Planning merchandise for your next batch or event?</h2>
            <p>Tell us what you need and how many. Our team will reply with product options, branding advice and a quotation.</p>
          </div>
          <div className="ds-cta__actions">
            <button type="button" className="ds-btn ds-btn--primary ds-btn--lg ds-btn--block" onClick={() => openQuote(null)}>Request a quotation <ArrowRight aria-hidden="true" /></button>
            <a href="https://wa.me/918750708222" target="_blank" rel="noopener noreferrer" className="ds-btn ds-btn--on-dark ds-btn--lg ds-btn--block"><MessageCircle aria-hidden="true" /> Chat on WhatsApp</a>
            <div className="ds-cta__contact"><a href="tel:+918750708222"><Phone aria-hidden="true" /> +91 87507 08222</a><a href="mailto:sales@coachingpromo.in">sales@coachingpromo.in</a></div>
          </div>
        </div>
      </div>
    </section>

    <HomeFAQ />
    <CatalogueCTA />
    <BlogSection />

    <Suspense fallback={null}>{quote && <EnquiryModal isOpen onClose={() => setQuote(null)} image={quote.image} productName={quote.productName} />}</Suspense>
  </div>;
}
