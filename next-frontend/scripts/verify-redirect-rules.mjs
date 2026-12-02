import assert from 'node:assert/strict';
import { canonicalPathFor, canonicalRedirectUrl, goneAlternative, isPrivateIndexPath, legacyRedirectPath } from '../lib/redirects.mjs';

const exportedRedirects = [
  ['/', null],
  ['/apparel-accessories/round-neck-t-shirts', null],
  ['/blogs/68db8b6fa1067ff6294de953', null],
  ['/categories/apparel-accessories', null],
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
  ['/products/institute-backpack', '/product/institute-backpack'],
  ['/products/water-bottle', '/product/water-bottle'],
  ['/tshirts', '/apparel-accessories/polo-t-shirts'],
  ['/blog', '/blogs'],
  ['/blog/example-article', '/blogs/example-article'],
  ['/__CANONICAL__', '/'],
  ['/blogs/__CANONICAL__', '/blogs'],
  ['/customize/__CANONICAL__', '/customize/all'],
  ['/apparel-accessories/__CANONICAL__', '/categories/apparel-accessories'],
  ['/apparel-accessories/polo-t-shirts/__CANONICAL__', '/apparel-accessories/polo-t-shirts'],
  ['/stationery/graduation-degree-folders/__CANONICAL__', '/stationery/graduation-degree-folders'],
  ['/stationery/markers/__CANONICAL__', '/categories/stationery'],
  ['/stationery/attendance-registers/personalized-attendance-registers%3C', '/stationery/attendance-registers/personalized-attendance-registers'],
  ['/stationery/attendance-registers/personalized-attendance-registers<', '/stationery/attendance-registers/personalized-attendance-registers'],
];

for (const [source, destination] of exportedRedirects) {
  assert.equal(legacyRedirectPath(source), destination, source);
  // The same rules must still apply after the path has been lowercased.
  assert.equal(canonicalPathFor(source), destination, `lowercased ${source}`);
}

// Uppercase page URLs collapse to one lowercase URL; files and tokens keep their case.
for (const [source, destination] of [
  ['/APPAREL-ACCESSORIES/POLO-T-SHIRTS', '/apparel-accessories/polo-t-shirts'],
  ['/Apparel/Polo-T-Shirts', '/apparel-accessories/polo-t-shirts'],
  ['/Blogs/Basu-Classes-Custom-T-Shirts-And-Bags', '/blogs/basu-classes-custom-t-shirts-and-bags'],
  ['/apparel-accessories/polo-t-shirts', null],
  ['/Winter%20Wear%20Collection%202027.webp', null],
  ['/CALENDERS%202027/1/2.webp', null],
  ['/resetpassword/AbC123', null],
  ['/api/Products/x', null],
  ['/_next/static/AbC.js', null],
]) assert.equal(canonicalPathFor(source), destination, source);

// Discontinued products answer 410 Gone.
assert(goneAlternative('/apparel-accessories/polo-t-shirts/institute-polo-tshirts'), 'discontinued polo must be gone');
assert(goneAlternative('/promotional-items/graduation-honor-cards'), 'honour cards must be gone');
assert.equal(goneAlternative('/apparel-accessories/polo-t-shirts/academy-polo-t-shirt'), null, 'live product must not be gone');

assert.equal(
  canonicalRedirectUrl('http://localhost:3100/__CANONICAL__?source=legacy', '/').href,
  'https://www.coachingpromo.in/?source=legacy',
  'internal server hosts must never leak into public redirects',
);
assert.equal(
  canonicalRedirectUrl('http://localhost:3100/current-path?q=one', null).href,
  'https://www.coachingpromo.in/current-path?q=one',
  'canonical-host redirects preserve the path and query string',
);

for (const path of ['/customize/polotshirt', '/customize/roundneck', '/admin/products', '/cart', '/blogs/post']) {
  assert.equal(isPrivateIndexPath(path), true, `${path} must not be indexed`);
}
for (const path of ['/', '/blogs', '/categories/bags', '/bags/jute-bag']) {
  assert.equal(isPrivateIndexPath(path), false, `${path} must remain indexable`);
}

console.log(`PASS ${exportedRedirects.length} canonical and legacy redirect path rules`);
