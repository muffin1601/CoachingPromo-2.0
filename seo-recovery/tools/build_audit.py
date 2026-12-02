"""Build seo-recovery/GSC-URL-AUDIT.xlsx and .csv from GSC exports + crawls.
Usage: python build_audit.py <scratch_dir> <out_dir>"""
import csv, json, re, sys, collections
from urllib.parse import urlsplit, unquote
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.utils import get_column_letter
from openpyxl.workbook.properties import CalcProperties

S, OUT = sys.argv[1], sys.argv[2]
gsc = list(csv.DictReader(open(f'{S}/gsc_urls.csv', encoding='utf-8')))
LIVE = json.load(open(f'{S}/crawl_live.json', encoding='utf-8'))
FIX = json.load(open(f'{S}/crawl_fixed.json', encoding='utf-8'))
products = json.load(open(f'{S}/products_all.json', encoding='utf-8'))['items']
blogs = json.load(open(f'{S}/blogs.json', encoding='utf-8'))
blogs = blogs if isinstance(blogs, list) else blogs.get('blogs', [])
sitemap = set(LIVE['sitemap'])
BASE = 'https://www.coachingpromo.in'

strip = lambda s: re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', s or '')).strip()
def desc_words(p):
    d = p.get('description') or {}
    if isinstance(d, str): return len(strip(d).split())
    return len(strip(d.get('short')).split()) + len(strip(d.get('long')).split())
prod_by_slug = {p['slug']: p for p in products}
prod_by_collapsed = {re.sub(r'\s+', '', p['slug']): p for p in products}
subcats = {(p['category']['slug'], p['subcategory']['slug']) for p in products}
cats = {c for c, _ in subcats}
blog_ids = {b['_id'] for b in blogs} | {b.get('slug') for b in blogs if b.get('slug')}
PRIVATE = ('/admin', '/api', '/account', '/cart', '/checkout', '/customize', '/favorites', '/forgot-password',
           '/login', '/profile', '/register', '/resetpassword', '/search', '/blogs/post')

def page_type(url):
    u = urlsplit(url); path = unquote(u.path).rstrip('/') or '/'
    segs = [s for s in path.split('/') if s]
    if '__CANONICAL__' in path: return 'Legacy placeholder (__CANONICAL__)'
    if path == '/': return 'Home'
    if any(path == p or path.startswith(p + '/') for p in PRIVATE): return 'Private/utility'
    if path.startswith('/.well-known') or path.endswith('.xml'): return 'Machine file'
    if segs[0] in ('blog', 'blogs'): return 'Blog index' if len(segs) == 1 else 'Blog post'
    if segs[0] == 'categories': return 'Category'
    if segs[0] in ('apparel', 'tshirts') or path in ('/stationery/metal-pen',): return 'Legacy path'
    if len(segs) == 1: return 'Static page' if segs[0] in ('about', 'contact', 'offers') else 'Junk/malformed'
    if len(segs) == 2: return 'Subcategory'
    if len(segs) == 3: return 'Product'
    return 'Other'

def db_state(url, ptype):
    segs = [unquote(s) for s in urlsplit(url).path.split('/') if s]
    if ptype == 'Product':
        p = prod_by_slug.get(segs[2]) or prod_by_collapsed.get(re.sub(r'\s+', '', segs[2]))
        if not p: return 'Product NOT in DB', None
        right = (p['category']['slug'], p['subcategory']['slug']) == (segs[0], segs[1])
        return ('Product exists' if right else f"Product exists under /{p['category']['slug']}/{p['subcategory']['slug']}"), p
    if ptype == 'Subcategory': return ('Subcategory exists' if tuple(segs) in subcats else 'Subcategory NOT in DB'), None
    if ptype == 'Category': return ('Category exists' if segs[1] in cats else 'Category NOT in DB'), None
    if ptype == 'Blog post': return ('Blog exists' if segs[1] in blog_ids else 'Blog NOT in DB'), None
    return 'n/a', None

def describe(r):
    h = r['hops']; last = h[-1]
    robots = ' / '.join(x for x in [last.get('robots'), ('X-Robots-Tag: ' + last['xRobots']) if last.get('xRobots') else None] if x) or ''
    return {'status': ' -> '.join(str(x['status']) for x in h), 'final': last['url'] if len(h) > 1 else '',
            'hops': len(h) - 1, 'canonical': last.get('canonical') or '', 'robots': robots, 'last': last,
            'noindex': 'noindex' in robots}

