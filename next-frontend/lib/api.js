const apiUrl = process.env.BACKEND_URL || "http://127.0.0.1:5001";
export const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.coachingpromo.in").replace(/\/$/, "");
export const api = (path) => `${apiUrl}${path}`;
export const encodePathSegment = (value) => {
  let decoded = String(value ?? '');
  try { decoded = decodeURIComponent(decoded); } catch { /* Preserve malformed legacy values verbatim. */ }
  return encodeURIComponent(decoded);
};
export const mediaUrl = (value) => {
  if (!value) return null;
  if (/^https?:\/\//.test(value)) return value;
  return api(value.startsWith("/") ? value : `/uploads/${value}`);
};
// Only a definitive "missing" answer from the catalogue API may become a 404.
// Timeouts and 5xx responses are thrown so the page fails with a 5xx, which
// tells Google to retry later instead of dropping a valid URL as a soft 404.
async function get(path, options = {}) {
  const response = await fetch(api(path), { next: { revalidate: 120 }, signal: AbortSignal.timeout(10000), ...options });
  if ([400, 404, 410].includes(response.status)) return null;
  if (!response.ok) throw new Error(`Catalogue API returned ${response.status} for ${path}`);
  return response.json();
}
export async function getCategories() { return (await get("/api/categories/all")) || []; }
export async function getCategory(slug) { return get(`/api/categories/${encodePathSegment(slug)}`); }
export async function getSubcategory(category, subcategory) { return get(`/api/subcategories/${encodePathSegment(category)}/${encodePathSegment(subcategory)}`); }
export async function getProduct(slug) { return get(`/api/products/${encodePathSegment(slug)}`); }
export const decodeSegment = (value) => { try { return decodeURIComponent(String(value ?? '')); } catch { return String(value ?? ''); } };
// A legacy catalogue record was saved with whitespace inside its slug. Once the
// slug is cleaned in the database, the old URL still resolves here and the page
// permanently redirects it to the clean canonical URL.
export async function resolveProduct(slug) {
  const data = await getProduct(slug);
  if (data?.product) return data;
  const decoded = decodeSegment(slug);
  const collapsed = decoded.replace(/\s+/g, '');
  return collapsed && collapsed !== decoded ? getProduct(collapsed) : data;
}
// These return null when the answer is late or fails; the page then asks again itself.
const optional = (path, options) => get(path, { signal: AbortSignal.timeout(4000), ...options }).catch(() => null);
export async function searchProducts(query) { return (await optional(`/api/products-search/search?q=${encodeURIComponent(query)}`, { next: undefined, cache: 'no-store' }))?.results || null; }
export async function getOffers() { return (await optional('/api/products/discounted'))?.products || null; }
export async function getBlogs() {
  try { return (await get("/api/blogs")) || []; }
  catch { return []; }
}
export async function getBlog(slug) { return get(`/api/blogs/${encodePathSegment(slug)}`); }
export const productHref = (product) => product?.category?.slug && product?.subcategory?.slug
  ? `/${encodePathSegment(product.category.slug)}/${encodePathSegment(product.subcategory.slug)}/${encodePathSegment(product.slug)}`
  : `/product/${encodePathSegment(product?.slug)}`;

// Homepage catalogue: real products flagged `isFeatured` in the admin panel, one
// per product line so the grid stays varied, plus the current offer products.
// Only the fields the cards render are sent to the client.
const HOME_LINES = ['polo-t-shirts', 'hoodies-jackets', 'institute-backpacks', 'diary-set', 'water-bottle', 'trophy', 'notebook', 'lanyard-and-id-card'];
const cardFields = (product) => ({
  _id: product._id,
  name: product.name,
  slug: product.slug,
  image: product.images?.find(item => item.type !== 'video')?.url || null,
  imageAlt: product.images?.[0]?.altText || product.name,
  colors: product.attributes?.color?.length || 0,
  category: product.category ? { name: product.category.name, slug: product.category.slug } : null,
  subcategory: product.subcategory ? { name: product.subcategory.name, slug: product.subcategory.slug } : null,
});
export async function getHomeCatalogue() {
  const [all, offers] = await Promise.all([
    get('/api/products/all?limit=400').catch(() => null),
    get('/api/products/discounted').catch(() => null),
  ]);
  const usable = (all?.items || []).filter(item => item.isActive !== false && item.category?.slug && item.subcategory?.slug && item.images?.length);
  const featuredPool = usable.filter(item => item.isFeatured);
  const featured = [];
  for (const line of HOME_LINES) {
    const match = featuredPool.find(item => item.subcategory.slug === line);
    if (match) featured.push(match);
  }
  for (const item of featuredPool) {
    if (featured.length >= 8) break;
    if (!featured.some(chosen => chosen.subcategory.slug === item.subcategory.slug)) featured.push(item);
  }
  return {
    featured: featured.slice(0, 8).map(cardFields),
    offers: (offers?.products || []).filter(item => item?.category?.slug && item?.subcategory?.slug).slice(0, 4).map(cardFields),
    productCount: all?.total || 0,
  };
}

// Homepage hero slides (Admin → Hero banners). Optional: on any failure the
// homepage falls back to its built-in hero.
export async function getHeroSlides() {
  const slides = await get('/api/slides/active', { next: { revalidate: 60 } }).catch(() => null);
  return Array.isArray(slides) ? slides.filter(slide => slide?.src) : [];
}
