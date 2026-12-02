// Usage: node crawl.mjs <gsc_urls.csv> <out.json> [baseUrl]
import fs from 'node:fs';
const [, , gscCsv, outFile, base = 'https://www.coachingpromo.in', local] = process.argv;
const toLocal = (u) => { if (!local) return [u, {}]; const x = new URL(u); if (!/coachingpromo\.in$/.test(x.hostname)) return [u, {}]; return [local + x.pathname + x.search, { 'x-forwarded-host': x.hostname, 'x-forwarded-proto': x.protocol.replace(':','') }]; };
const UA = 'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';

const parseCsv = (text) => {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [h, ...r] = rows; return r.filter(x => x.length > 1).map(x => Object.fromEntries(h.map((k, i) => [k, x[i]])));
};

const decode = s => s?.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;|&apos;/g, "'").trim();
const attr = (tag, name) => decode(tag.match(new RegExp(`${name}=["']([^"']*)["']`, 'i'))?.[1]);
function analyse(html) {
  const head = html.slice(0, html.indexOf('</head>') > 0 ? html.indexOf('</head>') : 200000);
  const metas = [...html.matchAll(/<meta\b[^>]*>/gi)].map(m => m[0]);
  const meta = (k) => { const t = metas.find(m => new RegExp(`(name|property)=["']${k}["']`, 'i').test(m)); return t ? attr(t, 'content') : null; };
  const links = [...html.matchAll(/<link\b[^>]*>/gi)].map(m => m[0]);
  const canon = links.filter(l => /rel=["']canonical["']/i.test(l)).map(l => attr(l, 'href'));
  const h1s = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map(m => decode(m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')));
  const body = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<head[\s\S]*?<\/head>/i, ' ');
  const text = decode(body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')) || '';
  const robotsAll = metas.filter(m => /name=["'](robots|googlebot)["']/i.test(m)).map(m => attr(m, 'content'));
  const ld = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)].map(m => { try { const j = JSON.parse(m[1]); return [].concat(j).map(x => x['@type']).join('+'); } catch { return 'INVALID'; } });
  return {
    title: decode(head.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]) || null,
    titleCount: (html.match(/<title[^>]*>/gi) || []).length,
    description: meta('description'), robots: robotsAll.join(' | ') || null,
    canonical: canon[0] || null, canonicalCount: canon.length,
    ogTitle: meta('og:title'), ogImage: meta('og:image'), ogUrl: meta('og:url'),
    h1: h1s.join(' || ') || null, h1Count: h1s.length, words: text.split(' ').filter(Boolean).length,
    jsonLd: ld.join(','), notFoundText: /could not be found|page not found|404/i.test(text.slice(0, 3000)),
    textSample: text.slice(0, 160),
  };
}

async function probe(url) {
  const hops = []; let cur = url;
  for (let i = 0; i < 10; i++) {
    let res;
    const [target, extra] = toLocal(cur);
    try { res = await fetch(target, { redirect: 'manual', headers: { 'user-agent': UA, accept: 'text/html,*/*', ...extra }, signal: AbortSignal.timeout(30000) }); }
    catch (e) { hops.push({ url: cur, status: 'ERR', error: String(e.cause?.code || e.message) }); return { url, hops }; }
    const loc = res.headers.get('location');
    const h = { url: cur, status: res.status, xRobots: res.headers.get('x-robots-tag'), server: res.headers.get('server') };
    hops.push(h);
    if (res.status >= 300 && res.status < 400 && loc) { await res.arrayBuffer().catch(() => {}); cur = new URL(loc, cur).toString(); continue; }
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('html')) Object.assign(h, analyse(await res.text()));
    else { h.contentType = ct; await res.arrayBuffer().catch(() => {}); }
    return { url, hops };
  }
  return { url, hops, loop: true };
}

const gsc = parseCsv(fs.readFileSync(gscCsv, 'utf8'));
const smXml = await (await fetch(`${local || base}/sitemap.xml`, { headers: { 'user-agent': UA } })).text();
const sitemap = [...smXml.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => decode(m[1]));
const urls = [...new Set([...gsc.map(r => r.url), ...sitemap])];
console.error(`gsc rows ${gsc.length}, sitemap ${sitemap.length}, unique ${urls.length}`);
const results = {}; let i = 0;
async function worker() { while (i < urls.length) { const u = urls[i++]; results[u] = await probe(u); if (i % 50 === 0) console.error(i); } }
await Promise.all(Array.from({ length: 6 }, worker));
fs.writeFileSync(outFile, JSON.stringify({ crawledAt: new Date().toISOString(), sitemap, results }, null, 1));
console.error('done');
