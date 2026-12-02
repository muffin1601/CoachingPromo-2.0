// Imports reviewed blog rewrites from seo-recovery/blog-content/output/*.json.
//
//   node scripts/apply-blog-rewrites.cjs                       # dry run (read-only)
//   node scripts/apply-blog-rewrites.cjs --apply               # write
//   node scripts/apply-blog-rewrites.cjs --restore <backup.json> --apply
//
// Replaces title, slug, content, excerpt, seoTitle, metaDescription, imageAlt,
// category and tags. Keeps media, author, comments, status and dates.
// Old /blogs/<id> URLs permanently redirect to /blogs/<slug> in the storefront.
// Every --apply run first writes a backup of the previous values.
const path = require('node:path');
const fs = require('node:fs');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { MongoClient, ObjectId } = require('mongodb');

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const restoreFile = args.includes('--restore') ? args[args.indexOf('--restore') + 1] : null;
const contentDir = path.resolve(__dirname, '../../seo-recovery/blog-content');
const FIELDS = ['title', 'slug', 'content', 'excerpt', 'seoTitle', 'metaDescription', 'imageAlt', 'category', 'tags'];
const LIMITS = { seoTitle: 70, metaDescription: 170, excerpt: 320, imageAlt: 180, category: 80 };

function loadRewrites() {
  const dir = path.join(contentDir, 'output');
  const posts = fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort()
    .flatMap(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
  for (const p of posts) {
    if (!p.id || !p.title || !p.content || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(p.slug || '')) throw new Error(`Invalid entry ${p.id || p.slug}`);
    for (const [field, max] of Object.entries(LIMITS)) if (p[field] && p[field].length > max) throw new Error(`${p.slug}: ${field} exceeds ${max} characters`);
    if (/<script|on\w+=|javascript:/i.test(p.content)) throw new Error(`${p.slug}: unsafe HTML`);
  }
  if (new Set(posts.map(p => p.slug)).size !== posts.length) throw new Error('Duplicate slugs in rewrite files');
  return posts;
}

async function main() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not set');
  const client = new MongoClient(process.env.MONGO_URI);
  await client.connect();
  try {
    const blogs = client.db().collection('blogs');

    if (restoreFile) {
      const backup = JSON.parse(fs.readFileSync(restoreFile, 'utf8'));
      for (const item of backup.posts) {
        console.log(`${apply ? 'RESTORE' : 'WOULD RESTORE'} ${item.id} "${item.previous.title}"`);
        if (!apply) continue;
        const unset = Object.fromEntries(FIELDS.filter(f => item.previous[f] === undefined).map(f => [f, '']));
        const set = Object.fromEntries(FIELDS.filter(f => item.previous[f] !== undefined).map(f => [f, item.previous[f]]));
        await blogs.updateOne({ _id: new ObjectId(item.id) }, { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) });
      }
      if (!apply) console.log('\nDry run. Add --apply to restore.');
      return;
    }

    const posts = loadRewrites();
    const plan = [];
    for (const post of posts) {
      const doc = await blogs.findOne({ _id: new ObjectId(post.id) });
      if (!doc) { console.log(`SKIP ${post.slug}: blog id not found`); continue; }
      const clash = await blogs.findOne({ slug: post.slug, _id: { $ne: doc._id } }, { projection: { _id: 1 } });
      if (clash) { console.log(`SKIP ${post.slug}: slug already used by ${clash._id}`); continue; }
      const words = post.content.replace(/<[^>]*>/g, ' ').split(/\s+/).filter(Boolean).length;
      plan.push({ doc, post });
      console.log(`${apply ? 'UPDATE' : 'WOULD UPDATE'} /blogs/${doc._id} -> /blogs/${post.slug} | "${doc.title}" -> "${post.title}" | ${words} words`);
    }
    console.log(`\n${plan.length} of ${posts.length} posts ${apply ? 'to update' : 'would be updated'}.`);
    if (!apply) { console.log('Dry run only. Re-run with --apply to write.'); return; }

    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupFile = path.join(contentDir, `backup-before-apply-${stamp}.json`);
    fs.writeFileSync(backupFile, JSON.stringify({ created: new Date().toISOString(), posts: plan.map(({ doc }) => ({
      id: String(doc._id), previous: Object.fromEntries(FIELDS.map(f => [f, doc[f]])),
    })) }, null, 1));
    console.log(`Backup of previous values: ${backupFile}`);

    for (const { doc, post } of plan) {
      const set = Object.fromEntries(FIELDS.filter(f => post[f] !== undefined).map(f => [f, post[f]]));
      await blogs.updateOne({ _id: doc._id }, { $set: { ...set, updatedAt: new Date() } });
    }
    console.log(`Updated ${plan.length} posts. Restore with: node scripts/apply-blog-rewrites.cjs --restore "${backupFile}" --apply`);
  } finally {
    await client.close();
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
