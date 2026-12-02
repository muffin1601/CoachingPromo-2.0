# nginx: single-hop redirects for coachingpromo.in

Replacement file: [`nginx/coachingpromo.in`](nginx/coachingpromo.in). It replaces
`/etc/nginx/sites-enabled/coachingpromo.in` on the server. The other sites on the
server (`printkee.com`, `mfglobalservices.com`) are not touched.

## What changes

| | Before | After |
|---|---|---|
| `http://` or non-www + old path | 2 hops (host redirect, then path redirect) | **1 hop** to the final URL |
| Old-path rules | `rewrite` lines in the www block only | one `map` used by all three server blocks |
| Discontinued paths (410) | www only | every host, and the 8 discontinued polo products added |
| `/bags` | → `/bags/institute-backpacks` (a subcategory) | → `/categories/bags` (the bags category page) |
| `/stationery`, `/apparel-accessories` | 404 | → category pages |
| Rules that existed only in Next.js (`/blog`, `__CANONICAL__`, `/winter-collection`, …) | 2 hops from http/non-www | 1 hop |
| Query strings | kept | kept (`$is_args$args`) |

Every other redirect destination is unchanged. Before writing the file, I checked that all 33 existing destinations return 200 on the live site.
The proxy block to Next.js (`127.0.0.1:3100`) is copied unchanged.

## Install (about 2 minutes)

```bash
# 1. Back up the current file, OUTSIDE sites-enabled. nginx loads every file in
#    that folder, so a backup left there would be loaded as a second config.
sudo cp /etc/nginx/sites-enabled/coachingpromo.in /root/coachingpromo.in.nginx.bak-$(date +%F)

# 2. Put the new file in place (upload seo-recovery/nginx/coachingpromo.in first, e.g. with scp)
sudo cp ~/coachingpromo.in /etc/nginx/sites-enabled/coachingpromo.in

# 3. Test the syntax. Do NOT reload if this fails.
sudo nginx -t

# 4. Apply it with no downtime
sudo systemctl reload nginx
```

**Rollback**, if anything looks wrong:
```bash
sudo cp /root/coachingpromo.in.nginx.bak-YYYY-MM-DD /etc/nginx/sites-enabled/coachingpromo.in
sudo nginx -t && sudo systemctl reload nginx
```

## Verify

From any machine with Node 18+:
```bash
node seo-recovery/tools/verify-nginx.mjs
```
It requests every rule (84 redirects + 23 gone paths) on `http://coachingpromo.in`,
`https://coachingpromo.in` and `https://www.coachingpromo.in` (321 checks). Each
request must reach its final URL in **one** hop, and that URL must load (200), or the path must return 410.

- Baseline before the change: 228 of 321 fail (two hops from http/non-www).
- Expected after **both** the nginx reload and the frontend deploy: `PASS`.
- A few www checks (the discontinued polo 410s, `/winter-collection`) depend on the frontend deploy as well as nginx.

Quick manual check:
```bash
curl -sI http://coachingpromo.in/apparel/polo-t-shirts | grep -iE '^HTTP|^location'
# HTTP/1.1 301 Moved Permanently
# Location: https://www.coachingpromo.in/apparel-accessories/polo-t-shirts
```

## Notes
- `map` blocks must sit outside `server {}`. That's fine here, because files in `sites-enabled` are included inside `http {}`. The variable names are prefixed `cp_`, so they can't clash with the other sites.
- `if (...) { return ...; }` at server level is the safe use of `if` in nginx.
- To add a redirect later, add one line to `map $uri $cp_redirect`. To retire a URL, add it to `map $uri $cp_gone`. Then run `nginx -t` and reload.
- The same rules exist in `next-frontend/lib/redirects.mjs`, so the app behaves identically if nginx is ever bypassed.
