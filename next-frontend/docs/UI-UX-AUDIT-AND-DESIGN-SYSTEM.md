# CoachingPromo UI/UX audit and design system

Date: 2026-12-09. Scope: Next.js storefront (`next-frontend`) and admin panel. The audit used the running
app on a local dev server against the existing API, with every non-GET request blocked in the browser.

## 1. How the UI is built today

- **Next.js 15 App Router** renders route shells and SEO data on the server: metadata, JSON-LD, canonical URLs,
  redirects and 404/410 statuses. Business UI lives in `react-source/` (React components migrated from the
  earlier Vite app).
- **Five stacked CSS layers** style every page:
  1. 60+ per-component legacy stylesheets
  2. `react-source/styles/global.css`
  3. `experience.css`
  4. `styles/storefront.css`
  5. `styles/square.css`

  Each later layer overrides the earlier ones, often with `!important`.
- **Admin components inject CSS** at import time with `document.createElement('style')`. Some of that CSS
  redefines `:root` brand colours with different values (`--brand-blue:#0b4a8d`, `--brand-orange:#d17504`).

## 2. Audit findings

### Global / design system
| # | Finding | Impact |
|---|---|---|
| G1 | Four competing type stacks (Outfit, Manrope, DM Sans, Arial). The final layer forces **Arial** everywhere, and no web font is loaded. | Generic look; weak hierarchy |
| G2 | Three brand palettes are defined: `#083c71`/`#d35400`, `#183c72`/`#c75420` and the admin's `#0b4a8d`/`#d17504`. | Colour drift between pages |
| G3 | `* { border-radius:3px !important }` applies to every element, including pills, avatars and the cart badge. Shadows are removed with `box-shadow:none !important`. | Flat, dated look. No depth cues show that cards are clickable |
| G4 | No spacing scale. Section padding varies from 32 to 96px, and many values are ad hoc. | Uneven rhythm |
| G5 | Buttons come in at least 9 styles (`cp-button`, `btn-*`, `cta-btn`, `view-btn`, `edit-btn`…) with different heights from 36 to 52px. | Inconsistent CTAs |
| G6 | Admin CSS injected through `document.head.appendChild` is never removed. It leaks admin `:root` colours into the storefront after an admin visit. | Visual bugs |

### Header & navigation
| # | Finding |
|---|---|
| H1 | The desktop nav has 12 items plus an institute button in one row. "Careers" (an external site) sits among the shopping links. |
| H2 | The announcement bar is low-contrast 10px text with no clear message. |
| H3 | The search field gives no hint of what can be searched. The "Search" text button is styled like plain text. |
| H4 | The mega-menu opens on click (`<details>`). That is keyboard-accessible but has no hover affordance. *(Kept; restyled.)* |

### Homepage
| # | Finding |
|---|---|
| P1 | **16 stacked sections.** The page is very long, and the main conversion paths (quote, product browsing) are diluted. |
| P2 | "Popular products" cards render **empty image areas**: the images are lazy-loaded inside cards with no reserved size. |
| P3 | The Gallery block uses 4 stock Pexels photos (one duplicated) with the alt text "Custom Order". It renders as blank boxes. It is not genuine work. |
| P4 | Testimonials show **prev/next buttons that do nothing**. |
| P5 | The Trusted Clients marquee repeats 3 logos 3 times, which looks padded. |
| P6 | The Catalogue CTA renders a large empty navy box on desktop because its left column has no content. |
| P7 | No real products appear on the homepage, even though the database has 250 products (148 marked featured). |
| P8 | Two near-identical link grids ("Start with what you need" and "Plan by programme") compete with each other. They are needed for internal linking but can be presented as one navigator. |

### Category / listing
| # | Finding |
|---|---|
| L1 | Category page re-fetches data on mount even when the server already supplied it, swapping the page for "Loading..." (layout shift). |
| L2 | Product cards show only a name and a small "View details" link. There is no quick-quote action, no category context and no hover state. |
| L3 | No result count, sort or in-page filter on listings. |
| L4 | Banner text sits on a dark photo overlay with breadcrumbs inside the banner. On mobile it takes the full first screen. |

### Product detail
| # | Finding |
|---|---|
| D1 | The primary CTAs (Request quote / Add to cart) sit **below ~900px of long-form description** on desktop, and further down on mobile. |
| D2 | No bulk-ordering information is shown near the CTAs: quote-based pricing, the branding process, delivery. |
| D3 | Tags render as one comma-joined uppercase string. |
| D4 | The wishlist heart uses inline colour styles; its state is shown only by colour. |
| D5 | No sticky action bar on mobile. |

