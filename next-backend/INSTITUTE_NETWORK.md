# CoachingPromo Institute Network

Free institute registration, public institute pages, traffic tools, an institute
dashboard, and a prepaid wallet / advertising / membership system. All of it sits
beside the existing store. The wallet is **off** by default.

- Backend: `next-backend/network/`, mounted at `/api/network`
- Frontend: `next-frontend/app/institute*`, `components/network/`, `styles/network.css`
- Tests: `next-backend/test/network.test.cjs` (26 integration tests on an in-memory MongoDB)

---

## 1. Audit of the existing system

| Area | What exists | How the network uses it |
|---|---|---|
| API | Express 4 + Mongoose 8, one process (`app.js`/`server.js`), JSON errors | New router at `/api/network`. `app.js` changed only to mount it, keep the raw body for the webhook path, and create `uploads/institutes`. |
| Auth | JWT `{ id }` signed with `JWT_SECRET`; `protect` + `admin` (role `admin`) | Admins reuse their existing login. Institutes get **separate** tokens (`typ: institute`, audience `cp-institute`). `protect` now rejects institute tokens and tokens whose user no longer exists. |
| Catalogue | `Product`, `Category`, `Subcategory` | Institutes select real, active products by reference. Public pages link back to product pages with `?ref=inst_<slug>`. |
| Leads | `Lead` (CoachingPromo sales enquiries) | Not reused. Institute enquiries go to the institute, so they live in their own collection. |
| Legacy institutes | `InstituteData` + `POST /api/register-institute` (no login, no status) | Left untouched for backward compatibility. New registrations use the `Institute` model. |
| Payments | Razorpay order + client signature check for shop orders | Recharges use separate `NetworkPaymentOrder` records. The webhook ignores payments for unknown (storefront) orders. |
| Email | Resend | Used for OTP, approval, reminder and enquiry emails. Skipped if not configured. |
| Frontend | Next 15 App Router, `.cp-store.cp-square` design system, `/admin` with `AdminGate` | New pages reuse the design tokens. The admin modules sit inside the existing admin layout under a new "Institute Network" sidebar group. |

### Problems found in existing code

1. **Fixed (Dec 2026).** `models/user.js` pre-save hook re-hashed the password on every save. It calls `next()` but then carries on. Any save that does not change the password (for example "forgot password" saving a reset token) hashes the stored hash again, and the user can no longer log in until they reset the password. Fix: `if (!this.isModified('password')) return next();`.
2. **Still open, but not reachable from the site:** checkout is switched off (the cart now sends a quote request and `/checkout` redirects to `/cart`). Fix this before re-enabling online payment. `POST /api/payment/create-order` uses the amount sent by the browser, and `/verify` marks whichever `dbOrderId` the browser sends as paid, without checking the amount or who owns the order. A customer could pay ₹1 and have a large order marked paid. The order total should be computed on the server and the order's owner checked.
3. `protect` passed requests through with `req.user = null` when the user no longer existed. This is now a 401.

---

## 2. Database changes

All new collections. No existing collection was altered.

| Collection | Purpose | Key indexes |
|---|---|---|
| `institutes` | Tenant profile, owner login (hashed password, OTP; never serialised), status, promo window, plan cache, homepage controls, selected products, offers, referral code, lifetime counters | unique `slug`, `email`, `phone`, `referralCode`; `status+citySlug`, `status+type`, homepage order, `promo.endAt`, text index |
| `institutedailystats` | Daily roll-up per institute × source (views, enquiries, shares, QR, catalogue clicks, homepage impressions/clicks) | unique `institute+day+source` |
| `instituteenquiries` | Student/parent enquiries | `institute+createdAt` |
| `instituterequirements` | Future requirement planner (feeds demand reports) | `institute`, `neededBy+status`, `product` |
| `networknotifications` | In-app notifications (+ optional email) | unique sparse `dedupeKey` |
| `networkauditlogs` | Append-only audit trail; update and delete are refused | `createdAt`, `institute`, `action` |
| `networksettings` | Single settings document: promo days, reminders, slots, wallet mode, monetisation | unique `key` |
| `wallets` | One per institute; separate `test` and `live` balances (paise) | unique `institute` |
| `wallettransactions` | **Immutable ledger** | unique `idempotencyKey`, unique sparse `receiptNo`, `institute+createdAt` |
| `networkpaymentorders` | Razorpay recharge intents | unique `gatewayOrderId`, unique sparse `gatewayPaymentId` |
| `webhookevents` | Webhook de-duplication | unique `provider+eventId` |
| `adservices` / `adcampaigns` | Admin-defined ad products; purchased campaigns with impressions and clicks | unique `code`; `status+placement+dates` |
| `plans` / `subscriptions` | Membership plans; subscription history | unique `code`; `status+endAt` |

