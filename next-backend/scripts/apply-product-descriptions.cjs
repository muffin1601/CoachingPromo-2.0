// Imports reviewed product copy from seo-recovery/product-content/output/*.json
// into products.description.short / description.long (and optionally
// seo.metaDescription).
//
//   node scripts/apply-product-descriptions.cjs                    # dry run (read-only)
//   node scripts/apply-product-descriptions.cjs --apply            # write
//   node scripts/apply-product-descriptions.cjs --apply --replace-thin --replace-meta
//        --replace-thin: also replace existing descriptions under 100 words
//        also replaces existing one-line seo.metaDescription values
//   node scripts/apply-product-descriptions.cjs --restore <backup.json>
//        puts back the exact previous values from a backup written by --apply
//
// Safety: only empty description fields are filled. Text already written in
// the admin panel is never overwritten. Every --apply run first saves the
// previous values of every touched product to a timestamped backup file.
const path = require('node:path');
const fs = require('node:fs');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { MongoClient, ObjectId } = require('mongodb');

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const replaceMeta = args.includes('--replace-meta');
// --replace-thin also replaces existing descriptions shorter than THIN_WORDS
// words in total (e.g. the 22-69 word generic umbrella copy).
const replaceThin = args.includes('--replace-thin');
const THIN_WORDS = 100;
const restoreFile = args.includes('--restore') ? args[args.indexOf('--restore') + 1] : null;
const contentDir = path.resolve(__dirname, '../../seo-recovery/product-content');
// Treats an object accidentally saved as text ("{ short: '', long: '' }") as empty.
const blank = value => {
  const text = String(value || '').replace(/<[^>]*>/g, '').trim();
  return !text || /^\{\s*short:\s*(''|"")\s*,\s*long:\s*(''|"")\s*\}$/.test(text);
};

function loadCopy() {
  const dir = path.join(contentDir, 'output');
  const entries = fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort()
    .flatMap(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
  for (const e of entries) {
    if (!e.id || !e.slug || blank(e.short) || blank(e.long)) throw new Error(`Incomplete entry: ${JSON.stringify(e).slice(0, 120)}`);
  }
  return entries;
}

async function main() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not set');
  const client = new MongoClient(process.env.MONGO_URI);
  await client.connect();
  try {
    const products = client.db().collection('products');

    if (restoreFile) {
      const backup = JSON.parse(fs.readFileSync(restoreFile, 'utf8'));
      for (const item of backup.products) {
        console.log(`${apply ? 'RESTORE' : 'WOULD RESTORE'} ${item.slug}`);
        if (apply) await products.updateOne({ _id: new ObjectId(item.id) }, { $set: { description: item.description, 'seo.metaDescription': item.metaDescription ?? '' } });
      }
      if (!apply) console.log('\nDry run. Add --apply to restore.');
      return;
    }

    const copy = loadCopy();
    const plan = [];
    for (const entry of copy) {
      const doc = await products.findOne({ _id: new ObjectId(entry.id) }, { projection: { slug: 1, description: 1, seo: 1 } });
      if (!doc) { console.log(`SKIP ${entry.slug}: product id not found`); continue; }
      // Whitespace-insensitive, so the slug cleanup script can run before or after this one.
      if (doc.slug.replace(/\s+/g, '') !== entry.slug.replace(/\s+/g, '')) { console.log(`SKIP ${entry.slug}: slug changed in DB to ${doc.slug}`); continue; }
      const current = typeof doc.description === 'object' && doc.description ? doc.description : { short: typeof doc.description === 'string' ? doc.description : '', long: '' };
      const words = `${current.short || ''} ${current.long || ''}`.replace(/<[^>]*>/g, ' ').split(/\s+/).filter(Boolean).length;
      const thin = replaceThin && words < THIN_WORDS;
      const next = {
        short: thin || blank(current.short) ? entry.short.trim() : current.short,
        long: thin || blank(current.long) ? entry.long.trim() : current.long,
      };
      const set = {};
      if (next.short !== current.short || next.long !== current.long) {
        // Write the whole object when the field is null or a legacy string,
        // where dotted paths ("description.short") cannot be created.
        if (typeof doc.description === 'object' && doc.description) {
          if (next.short !== current.short) set['description.short'] = next.short;
          if (next.long !== current.long) set['description.long'] = next.long;
        } else set.description = next;
      }
      if (entry.metaDescription && (blank(doc.seo?.metaDescription) || replaceMeta)) {
        if (doc.seo && typeof doc.seo === 'object') set['seo.metaDescription'] = entry.metaDescription.trim();
        else set.seo = { metaDescription: entry.metaDescription.trim() };
      }
      if (!Object.keys(set).length) { console.log(`KEEP ${doc.slug}: already has copy`); continue; }
      plan.push({ doc, set });
      console.log(`${apply ? 'UPDATE' : 'WOULD UPDATE'} ${doc.slug}: ${Object.keys(set).join(', ')}`);
    }

    console.log(`\n${plan.length} of ${copy.length} products ${apply ? 'to update' : 'would be updated'}.`);
    if (!apply) { console.log('Dry run only. Re-run with --apply to write.'); return; }

    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupFile = path.join(contentDir, `backup-before-apply-${stamp}.json`);
    fs.writeFileSync(backupFile, JSON.stringify({ created: new Date().toISOString(), products: plan.map(({ doc }) => ({
      id: String(doc._id), slug: doc.slug, description: doc.description ?? null, metaDescription: doc.seo?.metaDescription ?? null,
    })) }, null, 1));
    console.log(`Backup of previous values: ${backupFile}`);

    for (const { doc, set } of plan) await products.updateOne({ _id: doc._id }, { $set: { ...set, updatedAt: new Date() } });
    console.log(`Updated ${plan.length} products. Restore with: node scripts/apply-product-descriptions.cjs --restore "${backupFile}" --apply`);
  } finally {
    await client.close();
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
