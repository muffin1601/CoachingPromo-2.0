import { encodePathSegment, siteUrl } from './api';

export const canonicalUrl = (path = '/') => new URL(path, `${siteUrl}/`).toString();

export const jsonLd = (value) => JSON.stringify(value).replace(/</g, '\\u003c');

const imageUrl = (value) => {
  const src = value?.url || value;
  if (!src || typeof src !== 'string') return undefined;
  return /^https?:\/\//i.test(src) ? src : canonicalUrl(src);
};

export function organizationSchema() {
  return {
    '@context': 'https://schema.org', '@type': 'Organization', '@id': `${siteUrl}/#organization`,
    name: 'CoachingPromo', url: canonicalUrl('/'), logo: canonicalUrl('/logo.webp'),
    contactPoint: [{ '@type': 'ContactPoint', telephone: '+91-8750708222', contactType: 'sales', areaServed: 'IN', availableLanguage: ['English', 'Hindi'] }],
  };
}

export function websiteSchema() {
  return { '@context': 'https://schema.org', '@type': 'WebSite', '@id': `${siteUrl}/#website`, name: 'CoachingPromo', url: canonicalUrl('/'), inLanguage: 'en-IN', publisher: { '@id': `${siteUrl}/#organization` } };
}

export function breadcrumbSchema(items, id) {
  return {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList', ...(id ? { '@id': id } : {}),
    itemListElement: items.map(([name, path], index) => ({ '@type': 'ListItem', position: index + 1, name, item: canonicalUrl(path) })),
  };
}

export function faqSchema(faqs) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map(({ q, a }) => ({
      '@type': 'Question',
      name: q,
      acceptedAnswer: { '@type': 'Answer', text: a },
    })),
  };
}

// `categorySlug`/`subcategorySlug` describe the listing page itself. The
// subcategory API returns products without populated category/subcategory,
// and the former hard-coded fallback ('apparel-accessories/hoodies-jackets')
// published a wrong URL for every product on every subcategory page.
export function collectionPageSchema({ name, description, path, products = [], categorySlug, subcategorySlug }) {
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    '@id': `${canonicalUrl(path)}#collection`,
    name,
    description,
    url: canonicalUrl(path),
    isPartOf: { '@id': `${siteUrl}/#website` },
    ...(products.length ? {
      mainEntity: {
        '@type': 'ItemList',
        itemListElement: products
          .filter(product => product?.slug && (product.category?.slug || categorySlug) && (product.subcategory?.slug || subcategorySlug))
          .slice(0, 24).map((product, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            name: product.name,
            url: canonicalUrl(`/${encodePathSegment(product.category?.slug || categorySlug)}/${encodePathSegment(product.subcategory?.slug || subcategorySlug)}/${encodePathSegment(product.slug)}`),
          })),
      },
    } : {}),
  };
}

/**
 * CollectionPage + ItemList for curated landing pages that mix categories.
 * Each ListItem uses the product's real catalogue URL (`href`). Offers, ratings
 * and reviews are deliberately omitted: they belong on the product pages.
 */
export function curatedCollectionSchema({ name, description, path, image, products = [] }) {
  const url = canonicalUrl(path);
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    '@id': `${url}#collection`,
    name, description, url, inLanguage: 'en-IN',
    isPartOf: { '@id': `${siteUrl}/#website` },
    publisher: { '@id': `${siteUrl}/#organization` },
    ...(image ? { primaryImageOfPage: { '@type': 'ImageObject', url: canonicalUrl(image) } } : {}),
    breadcrumb: { '@id': `${url}#breadcrumb` },
    ...(products.length ? {
      mainEntity: {
        '@type': 'ItemList',
        '@id': `${url}#products`,
        name: `${name} products`,
        numberOfItems: products.length,
        itemListElement: products.map((product, index) => ({
          '@type': 'ListItem', position: index + 1, name: product.name, url: canonicalUrl(product.href),
        })),
      },
    } : {}),
  };
}

export function productSchema(product, path) {
  const description = [
    typeof product?.description === 'string' ? product.description : null,
    product?.description?.short,
    product?.description?.long,
    product?.seo?.metaDescription,
  ]
    .find(value => typeof value === 'string' && value.trim());
  const images = (product?.images || []).map(imageUrl).filter(Boolean);
  const price = Number(product?.salePrice > 0 && product.salePrice < product.price ? product.salePrice : product?.price);
  const schema = {
    '@context': 'https://schema.org', '@type': 'Product', '@id': `${canonicalUrl(path)}#product`,
    name: product.name, url: canonicalUrl(path), brand: { '@type': 'Brand', name: 'CoachingPromo' },
    ...(description ? { description } : {}), ...(images.length ? { image: images } : {}),
    ...(product.sku ? { sku: product.sku } : {}),
  };
  if (Number.isFinite(price) && price > 0 && Number(product.stock) > 0) {
    schema.offers = { '@type': 'Offer', url: canonicalUrl(path), priceCurrency: 'INR', price,
      availability: 'https://schema.org/InStock', itemCondition: 'https://schema.org/NewCondition' };
  }
  return schema;
}

export function articleSchema(blog, path) {
  const datePublished = blog.publishedAt || blog.date || blog.createdAt;
  const dateModified = blog.updatedAt || datePublished;
  const content = typeof blog.content === 'string' ? blog.content.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() : '';
  const media = blog.featuredImage || blog.media;
  const image = imageUrl(media ? (/^https?:\/\//i.test(media) || media.startsWith('/') ? media : `/uploads/blogs/${media}`) : undefined);
  return {
    '@context': 'https://schema.org', '@type': 'BlogPosting', '@id': `${canonicalUrl(path)}#article`,
    headline: blog.title, mainEntityOfPage: canonicalUrl(path), publisher: { '@id': `${siteUrl}/#organization` },
    ...(blog.author ? { author: { '@type': 'Person', name: blog.author } } : {}),
    ...(blog.excerpt || content ? { description: blog.excerpt || content.slice(0, 200) } : {}),
    ...(datePublished ? { datePublished } : {}), ...(dateModified ? { dateModified } : {}),
    ...(image ? { image: [image] } : {}),
  };
}
