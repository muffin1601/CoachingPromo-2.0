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
export async function searchProducts(query) { return get(`/api/products-search/search?q=${encodeURIComponent(query)}`); }
export async function getBlogs() {
  try { return (await get("/api/blogs")) || []; }
  catch { return []; }
}
export async function getBlog(slug) { return get(`/api/blogs/${encodePathSegment(slug)}`); }
export const productHref = (product) => product?.category?.slug && product?.subcategory?.slug
  ? `/${encodePathSegment(product.category.slug)}/${encodePathSegment(product.subcategory.slug)}/${encodePathSegment(product.slug)}`
  : `/product/${encodePathSegment(product?.slug)}`;