def cls(d):
    last = d['last']; pre = f"{d['hops']}-hop redirect -> " if d['hops'] else ''
    if last['status'] != 200: return f"{pre}{last['status']}"
    if d['noindex']: return pre + '200 noindex'
    if d['canonical'] and d['canonical'] != last['url']: return pre + '200 canonicalised elsewhere'
    return pre + '200 indexable'

def diagnose(issue, url, ptype, db, prod, L, F):
    """Return (intended, quality, root cause, fix, implementation status)."""
    lc = cls(L); path = urlsplit(url).path
    q = ''
    if prod is not None:
        w = desc_words(prod)
        q = (f'Thin: {w} description words; name+attributes only; ~92% of text shared with sibling products'
             if w < 50 else f'{w} description words')
    if ptype == 'Product' and 'academy' in path:
        return ('Index (clean URL)', q, 'Malformed DB slug containing whitespace ("academy -polo-t-shirt"); Google saw a newline/space URL',
                'Run next-backend/scripts/fix-product-slug-whitespace.cjs --apply; storefront now resolves old slug and 308s to clean URL',
                'Code done; DB script ready (not run)')
    if '/hoodies-jackets/' in path and 'hoodies-jackets' not in (db or '') and ptype == 'Product' and 'exists under' in db:
        return ('Exclude (redirect to real product URL)', q,
                'Subcategory JSON-LD ItemList built product URLs with hard-coded fallback /apparel-accessories/hoodies-jackets/ (lib/seo.js); '
                'page then returned 200 with redirect inside RSC payload (Next 15 metadata streaming) instead of a real 308',
                'Fallback removed (listing slugs passed explicitly); generateMetadata now issues a real 308; htmlLimitedBots makes metadata blocking',
                'Implemented')
    if ptype == 'Product' and db == 'Product NOT in DB':
        return ('Exclude (404)', '', 'Product removed from catalogue (Dec 2025 static data cleanup) but URL returned 200 + conflicting robots (index,follow + noindex) = soft 404',
                'notFound() moved into generateMetadata; URL now returns a real HTTP 404 with a single noindex',
                'Implemented')
    if ptype == 'Blog post' and db == 'Blog NOT in DB':
        return ('Exclude (404)', '', 'Truncated blog ObjectId (malformed inbound/old link); returned 200 soft 404',
                'Now a real HTTP 404', 'Implemented')
    if ptype in ('Private/utility', 'Machine file') and issue.startswith('Excluded'):
        return ('Exclude (noindex) - intentional', '', 'Intentional: account/cart/customiser utility pages or machine file',
                'None. Leave excluded; do not validate this issue in GSC', 'No change needed')
    if issue.startswith('Not found'):
        if 'graduation-honor-cards' in path:
            return ('Exclude (410)', '', 'Retired product; nginx returns 410. Next.js rule pointed to a non-existent page (redirect -> 404)',
                    'Dead-end Next.js rule removed; nginx 410 retained', 'Implemented')
        if '__CANONICAL__' in path:
            return ('Exclude (redirect)', '', 'Legacy CRA index.html shipped href="__CANONICAL__"; old fix redirected to /customize which has no route (404)',
                    'Now 308 -> /customize/all', 'Implemented')
        return ('Exclude (404) - intentional', '', 'Junk URL ("&", "$") from malformed external/old link', 'None; a 404 is correct', 'No change needed')
    if issue.startswith('Page with redirect'):
        if L['hops'] >= 2:
            return ('Exclude (redirect)', '', 'Two-hop chain: nginx apex->www 301, then legacy-path redirect',
                    'Apply legacy path map on apex host in nginx (see NGINX-RECOMMENDATIONS.md) for single hop', 'Pending server config')
        if L['hops'] == 1:
            return ('Exclude (redirect) - intentional', '', 'Legitimate permanent redirect (apex/http -> https://www, or legacy path -> new path)',
                    'None. Expected to remain in this report; do not validate', 'No change needed')
    if issue.startswith('Alternate'):
        if L['hops'] or lc == '200 indexable':
            return ('Index final URL' if not L['hops'] else 'Exclude (redirect) - intentional', q,
                    'Historical: last crawled Apr-Jul 2026 under the old CRA app (literal __CANONICAL__ canonical / apex duplicates). URL is now self-canonical or redirects',
                    'None in code. Will clear on recrawl', 'No change needed')
    if issue.startswith('Crawled'):
        if path.endswith('sitemap.xml'):
            return ('Not a page', '', 'Sitemap file reported as a URL; normal', 'None', 'No change needed')
        if L['hops']:
            return ('Exclude (redirect) - intentional', q, 'Apex/http variant of an indexable URL; redirects to www', 'None', 'No change needed')
        if ptype == 'Product':
            return ('Index', q, 'Thin, near-duplicate product page: description empty for 247/250 products; only name + 3 attributes are unique',
                    'Write 120-250 unique words per product in admin (description.short/long) - priority list in PRODUCT-CONTENT sheet. '
                    'Code now shows the existing meta description as visible intro and brand-suffixes titles', 'Content action required')
        if ptype == 'Blog post':
            return ('Index', 'Overlapping topics (several T-shirt posts); ObjectId URLs', 'Low differentiation between posts; titles such as "Basu Classes" are not descriptive',
                    'Consolidate overlapping T-shirt posts, add slugs and descriptive titles, expand to 800+ words of original guidance', 'Content action required')
        return ('Index', '', 'Low differentiation', 'Strengthen unique copy and internal links', 'Content action required')
    return ('Review', q, 'Unclassified', 'Manual review', 'Open')