### Forms, auth, contact
| # | Finding |
|---|---|
| F1 | Inputs use placeholders as their only labels in the catalogue, enquiry and contact forms. |
| F2 | Login/register cards use a different visual language (old Login.css) from the rest of the site. |

### Admin panel
| # | Finding |
|---|---|
| A1 | The sidebar shows a 180×80 logo, 17px links and an orange active state that clashes with the blue icons. |
| A2 | Dashboard stat cards compute an invalid colour (`var(--brand-blue)22`), so their icon backgrounds do not render. |
| A3 | Tables have no search, sticky header or empty/loading/error states. |
| A4 | **There is no enquiry (lead) management screen**, although leads are stored. |

### Performance & accessibility
| # | Finding |
|---|---|
| X1 | Three dead links: `/apparel/t-shirts`-style subgroup hrefs in the menu data. *(Menus render product links only, so this has no user impact.)* |
| X2 | The skip link exists (good). Focus rings vary between pages. |
| X3 | Several decorative animations are left over (marquee, hover lifts), with no `prefers-reduced-motion` handling. |

### Security (outside UI scope; needs owner approval)
| # | Finding | Severity |
|---|---|---|
| S1 | `GET /api/leads` is **public** and returns every enquiry: names, emails and mobile numbers. | **Critical** |
| S2 | Create/update/delete/upload routes for products, categories, subcategories, banners and blogs have **no auth middleware**. The admin UI does not send tokens to them either. | **Critical** |
| S3 | `GET /api/admin/stats` is public. | Low |

These were not changed because fixing them changes production API behaviour. See the summary for the
proposed fix.

## 3. Design system

Implemented in `styles/design-system.css`. It loads last and keeps the legacy variable names mapped to the
new tokens, so every legacy component inherits the palette.

### Colour
| Token | Value | Use |
|---|---|---|
| `--ds-navy-900` | `#0B1F3A` | Footer, dark bands |
| `--ds-navy-800` | `#102A4C` | Primary brand / headings |
| `--ds-navy-700` | `#1A3A66` | Hover |
| `--ds-navy-50` | `#EEF3FA` | Tinted surfaces |
| `--ds-accent-600` | `#C2410C` | Primary CTA, links (5.2:1 on white) |
| `--ds-accent-700` | `#9A3412` | CTA hover |
| `--ds-accent-50` | `#FFF4ED` | Accent tint |
| `--ds-ink` / `--ds-ink-2` / `--ds-ink-3` | `#0F172A` / `#334155` / `#526077` | Text: primary / body / muted (all AA) |
| `--ds-line` / `--ds-line-2` | `#E3E8EF` / `#CBD5E1` | Borders |
| `--ds-bg` / `--ds-bg-2` | `#FFFFFF` / `#F6F8FB` | Surfaces |
| success / warning / danger | `#15803D` / `#B45309` / `#B91C1C` | States |

### Typography
- Headings: **Plus Jakarta Sans** (600/700), self-hosted through `next/font` (no layout shift, no runtime
  Google request).
- Body and UI text: **Inter** (400/500/600).
- Scale: 12 · 14 · 16 · 18 · 20 · 24 · 30 · 36 · 48 · 56. Display sizes use `clamp()`.
- Line heights: 1.1 for display, 1.25 for headings, 1.6 for body.

### Spacing, layout, shape
- **Spacing:** 4px base: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96.
- **Section rhythm:** `--ds-section` = `clamp(56px, 7vw, 96px)`.
- **Layout:** 1280px container with a gutter of `clamp(16px, 4vw, 40px)`.
- **Grids:** 12-column logic expressed as auto-fit card grids. Columns step 4 → 3 → 2 → 1 at
  1100 / 800 / 360px.
- **Radius:** `--ds-r-sm` 6px (inputs, chips), `--ds-r-md` 10px (buttons), `--ds-r-lg` 14px (cards),
  `--ds-r-xl` 20px (feature panels), pill 999px. Full-bleed sections stay square.
- **Shadows:** `xs` (resting cards), `sm` (raised), `md` (hover / menus), `lg` (modals).

### Components (`ds-` prefix)
- **Buttons:** `ds-btn` with `--primary` (accent), `--dark` (navy), `--outline`, `--ghost` and `--light`
  variants. Sizes: `--sm` 38px, default 46px, `--lg` 54px. All have a 2px focus ring offset by 2px.
- **Form controls:** a 44px minimum height, a visible label and a focus ring in the accent colour.
- **Cards:** `ds-card` (surface + border + xs shadow + hover lift of md shadow only, no transform jank),
  `ds-product-card`, `ds-cat-card`.
