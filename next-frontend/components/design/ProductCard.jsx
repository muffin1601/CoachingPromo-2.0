"use client";
import Link from 'next/link';
import { ArrowRight, MessageSquareQuote, Palette } from 'lucide-react';

// One product card for the homepage, listings and related products. The whole
// card links to the product; the quote button sits above the link layer.
export const productPath = (product, categorySlug, subcategorySlug) => {
  const category = categorySlug || product?.category?.slug;
  const subcategory = subcategorySlug || product?.subcategory?.slug;
  return category && subcategory && product?.slug ? `/${category}/${subcategory}/${product.slug}` : `/product/${product?.slug || product?._id}`;
};

export const productImage = (product) => {
  // Favourites store `image` as a string or { url }; API products carry `images`.
  const raw = product?.image || product?.images?.find?.(item => item?.type !== 'video') || product?.images?.[0];
  const value = typeof raw === 'object' && raw !== null ? raw.url : raw;
  if (!value || typeof value !== 'string') return null;
  if (/^https?:\/\//.test(value) || value.startsWith('/')) return value;
  return `/uploads/${value}`;
};

export default function ProductCard({ product, href, onQuote, badge, actions, eager = false, headingLevel = 3 }) {
  const Heading = `h${headingLevel}`;
  const image = productImage(product);
  const target = href || productPath(product);
  const colours = product?.colors ?? product?.attributes?.color?.length ?? 0;
  const context = product?.subcategory?.name || product?.category?.name;
  return <article className="ds-card ds-card--hover ds-product-card">
    <div className="ds-product-card__media">
      {image ? <img src={image} alt={product?.imageAlt || product?.images?.[0]?.altText || product?.name} width="400" height="400" loading={eager ? 'eager' : 'lazy'} decoding="async" /> : null}
      <div className="ds-product-card__badges">
        {badge && <span className="ds-badge ds-badge--accent">{badge}</span>}
        <span className="ds-badge"><Palette aria-hidden="true" /> Logo branding</span>
      </div>
    </div>
    <div className="ds-product-card__body">
      {context && <span className="ds-product-card__cat">{context}</span>}
      <Heading className="ds-product-card__title"><Link href={target}>{product?.name}</Link></Heading>
      <p className="ds-product-card__meta">{colours > 1 ? `${colours} colour options · ` : ''}Bulk pricing on request</p>
      <div className="ds-product-card__foot">
        <span className="ds-product-card__more" aria-hidden="true">View details <ArrowRight size={15} /></span>
        {actions}
        {!actions && onQuote && <button type="button" className="ds-btn ds-btn--outline ds-btn--sm" onClick={() => onQuote(product)} aria-label={`Get a quote for ${product?.name}`}>
          <MessageSquareQuote aria-hidden="true" /> Quote
        </button>}
      </div>
    </div>
  </article>;
}
