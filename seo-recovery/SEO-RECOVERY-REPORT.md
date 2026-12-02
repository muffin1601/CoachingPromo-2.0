# coachingpromo.in: indexing recovery report

**Baseline:** Google Search Console, 30 Nov 2026. 200 pages indexed, 412 not indexed.
**Evidence used:** the 5 GSC exports in the repo root (385 unique URLs), a live crawl with a Googlebot user agent (30 Nov), git history, `.migration-backups/` (code and DB snapshot from 26–29 Sep), the live catalogue API, and a production build of the patched code tested locally against the live API.

Companion files:
- `GSC-URL-AUDIT.xlsx` / `.csv`: every exported URL with its status, redirect hops, canonical, robots directives, sitemap inclusion, DB existence, root cause, fix and verification. Also contains sheets for root causes, the sitemap audit, product content and the timeline.
- `NGINX-RECOMMENDATIONS.md`: the server-side changes, which can't be made from this repo.
- `tools/`: the crawler and audit builder, for re-checking after deploy.

> **Export coverage:** exports were supplied for 5 of the 10 issue types. No URL lists exist for *Discovered – not indexed* (14), *Duplicate without user-selected canonical* (9), *Redirect error* (3), *Google chose different canonical* (1), or *Indexed* (200). Those counts appear in the summary sheet, and no URLs were invented for them.

---

## 1. What caused the decline

There is no single cause. Two code defects from the September migration were made worse by a long-standing content problem.

| # | Severity | Cause | Introduced | Status |
|---|---|---|---|---|
| RC1 | **Critical** | **Soft 404s and soft redirects on every dynamic route.** Next.js 15.5 streams metadata to Googlebot, so `200 OK` is sent before the page decides. Missing products, categories and blogs returned **200** with both `index, follow` and `noindex` metas. Wrong-path product URLs returned **200** with the redirect hidden in the RSC payload. A backend timeout (5 s) did the same to *valid* pages, giving Google a `noindex` instead of a retryable error. | Next.js migration, 26–30 Sep | Fixed, verified locally |
| RC2 | High | **Wrong product URLs in structured data.** `collectionPageSchema` fell back to `/apparel-accessories/hoodies-jackets/<slug>` because the subcategory API returns products without category data. Every subcategory page advertised wrong URLs for all of its products. Google crawled about 40 of them (the bulk of the www *Page with redirect* entries). | Old CRA app; carried into Next on 30 Sep (71b7f0d) | Fixed, verified locally |
| RC3 | High | **Thin, near-duplicate product pages.** 247 of 250 products have an **empty description**. Each page's unique text is the product name plus about 12 attribute words, and sibling products share **about 92% of their visible text**. *Crawled – currently not indexed* rose from **51 to 154** between 15 Sep and 14 Nov, and 125 of those are product pages. | Catalogue data (pre-existing) | **Needs content work** (see §4) |
| RC4 | Medium | `__CANONICAL__` URLs: the old CRA `index.html` shipped `<link rel="canonical" href="__CANONICAL__">`. | Pre-migration | Redirects in place; one dead end fixed |
| RC5 | Low | Two-hop redirect chains (nginx apex→www, then legacy path). | nginx | Needs a server change |
| RC6 | Low | `/winter-collection` was redirected on 20 Nov but stayed in the sitemap. | 20 Nov (d0733c3) | Fixed |
| RC7 | Low | Two legacy redirects pointed at pages that don't exist (redirect → 404). | `redirects.mjs` | Fixed |
| RC8 | Low | Product slug `"academy -polo-t-shirt"` contains whitespace. | Catalogue data | Code done; DB script ready |

**Ruled out (with evidence):**
- **Product, category or subcategory slug changes:** all 250 product IDs have the same slug and category in the 26 Sep DB backup and the live API.
- **robots.txt blocking:** only `/admin` and `/api` are disallowed.
- **Sitemap pollution:** 340 of 341 sitemap URLs were already direct 200s with a self-referencing canonical.
- **Server errors:** none observed.

**Unverified:**
- Exact deploy dates. The server deploy log and nginx config aren't in the repo, so dates come from git commit dates.
- The shape of the *Indexed* trend. Its export wasn't supplied.

## 2. What the 412 "not indexed" URLs actually are (385 exported)