rows = []
by_url = collections.defaultdict(list)
for g in gsc: by_url[g['url']].append(g)
for url, gs in by_url.items():
    L = describe(LIVE['results'][url]); F = describe(FIX['results'][url])
    ptype = page_type(url); db, prod = db_state(url, ptype)
    issue = ' + '.join(sorted({g['issue'].replace('‘', "'").replace('’', "'").replace('�', "'") for g in gs}))
    intended, quality, cause, fix, status = diagnose(issue, url, ptype, db, prod, L, F)
    final_for_sm = L['final'] or url
    verification = f'Fixed build (local, pre-deploy): {cls(F)}'
    if status == 'Pending server config': verification += ' (nginx hop not emulated locally)'
    if status == 'Content action required': verification = 'Technically valid (200, self-canonical, in sitemap); awaiting content'
    rows.append({
        'Original reported URL': url, 'Search Console issue': issue,
        'Last crawled': max(g['last_crawled'] for g in gs),
        'Current HTTP status (live)': L['status'], 'Redirect destination': L['final'], 'Redirect hops': L['hops'],
        'Current canonical URL': L['canonical'], 'Robots directives': L['robots'],
        'In sitemap (final URL)': 'Yes' if final_for_sm in sitemap else 'No',
        'Page type': ptype, 'Database existence': db, 'Content quality': quality,
        'Intended indexability': intended, 'Root cause': cause, 'Recommended fix': fix,
        'Implementation status': status, 'Verification status': verification,
        'Live classification': cls(L), 'Fixed-build classification': cls(F),
    })
rows.sort(key=lambda r: (r['Search Console issue'], r['Implementation status'], r['Original reported URL']))
cols = list(rows[0].keys())

with open(f'{OUT}/GSC-URL-AUDIT.csv', 'w', newline='', encoding='utf-8-sig') as f:
    w = csv.DictWriter(f, fieldnames=cols); w.writeheader(); w.writerows(rows)

# ---------- workbook ----------
F_ = 'Arial'
H = Font(name=F_, bold=True, color='FFFFFF'); HF = PatternFill('solid', fgColor='1F4E78')
N = Font(name=F_, size=10); B = Font(name=F_, size=10, bold=True); T = Font(name=F_, size=14, bold=True)
wb = Workbook()

