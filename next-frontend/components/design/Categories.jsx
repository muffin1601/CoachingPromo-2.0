import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import categories from '@/react-source/data/categories';

const collections = [
  ['Apparel', 'T-shirts, hoodies, jackets, shirts and convocation wear for staff and students.', 'apparel-accessories', 'apparel.webp'],
  ['Bags', 'Backpacks, tote, jute and messenger bags carrying your institute logo.', 'bags', 'bag.webp'],
  ['Promotional items', 'Diaries, bottles, trophies, calendars and desk gifts for events and gifting.', 'promotional-items', 'promotional-items.webp'],
  ['Stationery', 'Notebooks, exam pads, registers, pens, folders and ID card lanyards.', 'stationery', 'stationery.webp'],
];

// Count product lines from the same menu data the header uses.
const lineCount = (slug) => {
  const group = categories.find(item => item.href === `/categories/${slug}`);
  return group?.subcategories?.reduce((total, sub) => total + (sub.products?.length || 0), 0) || 0;
};

export default function Categories() {
  return <section className="ds-section" id="categories" aria-labelledby="home-categories-title">
    <div className="ds-container">
      <div className="ds-section-head">
        <div>
          <p className="ds-eyebrow">Shop by category</p>
          <h2 id="home-categories-title" className="ds-title">Everything your institute brands, in one place</h2>
          <p className="ds-lead">Customisable products for coaching centres, schools, colleges and training institutes across India.</p>
        </div>
      </div>
      <div className="ds-cat-grid">{collections.map(([label, text, slug, image]) => {
        const lines = lineCount(slug);
        return <Link href={`/categories/${slug}`} className="ds-card ds-card--hover ds-cat-card" key={slug}>
          <div className="ds-cat-card__media"><img src={`/assets/category/${image}`} alt={`${label} for coaching institutes and schools`} width="400" height="340" loading="lazy" decoding="async" /></div>
          <div className="ds-cat-card__body">
            <h3>{label}</h3>
            <p>{text}</p>
            <span className="ds-cat-card__cta">{lines > 0 ? `Explore ${lines} product lines` : 'Explore products'} <ArrowRight size={16} aria-hidden="true" /></span>
          </div>
        </Link>;
      })}</div>
    </div>
  </section>;
}