All money is stored in **integer paise**. Prices come from admin-defined records and are never hardcoded.

---

## 3. Features (by phase)

All seven phases are implemented. Live payments and live spending stay off until you switch them on (see §5).

**Phase 1 – Registration and approvals.** `/institutes/register` asks only for the essentials, with logo, description and links optional. It includes a duplicate check while typing, a honeypot field, email OTP verification, admin approval (optional auto-approve, never for flagged duplicates), duplicate flagging (same name in the same city), a referral code (`?ref=CPXXXXXX`) and source tracking. The free period start and end dates are fixed when the institute is approved.

**Phase 2 – Public pages and homepage.** `/institute/<slug>` is rendered on the server and indexable. It shows JSON-LD (`EducationalOrganization`/`School`/`CollegeOrUniversity` + breadcrumbs), cover, logo, offers, selected products, an enquiry form, contact details, social links, map link, share bar and QR modal. Directories at `/institutes`, `/institutes/city/<city>` and `/institutes/category/<type>` return a 404 when empty, and search/paged views are noindex. The homepage **Education Partners** section shows admin-pinned institutes first, then featured (admin-granted or a paid campaign), then a fair daily rotation. The sitemap includes institute and directory URLs.

**Phase 3 – Institute dashboard.** Overview with an onboarding checklist and free-period countdown, profile, logo/cover upload (re-encoded to WebP), product selection from the live catalogue, requirement planner, offers, enquiries (status, call/WhatsApp, CSV), notifications, and a free JSON export of all the institute's own data. Access is controlled by feature keys (`services/features.js`). Free features can never be revoked, and plan limits are set by admin.

**Phase 4 – Traffic and referrals.** Share links carry `?ref=` (WhatsApp, Facebook, X, LinkedIn, email, copy, badge, QR). The dashboard shows per-source views, daily charts, shares, QR downloads, clicks through to the CoachingPromo catalogue, homepage impressions and clicks, an embeddable partner-badge snippet, and an institute-to-institute invite link.

**Phase 5 – Wallet (inactive / test).** Immutable ledger, separate test and live balances, receipts (printable), CSV statements, low-balance alerts, admin credit/debit/refund/service charge (super admin, reason required, idempotent), freeze, ledger reconciliation and crash recovery. Razorpay recharges are credited **only** after a signed webhook or a payment fetched from Razorpay on the server.

**Phase 6 – Advertising.** Admin-defined services (placement, fixed or per-day price, durations, concurrent slots, approval requirement, status). Institutes book with a server-computed quote and pay from the wallet. Each booking has an approval workflow, and rejecting a campaign refunds it in full automatically. Campaigns can be paused, resumed or cancelled (a cancellation before the start date refunds in full). Dates move campaigns to active and completed automatically. Approved homepage campaigns appear in the Education Partners section, and category-page campaigns are served from `GET /api/network/public/ads`. Impressions, clicks and CTR are tracked.

**Phase 7 – Memberships.** Admin-created Free / Growth / Premium plans (price, duration, features, ad discount, limits, trial days, founding-partner discount). Each plan allows one trial per institute and is bought from the wallet. Plans **never renew automatically**. When a plan expires the institute goes back to Free, and its page stays online.

