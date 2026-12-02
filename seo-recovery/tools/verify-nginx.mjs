// Verifies the nginx redirect table after a reload.
//   node verify-nginx.mjs [path/to/coachingpromo.in]
// For every exact entry in `map $uri $cp_redirect` / `$cp_gone`, requests the
// path on http://coachingpromo.in, https://coachingpromo.in and
// https://www.coachingpromo.in and expects exactly ONE redirect straight to the
// final https://www URL (which must answer 200), or 410 for gone paths.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const confFile = process.argv[2] || path.join(here, '..', 'nginx', 'coachingpromo.in');
const conf = fs.readFileSync(confFile, 'utf8');
const block = name => conf.match(new RegExp(`map \\$uri \\$${name} \\{([\\s\\S]*?)\\n\\}`))[1];
const entries = text => text.split('\n').map(l => l.replace(/#.*$/, '').trim())
  .filter(l => l.startsWith('/')).map(l => l.replace(/;$/, '').split(/\s+/));

const redirects = entries(block('cp_redirect'));
const gone = entries(block('cp_gone')).map(([p]) => p);
const origins = ['http://coachingpromo.in', 'https://coachingpromo.in', 'https://www.coachingpromo.in'];
const UA = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
const get = url => fetch(url, { redirect: 'manual', headers: { 'user-agent': UA }, signal: AbortSignal.timeout(30000) });

const failures = []; let checks = 0;
const destStatus = new Map();
async function destinationOk(url) {
  if (!destStatus.has(url)) destStatus.set(url, get(url).then(r => r.status));
  return (await destStatus.get(url)) === 200;
}

const jobs = [
  ...redirects.flatMap(([from, to]) => origins.map(o => ({ kind: 'redirect', url: `${o}${from}`, expect: `https://www.coachingpromo.in${to}` }))),
  ...gone.flatMap(p => origins.map(o => ({ kind: 'gone', url: `${o}${p}` }))),
];
let i = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  while (i < jobs.length) {
    const job = jobs[i++]; checks++;
    try {
      const res = await get(job.url);
      if (job.kind === 'gone') {
        if (res.status !== 410) failures.push(`${job.url} -> ${res.status} (expected 410)`);
        continue;
      }
      const location = res.headers.get('location');
      if (![301, 308].includes(res.status) || location !== job.expect) {
        failures.push(`${job.url} -> ${res.status} ${location || ''} (expected one hop to ${job.expect})`);
      } else if (!(await destinationOk(job.expect))) {
        failures.push(`${job.url} -> destination ${job.expect} does not answer 200 (${await destStatus.get(job.expect)})`);
      }
    } catch (error) { failures.push(`${job.url} -> ${error.message}`); }
  }
}));

console.log(`${checks} checks: ${redirects.length} redirects and ${gone.length} gone paths x ${origins.length} entry points`);
if (failures.length) {
  console.log(`FAIL ${failures.length}`);
  for (const origin of origins) console.log(`  ${origin}: ${failures.filter(f => f.startsWith(`${origin}/`)).length} failing`);
  const www = failures.filter(f => f.startsWith('https://www.'));
  if (www.length) { console.log('  www failures:'); for (const f of www) console.log(`    ${f}`); }
  for (const f of failures.slice(0, 40)) console.log(`  ${f}`);
  process.exitCode = 1;
} else console.log('PASS every entry point reaches its final URL in one hop (or 410)');