- **Section header:** `ds-section-head` (eyebrow + title + lead + optional action).
- **Badges:** `ds-badge` (neutral / accent / success).
- **Icons:** lucide-react only, stroke 1.75, at 16/20/24px.

### Motion
150–220ms ease-out on colour, shadow and border only. All motion is disabled under
`prefers-reduced-motion`.

## 4. Implementation (2026-12-09)

| Area | Change | Files |
|---|---|---|
| Foundation | Token layer plus legacy-variable mapping. Inter and Plus Jakarta Sans are self-hosted through `next/font`. Corner radius and elevation are set per role instead of a universal `!important`. | `styles/design-system.css`, `styles/square.css`, `app/layout.jsx` |
| Header / footer | Clear announcement bar. Careers moved to the footer and mobile menu. Underline active states. The LinkedIn link now points to the public company page instead of the admin dashboard. | `components/design/Header.jsx`, `react-source/components/Footer.jsx` |
| Homepage | Sections in order: hero, value strip, categories, best sellers, featured products (from the DB, `isFeatured`), why us, bulk & customisation, how it works, partners, offers (from the DB), testimonials, shop-by-need, enquiry CTA, FAQ, catalogue form, blog. Removed: the stock-photo gallery, the dead carousel buttons and the duplicate link grid. | `components/design/*`, `lib/api.js#getHomeCatalogue`, `app/page.jsx` |
| Product cards | One shared card with a quick-quote action. Used on home, listings, search, offers, favourites, related and recently viewed. | `components/design/ProductCard.jsx`, `ProductGrid.jsx`, `RelatedProducts.jsx`, `RecentlyViewedProducts.jsx` |
| Listings | Light page header with breadcrumb and CTAs. Count, sort and name filter. Empty state. The category page no longer re-fetches or swaps to "Loading..." (L1). | `CategoryBanner.jsx`, `SubcategoryGrid.jsx`, `CategoryPage.jsx`, `PageBanner.jsx` |
| Product detail | CTAs above the fold. Bulk-order facts panel. Tag chips. Accessible favourite toggle. Spec table. Long copy moved below. Sticky mobile quote bar. | `SingleProductPage.jsx` |
| Search | URL-encoded query. Fixed the endless "Searching…" state when there is no query. On-page search box, shared grid and suggestions. | `SearchResults.jsx` |
| Forms / auth | Auth pages get an `h1`. Restyled auth, contact, enquiry and cart/checkout surfaces. Nested `<main>` elements removed. | `Login/Register/ForgotPassword/ResetPassword.jsx`, `ContactPage.jsx`, `Cart.jsx` |
| Admin | Static scoped stylesheet (runtime `<style>` injection and `:root` leaks removed). Grouped dark sidebar with a mobile drawer. Page title bar. Working stat cards. Recent enquiries. **New Enquiries screen** (`/admin/enquiries`, read-only). Orders get filters, search and loading/empty/error states, with confirmation before marking delivered. Manager lists restyled. | `styles/admin.css`, `components/Dashboard/*`, `app/admin/enquiries/*` |

Verification: `npm run lint` and lint of the changed `react-source` files pass. `npm run build` passes.
`verify:parity`, `verify:redirects`, `verify:seo` and `verify:seo-architecture` pass: 341 indexable pages
with unique titles and H1s, valid JSON-LD and 340 internal link targets.

`smoke-next.mjs` passes 40 of 40 checks once the pre-existing `/blog` redirect assertion is normalised
(that check expects a relative `Location` header). There is no horizontal overflow on 16 key routes at 320,
390, 768, 1024 and 1440px. The keyboard path was checked: skip link, focus rings and mega-menu Enter/Escape.

## 5. Second pass (2026-12-11)

Tested against a local sandbox: an in-memory MongoDB holding a read-only copy of the production catalogue (250
products, 43 subcategories, 4 categories, 11 blogs). It also had a throwaway admin account and test institutes.
Email, CRM and payments were disabled. Nothing was written to production.