def table(ws, headers, data, start=1, widths=None):
    for c, h in enumerate(headers, 1):
        cell = ws.cell(start, c, h); cell.font = H; cell.fill = HF; cell.alignment = Alignment(wrap_text=True, vertical='top')
    for r, row in enumerate(data, start + 1):
        for c, v in enumerate(row, 1):
            cell = ws.cell(r, c, v); cell.font = N; cell.alignment = Alignment(wrap_text=isinstance(v, str) and len(v) > 40, vertical='top')
    for c in range(1, len(headers) + 1):
        ws.column_dimensions[get_column_letter(c)].width = (widths or {}).get(c, 18)
    ws.freeze_panes = ws.cell(start + 1, 1)
    ws.auto_filter.ref = f'A{start}:{get_column_letter(len(headers))}{start + len(data)}'

# Summary
ws = wb.active; ws.title = 'Summary'
ws['A1'] = 'coachingpromo.in - Search Console URL audit'; ws['A1'].font = T
ws['A2'] = f"GSC baseline 30 Nov 2026. Live crawl {LIVE['crawledAt'][:16]}Z (Googlebot UA). Fixed build = local production build of the patched code against the live API."
ws['A2'].font = N
gsc_totals = [('Indexed', 200, None), ('Page with redirect', 182, 'Page with redirect'), ('Crawled - currently not indexed', 154, 'Crawled - currently not indexed'),
              ('Alternate page with proper canonical tag', 33, 'Alternate page with proper canonical tag'), ('Discovered - currently not indexed', 14, None),
              ("Excluded by 'noindex' tag", 12, "Excluded by 'noindex' tag"), ('Duplicate without user-selected canonical', 9, None),
              ('Not found (404)', 4, 'Not found (404)'), ('Redirect error', 3, None), ('Duplicate, Google chose different canonical', 1, None), ('Server error (5xx)', 0, None)]
hdr = ['Search Console issue', 'GSC total pages', 'Exported example URLs', 'Not exported', 'Note']
for c, h in enumerate(hdr, 1):
    x = ws.cell(4, c, h); x.font = H; x.fill = HF
for i, (name, total, key) in enumerate(gsc_totals, 5):
    ws.cell(i, 1, name).font = N
    ws.cell(i, 2, total).font = Font(name=F_, size=10, color='0000FF')
    if key:
        ws.cell(i, 3, f'=COUNTIF(\'URL Audit\'!B:B,"*{key.split(" (")[0]}*")').font = N
    else:
        ws.cell(i, 3, 0).font = N
    ws.cell(i, 4, f'=B{i}-C{i}').font = N
    ws.cell(i, 5, 'Export not supplied - no URLs fabricated' if not key and total else '').font = N
end = 4 + len(gsc_totals)
ws.cell(end + 1, 1, 'Not indexed (sum of reasons)').font = B
ws.cell(end + 1, 2, f'=SUM(B6:B{end})').font = B
ws.cell(end + 1, 3, f'=SUM(C6:C{end})').font = B
ws.cell(end + 2, 1, 'GSC "Total pages" values are typed from the 30 Nov 2026 report supplied by the user (blue).').font = Font(name=F_, size=9, italic=True)
r0 = end + 4
ws.cell(r0, 1, 'Implementation status of exported URLs').font = B
statuses = sorted({r['Implementation status'] for r in rows})
for i, s in enumerate(statuses, r0 + 1):
    ws.cell(i, 1, s).font = N
    ws.cell(i, 2, f"=COUNTIF('URL Audit'!P:P,A{i})").font = N
ws.cell(r0 + len(statuses) + 1, 1, 'Unique exported URLs').font = B
ws.cell(r0 + len(statuses) + 1, 2, f"=COUNTA('URL Audit'!A:A)-1").font = B
ws.column_dimensions['A'].width = 46; ws.column_dimensions['B'].width = 16; ws.column_dimensions['C'].width = 20
ws.column_dimensions['D'].width = 14; ws.column_dimensions['E'].width = 44

# URL Audit
ws2 = wb.create_sheet('URL Audit')
widths = {1: 60, 2: 30, 3: 12, 4: 16, 5: 50, 6: 8, 7: 50, 8: 28, 9: 10, 10: 18, 11: 26, 12: 36, 13: 26, 14: 60, 15: 60, 16: 22, 17: 40, 18: 26, 19: 26}
table(ws2, cols, [[r[c] for c in cols] for r in rows], widths=widths)

