import { notFound, permanentRedirect } from 'next/navigation';
import { decodeSegment, encodePathSegment, getBlog, getCategory, getSubcategory, productHref, resolveProduct, siteUrl } from './api';
import { getSubcategorySeoContent } from './seo-content';

// Returns undefined for routes without a catalogue entity. Throws notFound()
// or permanentRedirect() for missing / non-canonical entities. Backend
// failures propagate as errors (5xx) so Google retries rather than deindexes.
async function loadEntity(route, params) {
  if (route === 'categories/[slug]') {
    const data = await getCategory(params.slug);
    if (!data?.category) notFound();
    return data;
  }
  if (route === '[category]/[subcategory]') {
    const data = await getSubcategory(params.category, params.subcategory);
    if (!data?.subcategory) notFound();
    return data;
  }
  if (route.endsWith('[product]')) {
    const data = await resolveProduct(params.product);
    const product = data?.product;
    if (!product || product.isActive === false || !product.category?.slug || !product.subcategory?.slug) notFound();
    if (decodeSegment(params.category) !== product.category.slug
      || decodeSegment(params.subcategory) !== product.subcategory.slug
      || decodeSegment(params.product) !== product.slug) permanentRedirect(productHref(product));
    return data;
  }
  if (route === 'blogs/[id]') {
    const blog = await getBlog(params.id);
    if (!blog || (blog.status && blog.status !== 'published')) notFound();
    if (blog.slug && decodeSegment(params.id) !== blog.slug) permanentRedirect(`/blogs/${encodePathSegment(blog.slug)}`);
    return blog;
  }
  return undefined;
}
const titles = {
  '': 'Promotional Products for Coaching Institutes | CoachingPromo',
  about: 'About Our Custom Merchandise Team | CoachingPromo',
  contact: 'Contact CoachingPromo for Bulk Merchandise Orders',
  blogs: 'Branding & Merchandise Ideas for Institutes | CoachingPromo',
  offers: 'Bulk Merchandise Offers | CoachingPromo', search: 'Search Products', login: 'Login',
  register: 'Register', profile: 'My Profile', cart: 'Your Cart | CoachingPromo', checkout: 'Send Your Enquiry | CoachingPromo', catalogue: 'Product & Service Catalogue for Institutes | CoachingPromo', favorites: 'Favorites',
};
const descriptions = {
  '': 'Custom promotional products, apparel, student kits and stationery for coaching institutes, schools and colleges. Explore logo branding and bulk orders across India.',
  about: 'Learn how CoachingPromo helps education teams source custom apparel, student bags, stationery and branded gifts for institutes across India.',
  contact: 'Contact CoachingPromo in New Delhi about custom merchandise, logo branding and bulk orders for coaching institutes, schools and colleges.',
  blogs: 'Ideas and guides for institute branding, custom apparel, promotional products and student merchandise from CoachingPromo.',
  offers: 'Explore available promotional merchandise offers and bulk-order options for institutes, schools and education teams.',
  catalogue: 'Browse every CoachingPromo product and service for institutes, add what you need to your cart and send one enquiry. No online payment.',
};
const categorySeo = {
  'apparel-accessories': {
    title: 'Custom Apparel for Coaching Institutes | T-Shirts & Jackets',
    description: 'Browse custom T-shirts, hoodies, teacher jackets and graduation wear for coaching institutes, schools and colleges. Request bulk logo branding.',
  },
  bags: {
    title: 'Custom Bags for Coaching Institutes | Bulk Logo Printing',
    description: 'Browse custom backpacks, tote bags and messenger bags for student kits, institute staff and events. Request logo branding and bulk pricing.',
  },
  'promotional-items': {
    title: 'Promotional Products for Coaching Institutes | Bulk India',
    description: 'Explore branded promotional products for coaching institutes, schools and education teams, including diaries, bottles, awards and desk items.',
  },
  stationery: {
    title: 'Custom Stationery for Coaching Institutes | Bulk Printing',
    description: 'Custom notebooks, attendance registers, degree folders, pens and academic stationery for schools, colleges and coaching institutes.',
  },
};
export async function routeMetadata(route, params = {}) {
  const pathname = '/' + route.replace(/\[([^\]]+)\]/g, (_, key) => encodeURIComponent(params[key] || ''));
  let canonicalPath = pathname;
  let title = titles[route] || 'CoachingPromo';
  let description = descriptions[route] || descriptions[''];
  const privateRoute = /^(admin|customize|login|register|profile|cart|checkout|catalogue|favorites|search|forgot-password|resetpassword|blogs\/post)/.test(route);
  let image = '/logo.webp';
  let publishedTime;
  let modifiedTime;
  let entityName = '';
  let hasOwnMetaDescription = false;
  // generateMetadata runs before any HTML is flushed (see htmlLimitedBots in
  // next.config.mjs), so missing entities and non-canonical product paths are
  // resolved here to genuine 404 / 308 responses instead of soft 200 pages.
  const data = await loadEntity(route, params);
  if (data !== undefined) {
    // Choose by route: blog posts have their own string `category` field, so a
    // generic `data.category || data` fallback would pick that string instead.
    const entity = route === 'blogs/[id]' ? data
      : route.endsWith('[product]') ? data.product
        : route === '[category]/[subcategory]' ? data.subcategory
          : data.category;
    entityName = entity.title || entity.name || '';
    hasOwnMetaDescription = Boolean(String(entity.seo?.metaDescription || entity.metaDescription || '').trim());
    const entityDescription = typeof entity.description === 'string' ? entity.description
      : entity.description?.short || entity.description?.long;
    const content = typeof entity.content === 'string' ? entity.content.replace(/<[^>]*>/g, ' ') : '';
    title = entity.seo?.metaTitle || entity.seoTitle || entity.title || entity.name || title;
    description = entity.seo?.metaDescription || entity.metaDescription || entity.excerpt || entityDescription || content || description;
    image = entity.images?.[0]?.url || entity.featuredImage || entity.media || image;
    if (route === 'blogs/[id]' && image && !/^https?:|^\//.test(image)) image = `/uploads/blogs/${image}`;
    if (route.endsWith('[product]') && entity.category?.slug && entity.subcategory?.slug && entity.slug) {
      canonicalPath = `/${encodePathSegment(entity.category.slug)}/${encodePathSegment(entity.subcategory.slug)}/${encodePathSegment(entity.slug)}`;
    }
    if (route === 'blogs/[id]' && entity.slug) canonicalPath = `/blogs/${encodePathSegment(entity.slug)}`;
    publishedTime = entity.publishedAt || entity.date || entity.createdAt;
    modifiedTime = entity.updatedAt;
  }
  const editorialSeo = route === '[category]/[subcategory]'
    ? getSubcategorySeoContent(params.category, params.subcategory)
    : null;
  if (editorialSeo) {
    title = editorialSeo.categoryMetaTitle || editorialSeo.metaTitle;
    description = editorialSeo.categoryMetaDescription || editorialSeo.metaDescription;
  }
  if (route === 'categories/[slug]' && categorySeo[params.slug]) {
    title = categorySeo[params.slug].title;
    description = categorySeo[params.slug].description;
  }
  // Some legacy catalogue records do not yet have descriptive copy, and a
  // small number of older articles share an excerpt. Prefixing dynamic-page
  // descriptions with the actual entity name keeps metadata useful and
  // unique without inventing product specifications or business claims.
  if ((route.endsWith('[product]') || route === 'blogs/[id]') && entityName && !hasOwnMetaDescription) {
    const cleanName = String(entityName).replace(/\s+/g, ' ').trim();
    if (!String(description).toLowerCase().startsWith(cleanName.toLowerCase())) {
      description = `${cleanName}. ${description}`;
    }
  }
  // Many catalogue meta titles are a bare product name ("Custom Water Bottles").
  // A brand suffix keeps them distinguishable in results without changing data.
  if ((route.endsWith('[product]') || route === 'blogs/[id]') && !/coachingpromo/i.test(title)) {
    title = `${String(title).replace(/\s+/g, ' ').trim()} | CoachingPromo`;
  }
  description = String(description).replace(/\s+/g, ' ').trim().slice(0, 170);
  const url = `${siteUrl}${canonicalPath}`;
  const openGraph = { title, description, url, siteName: 'CoachingPromo', locale: 'en_IN',
    type: route === 'blogs/[id]' ? 'article' : 'website', images: [image] };
  if (route === 'blogs/[id]') {
    if (publishedTime) openGraph.publishedTime = publishedTime;
    if (modifiedTime) openGraph.modifiedTime = modifiedTime;
  }
  return { title, description, ...(editorialSeo?.keywords ? { keywords: editorialSeo.keywords } : {}), alternates: { canonical: canonicalPath }, robots: { index: !privateRoute, follow: !privateRoute },
    openGraph, twitter: { card: 'summary_large_image', title, description, images: [image] } };
}