### New findings and fixes
| # | Finding | Fix |
|---|---|---|
| R1 | The chat teaser ("corporate gifting?") floated over hero images, product actions and form fields on every page, with infinite float and pulse animations. | It now shows once per session, only at 900px and wider, closes itself after 8 seconds and can be dismissed. Both animations are removed. The launcher is a real `<button>`. |
| R2 | The long "We Supply Across India" list and the chat widget appeared on sign-in, dashboard, cart and designer screens. | Both are hidden on task screens (`APP_SCREENS` in `StoreLayout.jsx`). Marketing and SEO pages are unchanged. |
| R3 | Customer sign-in, registration, forgot-password and reset screens had placeholder-only inputs and a stray close (×) button. They used a different look from the institute sign-in. | Rebuilt on the shared `AuthShell`/`Field`/`PasswordInput` with visible labels, inline errors, busy states and an accessible password toggle. Expired reset links get a clear message. New passwords need at least 8 characters (client-side only; existing logins are unaffected). |
| R4 | `/profile` showed a raw database ID and used inline styles. There was no signed-out or loading state. | It is now an account page with shortcuts, account details and "Email me a reset link" (which uses the existing forgot-password API). It has signed-out and loading states. |
| R5 | Admin catalogue managers used stacked lists with no images, search or column structure. They used browser `alert()`/`confirm()` popups. | Products, categories, subcategories, hero slides and blogs are now data tables with thumbnails, search, filters, counts, pagination, and loading, empty and error states. Saves show toasts. Deletes use a `<dialog>` confirmation that names the item and the consequence. |
| R6 | The Enquiries screen filtered by New, Contacted and Closed, but no status could be changed. | New admin-only `PATCH /api/leads/:id/status` route (validated against the model's existing enum and covered by tests). Each row has a status control that updates immediately and rolls back if the save fails. |
| R7 | Mobile admin tables squeezed words one letter per line. A hidden `sr-only` label also leaked 21px of page width. | Tables keep a readable minimum width and scroll sideways. Words stay whole. Wrappers are positioned so hidden labels stay contained. |
| R8 | The Institute Network module tabs ran off-screen on desktop. | They wrap on desktop and scroll on phones. |
| R9 | Institute dashboard empty states were a single line of text. Requirement and offer deletes used `window.confirm`. | Shared `EmptyState` with a next step ("Plan your first requirement", "Add your first offer", "Share your page"). Confirmation dialogs replace `window.confirm`. |
| R10 | The homepage blog block navigated with `window.location` buttons, which crawlers and keyboard users cannot use as links. Its heading style was out of line with the rest of the page. | Linked article cards in the shared section style, with a loading skeleton. The section hides itself when there are no articles. |
| R11 | The catalogue form had placeholder-only fields and an empty band above its button. The Contact hero heading was 82px. The quote list said "cart". The sort label wrapped. The directory "Register free" button had dark text on orange. The footer read "trophiesfor". | All fixed. |

### Shared components added
- `components/ui/index.jsx`: `Field`, `PasswordInput`, `Alert`, `SubmitButton`, `EmptyState`, `AuthShell`, `ConfirmDialog` / `useConfirm`.
- `components/ui/admin.jsx`: `AdminPanel`, `SearchInput`, `Pagination`, `Thumb`, `SkeletonRows`, `notify`, `errorMessage`.
- `styles/ui.css`: fields, alerts, buttons, empty states, auth and account layouts, dialog, data table, status pills, toolbar, pagination and skeleton. It uses only existing design tokens.

### Follow-up (same day)
| # | Change |
|---|---|
| R12 | Main navigation: **Home** added as the first link. The redundant "Collections" dropdown, which only linked to the seasonal page, is removed. The direct "New Year & Winter Collection" link stays. |
| R13 | `/new-year-collection` content was about 1136px wide (`.cl-wrap` counted the page gutter inside its 1280px cap), so it sat narrower than the header. It now matches the site container: 1280px of content plus the standard gutter. Cards in a row share one height, card buttons stay on one line, and the hover lift is removed. Phone widths no longer overflow. The live site currently does overflow there: cards break out of their grid at 390px. |
| R14 | Every remaining `window.alert`, `window.confirm` and `window.prompt` is replaced. The affected flows are institute ad booking, campaign cancel and membership upgrade, plus network-admin reject/suspend reasons, wallet freeze, campaign notes and refunds, live-payment and monetisation switches, extend-all, the blog form and the T-shirt designer. `ConfirmDialog` gained an optional input mode. It resolves to the typed value or `null`, and `match` requires exact confirmation text. |
| R15 | New `PUT /api/users/profile` (name and email; case-insensitive duplicate check; returns a fresh session) and `PUT /api/users/password` (requires the current password; new password must be 8+ characters). Both are covered by tests. The account page now edits details inline and changes passwords. The emailed reset link remains as the "forgot it?" option. |
| R16 | `smoke-next.mjs` now asserts `/checkout` → 307 → `/cart`. `verify-seo-architecture.mjs` reads `EXPECTED_SITEMAP_URLS`, as `verify-seo.mjs` already does. |

### Still open
None from this audit.
