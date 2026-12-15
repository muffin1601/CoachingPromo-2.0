export const CANONICAL_HOST = 'www.coachingpromo.in';

const privateIndexPrefixes = [
  '/admin', '/api', '/account', '/cart', '/checkout', '/catalogue', '/customize',
  '/favorites', '/forgot-password', '/login', '/profile', '/register',
  '/resetpassword', '/search', '/blogs/post', '/institute-dashboard', '/institutes/login',
];

// Products permanently discontinued (confirmed by the business, Dec 2026).
// 410 Gone lets Google drop them faster than a 404. Do not redirect these to
// a category: Google treats irrelevant redirects as soft 404s.
const gonePaths = new Map([
  ...[
    'coaching-promotional-polo-tshirts', 'event-branding-polo-tshirts', 'institute-cotton-polo-tshirts',
    'institute-events-polo-tshirts', 'institute-polo-tshirts', 'premium-institute-polo-tshirts',
    'printed-coaching-polo-tshirts', 'sports-uniform-polo-tshirts',
  ].map(slug => [`/apparel-accessories/polo-t-shirts/${slug}`, { label: 'polo T-shirts', href: '/apparel-accessories/polo-t-shirts' }]),
  ['/promotional-items/graduation-honor-cards', { label: 'promotional items', href: '/categories/promotional-items' }],
]);

export function goneAlternative(pathname) {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return gonePaths.get(normalized) || null;
}

const exactLegacyPaths = new Map([
  ['/account', '/profile'],
  ['/winter-collection', '/new-year-collection'],
  ['/blog', '/blogs'],
  ['/tshirts', '/apparel-accessories/polo-t-shirts'], // matches nginx (live since before Sep 2026)
  // Bare category paths (also in nginx): send them to the real category pages.
  ['/apparel', '/categories/apparel-accessories'],
  ['/apparel-accessories', '/categories/apparel-accessories'],
  ['/bags', '/categories/bags'],
  ['/promotional-items', '/categories/promotional-items'],
  ['/stationery', '/categories/stationery'],
  ['/apparel/graduation-gown', '/apparel-accessories/graduation-gown'],
  ['/apparel/graduation-hat', '/apparel-accessories/graduation-hat'],
  ['/apparel/graduation-hood', '/apparel-accessories/graduation-hood'],
  ['/apparel/formal-shirts', '/apparel-accessories/shirts'],
  ['/apparel/polo-t-shirts', '/apparel-accessories/polo-t-shirts'],
  ['/apparel/round-neck-t-shirts', '/apparel-accessories/round-neck-t-shirts'],
  ['/apparel-accessories/sports-t-shirts', '/apparel-accessories/sports-jersey'],
  ['/stationery/metal-pen', '/stationery/customized-pens'],
  ['/stationery/writing-instruments/metal-pen', '/stationery/customized-pens/custom-metal-pen'],
  ['/stationery/markers/markers-product', '/categories/stationery'],
  ['/__CANONICAL__', '/'],
  ['/blogs/__CANONICAL__', '/blogs'],
  ['/apparel-accessories/__CANONICAL__', '/categories/apparel-accessories'],
  ['/stationery/markers/__CANONICAL__', '/categories/stationery'],
]);

// Case-insensitive, because request paths are lowercased before matching.
const exactLegacyLookup = new Map([...exactLegacyPaths].map(([source, destination]) => [source.toLowerCase(), destination]));

export function legacyRedirectPath(pathname) {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  const exact = exactLegacyLookup.get(normalized.toLowerCase());
  if (exact) return exact;

  // A legacy placeholder escaped into crawlable links at several hierarchy
  // depths. Consolidate every occurrence with its real parent URL.
  const canonicalPlaceholder = normalized.match(/^(.*)\/__CANONICAL__$/i);
  if (canonicalPlaceholder) {
    const parent = canonicalPlaceholder[1] || '/';
    if (['/apparel-accessories', '/bags', '/promotional-items', '/stationery'].includes(parent)) {
      return `/categories${parent}`;
    }
    // "/customize" has no index route; avoid a redirect that ends in a 404.
    if (parent === '/customize') return '/customize/all';
    return parent;
  }

  // Search Console found an old product link with a trailing "<". Browsers
  // percent-encode that character before middleware sees it, so handle both
  // representations and permanently consolidate it with the clean URL.
  const malformedSuffix = normalized.match(/^(.*?)(?:%3C|<)$/i);
  if (malformedSuffix?.[1]) return malformedSuffix[1];

  const oldBlog = normalized.match(/^\/blog\/(.+)$/);
  if (oldBlog) return `/blogs/${oldBlog[1]}`;

  const oldProduct = normalized.match(/^\/products\/([^/]+)$/);
  if (oldProduct) return `/product/${oldProduct[1]}`;

  return null;
}

// The catalogue matches slugs case-insensitively (Mongoose `lowercase: true`),
// so /APPAREL-ACCESSORIES/POLO-T-SHIRTS rendered a duplicate 200 page with its
// own canonical. Page URLs are lowercased; files and case-sensitive routes are not.
const caseSensitivePrefixes = ['/_next', '/api', '/uploads', '/resetpassword', '/.well-known'];
export function lowercasePath(pathname) {
  if (pathname === pathname.toLowerCase()) return null;
  if (caseSensitivePrefixes.some(prefix => pathname === prefix || pathname.startsWith(`${prefix}/`))) return null;
  if (/\.[a-z0-9]{2,5}$/i.test(pathname.split('/').pop() || '')) return null; // static file
  return pathname.toLowerCase();
}

/** Single-hop destination path for a request, or null when no redirect is needed. */
export function canonicalPathFor(pathname) {
  const lower = lowercasePath(pathname);
  return legacyRedirectPath(lower || pathname) || lower;
}

export function isPrivateIndexPath(pathname) {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return privateIndexPrefixes.some(prefix => normalized === prefix || normalized.startsWith(`${prefix}/`));
}

export function canonicalRedirectUrl(requestUrl, destinationPath) {
  const source = new URL(requestUrl);
  const destination = new URL(destinationPath || source.pathname, `https://${CANONICAL_HOST}`);
  destination.search = source.search;
  return destination;
}