**Free-to-paid transition.** Reminders go out on configurable days (default 30/14/7/1) and on the day after the free period ends. Each is sent once and is safe to re-run. The messages say plainly that nothing is charged automatically and that the free page stays online. Admins can extend the free period for one institute or (super admin) for everyone.

**Super Admin (`/admin/network/*`).** Overview, Institutes, Approvals, Homepage promotion, Traffic, Product selection, Future demand, Campaigns, Ad services, Plans, Wallets, Ledger, Payments (gateway status + webhook log), Revenue, Notifications (broadcast), Settings, Audit log. Each module has date filters, and every report exports to CSV. The CSV files have a UTF-8 BOM so they open directly in Excel, and they are protected against formula injection.

---

## 4. Security

- **Tenant isolation.** Every `/me` query is filtered by the institute ID from the verified token. Tests confirm that institute A cannot read or change institute B's requirements, enquiries or receipts.
- **Separate account types.** Institute tokens are refused by the store and admin APIs, and admin or customer tokens are refused by `/me`. A password reset increments `tokenVersion`, which signs out existing sessions.
- **Super admin.** Wallet mode, monetisation, wallet adjustments, freezes, refunds and the bulk extension of free periods require an email listed in `SUPER_ADMIN_EMAILS`.
- **Money.**
  - Amounts are positive whole numbers of paise, and every price is computed on the server.
  - Debits are one conditional atomic update (`balance >= amount`), so balances cannot go negative. A test fires 8 purchases at once against credit for 3: exactly 3 succeed.
  - Idempotency keys apply to purchases, adjustments and recharges (`recharge:razorpay:<paymentId>`), and webhook events are de-duplicated.
  - The webhook checks an HMAC of the raw body and that the amount and currency match.
  - Test and live balances are separate, and the Razorpay key prefix must match the wallet mode.
  - Ledger rows and audit logs are immutable at the model level.
- **Input handling.** Only http(s) URLs are stored, which blocks `javascript:` links. Uploads are images of 5 MB or less, re-encoded by sharp. Public forms have a honeypot field. OTPs are stored as keyed hashes, expire after 10 minutes and allow 5 attempts. Rate limits apply to registration, login, OTP, enquiries, tracking and payments.
- **Not covered yet.**
  - The rate limiter keeps its counts in the memory of one process. If the API ever runs on more than one server, move the limiter to a shared store such as Redis.
  - Tracking counts are approximate (one view per browser session) and deliberately store no IP addresses.

---

## 5. Launch checklist (money stays off until you do this)

1. Set `SUPER_ADMIN_EMAILS` on the API server and restart.
2. Create plans (code `free` first) and ad services in the admin panel. They start **inactive**.
3. **Test mode:** set the wallet mode to *Test* in Admin → Network settings, using Razorpay **test** keys (`rzp_test_…`) and `RAZORPAY_WEBHOOK_SECRET`. Point the Razorpay webhook to `/api/network/payments/razorpay/webhook`. Test balances never become real credit.
4. **Live (only when you approve):** switch to `rzp_live_…` keys, set `WALLET_LIVE_APPROVED=true`, restart, then in Settings choose *Live* and type `ENABLE LIVE PAYMENTS`. Institutes can then recharge, but cannot spend until you tick *Monetisation launched* and type `ENABLE MONETISATION`.
5. Nothing is deducted automatically at any stage. Institutes spend credit only by confirming a purchase.

## 6. Operations

- Hourly jobs run inside the API process (`NETWORK_JOBS=off` disables them). Admin → Settings → *Run now* triggers them by hand.
- Admin → Wallets → *Reconcile ledger* checks that every balance equals the sum of its posted ledger rows.
- Run `npm test` in `next-backend`. The first run downloads a MongoDB binary for the in-memory test database; the configured `MONGO_URI` is never used by tests.
- Logo and cover images are stored in `next-backend/uploads/institutes/` (git-ignored). Back them up with the other uploads.