# Root causes
ws3 = wb.create_sheet('Root Causes')
rc = [
    ('RC1', 'Critical', 'Soft 404s and soft redirects on every dynamic route',
     'Next.js 15.5 streams metadata to Googlebot (treated as JS-capable). "200 OK" is flushed before generateMetadata/page finish, so notFound() and permanentRedirect() became 200 pages with conflicting robots meta or a redirect embedded in the RSC payload. Backend timeouts (5 s) produced the same 200+noindex on valid URLs.',
     'Migration to Next.js (26-30 Sep 2026)', 'next.config.mjs htmlLimitedBots:/.*/; routeMetadata gatekeeper -> real 404/308; API helper throws on 5xx/timeouts (-> 500, Google retries); timeout 5s->10s', 'Implemented + verified locally'),
    ('RC2', 'High', 'Wrong product URLs advertised in structured data',
     'collectionPageSchema used a hard-coded fallback /apparel-accessories/hoodies-jackets/<slug> because the subcategory API returns products without category/subcategory. Every subcategory page published wrong URLs for all its products; ~40 were crawled and reported.',
     'Present in old CRA code (crawled from Apr 2026); carried into Next on 30 Sep 2026 (71b7f0d)', 'Listing slugs passed explicitly; products without resolvable path omitted', 'Implemented + verified locally'),
    ('RC3', 'High', 'Thin, near-duplicate product pages',
     '247/250 products have an empty description; unique text is name + ~12 attribute words. Sibling product pages share ~92% of their text. Google crawls and declines to index ("Crawled - currently not indexed" grew 51 -> 154 between 15 Sep and 14 Nov 2026).',
     'Catalogue data (pre-existing); exposed as more URLs were crawled after the migration', 'Write unique descriptions in admin (priority list); code shows existing meta description as visible intro; brand suffix on titles', 'Content action required'),
    ('RC4', 'Medium', 'Legacy __CANONICAL__ placeholder URLs',
     'The old CRA index.html shipped <link rel="canonical" href="__CANONICAL__">; un-prerendered pages produced /<path>/__CANONICAL__ URLs.', 'Pre-migration (CRA)', 'Redirect rules (existing) + /customize/__CANONICAL__ -> /customize/all', 'Implemented'),
    ('RC5', 'Low', 'Two-hop redirect chains', 'nginx redirects apex -> www, then Next/nginx applies the legacy path redirect.', 'nginx config (not in repo)', 'Apply legacy map on apex server block', 'Pending server config'),
    ('RC6', 'Low', 'Sitemap listed a redirecting URL', '/winter-collection was redirected to /new-year-collection on 20 Nov 2026 but stayed in the sitemap.', '20 Nov 2026 (d0733c3)', 'Sitemap drops any URL that is a redirect source', 'Implemented + verified locally'),
    ('RC7', 'Low', 'Dead-end redirect rules', '/promotional-items/graduation-honor-cards and /stationery/writing-instruments/metal-pen redirected to non-existent pages.', 'redirects.mjs', 'Rule removed (nginx 410 stays) / retargeted to custom-metal-pen', 'Implemented + verified locally'),
    ('RC8', 'Low', 'Malformed product slug', '"academy -polo-t-shirt" contains whitespace.', 'Catalogue data', 'DB script (dry-run default) + tolerant resolver with 308', 'Code done; DB script not run'),
]
table(ws3, ['ID', 'Severity', 'Problem', 'Evidence / mechanism', 'Introduced', 'Fix', 'Status'],
      [list(x) for x in rc], widths={1: 6, 2: 10, 3: 34, 4: 80, 5: 30, 6: 55, 7: 24})

# Sitemap audit
ws4 = wb.create_sheet('Sitemap Audit')
sm_rows = []
gsc_by_url = {r['Original reported URL']: r['Search Console issue'] for r in rows}
for u in sorted(FIX['sitemap']):
    d = describe(FIX['results'][u]) ; dl = describe(LIVE['results'][u]) if u in LIVE['results'] else None
    sm_rows.append([u, page_type(u), cls(dl) if dl else 'not in live sitemap', cls(d), d['last'].get('title') or '', d['last'].get('h1') or '',
                    d['last'].get('words'), d['last'].get('jsonLd') or '', gsc_by_url.get(u, '')])