| Disposition | URLs | Meaning |
|---|---:|---|
| No change needed | 183 | Legitimate redirects (apex/http→www, legacy paths), intentional `noindex` utility pages (cart, login, customiser), junk 404s, and stale April–July CRA-era canonical reports. **These should stay excluded. Don't start GSC validation for them.** |
| Implemented in code | 52 | Wrong-path `hoodies-jackets` URLs now return a real 308. Removed products and a truncated blog ID now return a real 404. Dead-end redirects are fixed. |
| Content action required | 137 | Valid 200 pages that are self-canonical and in the sitemap, but too thin to index. |
| Pending server config | 11 | Two-hop chains (nginx). |
| DB script ready | 2 | The `academy` slug. |

## 3. Code changes (all in `next-frontend/` unless noted)

| File | Change |
|---|---|
| `next.config.mjs` | `htmlLimitedBots: /.*/`: metadata blocks for all user agents, so `<title>` is in `<head>` and the HTTP status is decided before any bytes are sent. |
| `lib/route-metadata.js` | `loadEntity()` gatekeeper: missing entity → `notFound()` (real 404), wrong product path → `permanentRedirect()` (real 308), blog ID with a slug → 308. Backend errors are no longer swallowed into a 200 with `index, follow`. Product and blog titles get a `\| CoachingPromo` suffix when it's missing. |
| `lib/api.js` | Only 400/404/410 count as "not found". 5xx and timeouts throw, giving a 500 that Google retries instead of a soft 404. Timeout raised from 5 s to 10 s. New `resolveProduct()` tolerates the whitespace slug. |
| `lib/seo.js`, `app/[category]/[subcategory]/page.jsx` | ItemList URLs use the listing's real category and subcategory. The `hoodies-jackets` fallback is removed. |
| `app/[category]/[subcategory]/[product]/page.jsx`, `app/product/[slug]/route.js` | Use `resolveProduct`; compare decoded params. |
| `app/sitemap.js` | Excludes any URL that is itself a redirect source. |
| `lib/redirects.mjs` | `/customize/__CANONICAL__` → `/customize/all`. Dead-end `graduation-honor-cards` rule removed (nginx 410 stays). Metal-pen rule retargeted to `custom-metal-pen`. |
| `react-source/pages/SingleProductPage.jsx` | When the description is empty, shows the existing admin meta description as the visible intro. |
| `scripts/verify-*.mjs` | Tests now *require* a real 308 for wrong-path products (the old test accepted the soft redirect). Sitemap count updated to 340. |
| `next-backend/scripts/fix-product-slug-whitespace.cjs` | **New.** Dry run by default; `--apply` cleans malformed slugs. Not run. |

Design, branding, admin, checkout and data are untouched.

### Verification (local production build against the live API, Googlebot UA)

| URL | Live today | Patched build |
|---|---|---|
| `/apparel-accessories/polo-t-shirts/zzz-does-not-exist` | 200, `index,follow` + `noindex` | **404**, single `noindex` |
| `/apparel-accessories/hoodies-jackets/custom-water-bottles` | 200, `NEXT_REDIRECT` in body | **308** → `/promotional-items/water-bottle/custom-water-bottles` |
| Removed polo products (8 slugs) and truncated blog ID | 200 noindex | **404** |
| Product page with the backend down | 200 + `noindex` (soft 404) | **500** (Google retries) |
| `<title>` location | streamed into `<body>` | in `<head>` |
| Sitemap | 341 URLs incl. 1 redirect | 340 URLs, all direct 200 + self-canonical |

`npm run lint`, `verify:redirects`, `verify:seo` (13 checks), `verify:seo-architecture` (340 pages: unique titles, descriptions and H1s, valid JSON-LD, 331 internal links) and `verify:parity` all pass.

## 4. Content plan (the largest remaining lever)

Code fixes stop the damage. They won't get 137 thin pages indexed. Google has to see a reason to index each product.

1. **Products (125 URLs):** in the admin panel, write **120–250 original words** per product in `description.short` / `description.long`. Cover:
   - who the product is for (institute, school, event)
   - material, sizes and colours
   - branding methods (screen print, embroidery, UV, laser)
   - minimum order and lead time
   - how it differs from its siblings

   The template already renders this server-side under "About {product}". Start with the products in the *Product Content* sheet marked **GSC: crawled not indexed**, and use column K to track progress.
