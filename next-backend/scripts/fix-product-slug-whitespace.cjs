// Finds product slugs that contain whitespace or other characters outside
// [a-z0-9-] (e.g. "academy -polo-t-shirt") and proposes a clean slug.
//
//   node scripts/fix-product-slug-whitespace.cjs           # dry run (default, read-only)
//   node scripts/fix-product-slug-whitespace.cjs --apply   # write the changes
//
// Safe to run repeatedly. The storefront resolves the old URL by collapsing
// whitespace and permanently redirects it to the new canonical URL, so no
// redirect rule needs to be added after applying.
require('dotenv').config({ path: require('node:path').join(__dirname, '..', '.env') });
const { MongoClient } = require('mongodb');

const apply = process.argv.includes('--apply');
const clean = slug => String(slug).toLowerCase().replace(/\s+/g, '').replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');

async function main() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not set');
  const client = new MongoClient(process.env.MONGO_URI);
  await client.connect();
  try {
    const products = client.db().collection('products');
    const bad = await products.find({ slug: { $not: /^[a-z0-9]+(-[a-z0-9]+)*$/ } }, { projection: { slug: 1, name: 1 } }).toArray();
    if (!bad.length) { console.log('No malformed product slugs found.'); return; }
    for (const product of bad) {
      const next = clean(product.slug);
      const clash = await products.findOne({ slug: next, _id: { $ne: product._id } }, { projection: { _id: 1 } });
      if (!next || clash) { console.log(`SKIP ${JSON.stringify(product.slug)} -> ${JSON.stringify(next)} (empty or already used)`); continue; }
      console.log(`${apply ? 'UPDATE' : 'WOULD UPDATE'} ${product._id} ${JSON.stringify(product.slug)} -> ${JSON.stringify(next)}`);
      if (apply) await products.updateOne({ _id: product._id }, { $set: { slug: next, updatedAt: new Date() } });
    }
    if (!apply) console.log('\nDry run only. Re-run with --apply to write these changes.');
  } finally {
    await client.close();
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
