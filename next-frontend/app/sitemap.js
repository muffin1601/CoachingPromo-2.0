import { siteUrl, api } from '@/lib/api';
import { hoodieGuides } from '@/lib/hoodie-guides';
import { seoPageEntries } from '@/lib/seo-pages';
import { collections } from '@/lib/collections';
import { legacyRedirectPath } from '@/lib/redirects.mjs';
export const dynamic = 'force-dynamic';
// The backend already includes every active product, without catalogue pagination.
export default async function sitemap() {
  let xml = '';
  try {
    const response = await fetch(api('/sitemap.xml'), { next: { revalidate: 300 }, signal: AbortSignal.timeout(10000) });
    if (response.ok) xml = await response.text();
  } catch { /* Static editorial URLs remain available if the catalogue API is temporarily offline. */ }
  const unescape = value => value.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
  const backendUrls = [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].flatMap(([, entry]) => {
    const loc = entry.match(/<loc>(.*?)<\/loc>/)?.[1];
    if (!loc) return [];
    const url = new URL(unescape(loc));
    const lastModified = entry.match(/<lastmod>(.*?)<\/lastmod>/)?.[1];
    return [{ url: `${siteUrl}${url.pathname}`, ...(lastModified ? { lastModified } : {}) }];
  });
  const collectionUrls = Object.values(collections).map(collection => ({ url: `${siteUrl}${collection.path}`, changeFrequency: 'weekly', priority: 0.9 }));
  const editorialUrls = ['/custom-hoodies-for-coaching-institutes', ...hoodieGuides.map(post => `/blogs/${post.slug}`), ...seoPageEntries.map(page => page.path)]
    .map(path => ({ url: `${siteUrl}${path}`, lastModified: '2026-09-30', changeFrequency: 'monthly', priority: path.startsWith('/blogs/') ? 0.7 : 0.9 }));
  // Institute Network: partner pages and non-empty directories (an outage simply omits them).
  let networkUrls = [];
  try {
    const response = await fetch(api('/api/network/public/sitemap'), { next: { revalidate: 300 }, signal: AbortSignal.timeout(8000) });
    if (response.ok) {
      const network = await response.json();
      networkUrls = [
        { url: `${siteUrl}/institutes`, changeFrequency: 'daily', priority: 0.8 },
        { url: `${siteUrl}/institutes/register`, changeFrequency: 'monthly', priority: 0.8 },
        ...network.cities.map(city => ({ url: `${siteUrl}/institutes/city/${encodeURIComponent(city)}`, changeFrequency: 'weekly', priority: 0.6 })),
        ...network.types.map(type => ({ url: `${siteUrl}/institutes/category/${encodeURIComponent(type)}`, changeFrequency: 'weekly', priority: 0.6 })),
        ...network.institutes.map(item => ({ url: `${siteUrl}/institute/${encodeURIComponent(item.slug)}`, lastModified: item.updatedAt, changeFrequency: 'weekly', priority: 0.6 })),
      ];
    }
  } catch { /* The catalogue sitemap must not depend on the Institute Network API. */ }
  const seen = new Set();
  // Never list a URL that itself redirects (e.g. /winter-collection now 308s
  // to /new-year-collection); sitemaps must contain final canonical URLs only.
  const isRedirectSource = item => Boolean(legacyRedirectPath(new URL(item.url).pathname));
  return [...collectionUrls, ...editorialUrls, ...backendUrls, ...networkUrls]
    .filter(item => !isRedirectSource(item) && !seen.has(item.url) && seen.add(item.url));
}