2. **Consolidate near-identical products.** Where several products differ only by name (e.g. `custom-` / `printed-` / `branding-` variants of the same bottle, tote or sash), merge them into one stronger page and 301 the others to it. That's better than writing six thin descriptions.
3. **Blogs (11):**
   - merge the overlapping T-shirt posts (several, including two both titled "Custom T-Shirts for Coaching Institutes")
   - give posts descriptive titles ("Basu Classes" says nothing about the topic)
   - add slugs; the route already 308s from the ID URL once a slug exists
4. **Category and subcategory pages** already carry unique editorial copy and FAQs. Keep linking from them to the products you improve.

## 5. Production deployment plan

1. **Back up.** Run `node next-backend/scripts/backup-migration.cjs` and tag the currently deployed commit so you can roll back.
2. **Deploy the frontend.** On the server: `cd next-frontend && rm -rf .next/cache/fetch-cache && npm ci && npm run build`, then restart the Next process (PM2/systemd). No backend deploy or DB migration is required.
   **Clearing `.next/cache/fetch-cache` is required.** The catalogue changed (new descriptions, blog slugs, renamed product slug), and a stale data cache keeps serving the old records. Tested locally: with the old cache, `academy%20-polo-t-shirt` still returned 200 instead of redirecting.
3. **Smoke test** (≤ 5 min, Googlebot UA):
   ```sh
   UA="Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"
   curl -sI -A "$UA" https://www.coachingpromo.in/apparel-accessories/polo-t-shirts/zzz-test | head -1          # expect 404
   curl -sI -A "$UA" https://www.coachingpromo.in/apparel-accessories/hoodies-jackets/custom-water-bottles | grep -iE '^HTTP|^location'  # expect 308
   curl -sI -A "$UA" https://www.coachingpromo.in/promotional-items/water-bottle/custom-water-bottles | head -1 # expect 200
   curl -s https://www.coachingpromo.in/sitemap.xml | grep -c '<loc>'                                          # expect 340
   ```
   For a full check, run `SEO_TEST_BASE=https://www.coachingpromo.in npm run verify:seo` from `next-frontend`, or re-crawl with `seo-recovery/tools/crawl.mjs`.
4. **Roll back** if any valid page returns 404/500: redeploy the tagged commit. The changes are self-contained, with no data writes.
5. **Optional DB fix:** `node next-backend/scripts/fix-product-slug-whitespace.cjs` (dry run), review the output, then add `--apply`.
6. **nginx:** apply `NGINX-RECOMMENDATIONS.md` (single-hop redirects) and run `nginx -t` before reloading.

## 6. Search Console actions after deploy

- **Resubmit** `https://www.coachingpromo.in/sitemap.xml`.
- **Validate fix:** *Not found (404)*, *Excluded by noindex* (only the product URLs are fixed; utility pages stay excluded by design), and *Alternate page with proper canonical tag*.
- **Don't validate** *Page with redirect*. Those are mostly correct redirects, and the report will never reach zero.
- **Validate** *Crawled – currently not indexed* only after descriptions are written for a meaningful batch. Use URL Inspection → Request indexing for the top 10–20 rewritten products.
- **Expect:** status-code issues should clear within 2–4 weeks of recrawl. Indexing of the product pages depends on the content work and typically follows 2–8 weeks after rewrites.
- **Watch:** "Server error (5xx)" will now show genuine backend outages. Before, those outages were hidden as soft 404s. A spike means the API or MongoDB is slow, and that's worth monitoring (`/ready` on next-backend).

## 7. Side observations (not changed)

- `GET /api/products/all` is unauthenticated and returns the full catalogue, including inactive items. Its `search` parameter is passed straight into `new RegExp()`, which risks ReDoS. Consider validating or escaping it.
- `/tshirts` redirects to `/apparel-accessories/polo-t-shirts` in nginx, but the Next.js rule sends it to `/categories/apparel-accessories`. nginx wins in production; align the two to avoid confusion.
- In production, `/.well-known/ai-catalog.json` currently returns an HTML page. After this deploy, Next serves the JSON file from `public/`.
- The brief supplied for this work was cut off after "Metadata → Social sharing images". Everything up to that point is covered; any later sections were not received.
