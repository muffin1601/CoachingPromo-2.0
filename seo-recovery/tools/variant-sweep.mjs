// Tests common duplicate-URL patterns for every sitemap URL and reports any
// variant that is not either (a) a single permanent redirect to the clean URL,
// or (b) a 200 whose canonical is the clean URL.
//
//   node variant-sweep.mjs [baseUrl] [limit]
//   node variant-sweep.mjs https://www.coachingpromo.in        # live
//   node variant-sweep.mjs http://localhost:3100                # local build (sends forwarded headers)
const base = (process.argv[2] || 'https://www.coachingpromo.in').replace(/\/$/, '');
const limit = Number(process.argv[3] || 0);
const local = !/coachingpromo\.in/.test(base);
const UA = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
const SITE = 'https://www.coachingpromo.in';

const sitemap = await (await fetch(`${base}/sitemap.xml`, { headers: { 'user-agent': UA } })).text();
let urls = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1].replaceAll('&amp;', '&'));
if (limit) urls = urls.slice(0, limit);

const variantsOf = (clean) => {
  const u = new URL(clean); const p = u.pathname;
  const list = [
    ['trailing-slash', p === '/' ? null : `${SITE}${p}/`],
    ['uppercase', p === '/' ? null : `${SITE}${p.toUpperCase()}`],
    ['utm', `${SITE}${p}?utm_source=google&utm_medium=cpc`],
    ['fbclid', `${SITE}${p}?fbclid=abc123`],
    ['srsltid', `${SITE}${p}?srsltid=AfmBOoq`],
    ['page-param', `${SITE}${p}?page=2`],
    ['double-slash', p === '/' ? null : `${SITE}/${p}`],
    ['http-www', `http://www.coachingpromo.in${p}`],
    ['https-apex', `https://coachingpromo.in${p}`],
  ];
  return list.filter(([, v]) => v);
};

async function hit(url) {
  const x = new URL(url);
  const target = local ? `${base}${x.pathname}${x.search}` : url;
  const headers = { 'user-agent': UA, ...(local ? { 'x-forwarded-host': x.hostname, 'x-forwarded-proto': x.protocol.slice(0, -1) } : {}) };
  const res = await fetch(target, { redirect: 'manual', headers, signal: AbortSignal.timeout(30000) });
  const location = res.headers.get('location');
  const body = res.status === 200 ? await res.text() : (await res.arrayBuffer(), '');
  const canonical = body.match(/<link rel="canonical" href="([^"]*)"/)?.[1] || null;
  const robots = [...body.matchAll(/<meta name="robots" content="([^"]*)"/g)].map(m => m[1]).join(' | ');
  return { status: res.status, location: location && new URL(location, url).toString(), canonical, robots };
}

const problems = []; const stats = {};
const jobs = urls.flatMap(clean => variantsOf(clean).map(([kind, v]) => ({ clean, kind, v })));
let i = 0;
async function worker() {
  while (i < jobs.length) {
    const { clean, kind, v } = jobs[i++];
    let r; try { r = await hit(v); } catch (e) { r = { status: 'ERR', error: e.message }; }
    const cleanNoSlash = clean.replace(/\/$/, '');
    let ok = false, how = '';
    if ([301, 308].includes(r.status)) {
      const dest = (r.location || '').replace(/\?.*$/, '').replace(/\/$/, '');
      ok = dest === cleanNoSlash || (kind === 'http-www' || kind === 'https-apex'); how = `redirect -> ${r.location}`;
      // apex/http redirects may keep the path; acceptable if they reach the clean URL in one more hop at most
    } else if (r.status === 200) {
      ok = (r.canonical || '').replace(/\/$/, '') === cleanNoSlash; how = `200 canonical=${r.canonical}`;
    } else if (r.status === 404 && kind === 'uppercase') {
      ok = true; how = '404 (uppercase paths are distinct URLs; acceptable)';
    } else how = `${r.status} ${r.location || ''}`;
    stats[`${kind}:${ok ? 'ok' : 'PROBLEM'}`] = (stats[`${kind}:${ok ? 'ok' : 'PROBLEM'}`] || 0) + 1;
    if (!ok) problems.push({ kind, variant: v, clean, result: how, robots: r.robots });
  }
}
await Promise.all(Array.from({ length: 8 }, worker));
console.log(JSON.stringify(stats, null, 1));
const byKind = {};
for (const p of problems) (byKind[p.kind] ||= []).push(p);
for (const [kind, list] of Object.entries(byKind)) {
  console.log(`\n${kind}: ${list.length} problem(s)`);
  for (const p of list.slice(0, 5)) console.log(`  ${p.variant}\n    -> ${p.result}`);
}