table(ws4, ['Sitemap URL (fixed build)', 'Page type', 'Live', 'Fixed build', 'Title', 'H1', 'Rendered words', 'JSON-LD types', 'GSC issue (if exported)'],
      sm_rows, widths={1: 70, 2: 14, 3: 22, 4: 22, 5: 50, 6: 40, 7: 10, 8: 30, 9: 30})

# Product content
ws5 = wb.create_sheet('Product Content')
crawled_not_indexed = {urlsplit(r['Original reported URL']).path for r in rows if 'Crawled' in r['Search Console issue']}
pr = []
for p in sorted(products, key=lambda p: (p['category']['slug'], p['subcategory']['slug'], p['slug'])):
    path = f"/{p['category']['slug']}/{p['subcategory']['slug']}/{p['slug']}"
    seo = p.get('seo') or {}
    pr.append([BASE + path, p['name'], p['category']['slug'], p['subcategory']['slug'], desc_words(p), 'Yes' if seo.get('metaTitle') else 'No',
               'Yes' if seo.get('metaDescription') else 'No', len(p.get('images') or []), json.dumps(p.get('attributes') or {}, ensure_ascii=False)[:120],
               'Yes' if path in crawled_not_indexed else '', ''])
table(ws5, ['Product URL', 'Name', 'Category', 'Subcategory', 'Description words', 'Meta title set', 'Meta description set', 'Images',
            'Attributes', 'GSC: crawled not indexed', 'New description written? (fill in)'], pr,
      widths={1: 70, 2: 32, 3: 18, 4: 22, 5: 12, 6: 10, 7: 10, 8: 8, 9: 50, 10: 14, 11: 20})
yellow = PatternFill('solid', fgColor='FFFF00')
for r in range(2, len(pr) + 2): ws5.cell(r, 11).fill = yellow
ws5.cell(len(pr) + 3, 1, 'Legend: yellow column K is for the content team to mark progress (e.g. "Yes - 2026-12-05"). Target 120-250 original words per product: use case, material, sizes, branding methods, MOQ/lead time.').font = Font(name=F_, size=9, italic=True)

# Timeline
ws6 = wb.create_sheet('Timeline')
tl = [
    ('2025-12-12', 'git 161cc83', 'Static product data files removed; removed polo product URLs later served as soft 404s', 'Verified (git)'),
    ('2026-03-06', 'git 4c974a1', 'SSR/prerender added to CRA app; CRA index.html carried href="__CANONICAL__"', 'Verified (git, backup)'),
    ('2026-04 to 07', 'GSC last-crawled', 'Alternate-canonical URLs last crawled under CRA app', 'Verified (GSC export)'),
    ('2026-09-15', 'GSC chart', 'Crawled - currently not indexed = 51; Page with redirect = 145', 'Verified (GSC export)'),
    ('2026-09-26 to 29', '.migration-backups', 'Migration CRA+Express -> Next.js 15 + next-backend; DB shared; no product slug changes (250/250 identical)', 'Verified (backup diff)'),
    ('2026-09-30', 'git 71b7f0d', 'collectionPageSchema with hoodies-jackets fallback shipped in Next app', 'Verified (git)'),
    ('2026-10-03 to 07', 'git 96a3f2b..cd151a7', 'SEO content/redirect work; metadata via routeMetadata (streamed)', 'Verified (git)'),
    ('2026-10-05 to 11-14', 'GSC chart', 'Crawled - currently not indexed 78 -> 154; noindex 7 -> 12; Page with redirect 184-193', 'Verified (GSC export)'),
    ('2026-11-20', 'git 8d80840..87b84f5', 'Winter/New Year collection pages; /winter-collection redirected but left in sitemap', 'Verified (git)'),
    ('n/a', 'Deployment history', 'Server deploy dates / nginx changes not available in repo', 'Unverified'),
    ('n/a', 'Indexed-pages chart', '"Indexed" trend export not supplied; decline magnitude taken from user description', 'Unverified'),
]
table(ws6, ['Date', 'Source', 'Event', 'Evidence'], [list(x) for x in tl], widths={1: 18, 2: 22, 3: 100, 4: 22})

wb.calculation = CalcProperties(fullCalcOnLoad=True)
wb.save(f'{OUT}/GSC-URL-AUDIT.xlsx')
print('rows', len(rows), collections.Counter(r['Implementation status'] for r in rows))
