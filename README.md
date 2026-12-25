# bitora

متجر إلكتروني متكامل للدروب سيبنج (Dropshipping) يجمع منتجات مختارة بعناية من منصتي **تاجر** و**صفقة** — إلكترونيات، منزل ومطبخ، موضة، جمال وعناية، رياضة، مستلزمات أطفال ومتفرقات. مبني بـ **Next.js + TypeScript + Tailwind CSS v4 + Supabase + Resend + Telegram**.

A production-ready Arabic RTL dropshipping storefront: guest checkout with cash-on-delivery, atomic server-side order processing, admin-only sourcing/profit tracking, and Telegram + email order notifications.

---

## Features

### Storefront (Arabic, RTL, mobile-first, white & clean)
- General dropshipping landing page: hero, categories, best sellers, new arrivals, why-bitora, CTA
- General categories seeded: الإلكترونيات، المنزل والمطبخ، الموضة، الجمال والعناية، الرياضة، مستلزمات الأطفال، أدوات ومتفرقات (+ العروض)
- Products listing with category filter chips + product details (gallery, colors, options, stock states, attributes)
- **Color-linked gallery**: each product color can be linked to specific images; choosing a color updates the gallery (and cart thumbnail/checkout quote) to that color's images, falling back to all images when the color has no linked images
- **Homepage banner links**: each banner slide can open a storefront product (`/products/{slug}`), a custom internal/external link, or no link at all
- Single-option products (e.g. `قياسي`) skip the option picker and add directly to the cart
- Product cards with inline option selection and **أضف للسلة**
- Honest reviews section (empty state until real reviews exist — no fabricated content)
- Persistent guest cart with color support (localStorage, cross-tab sync, no account required)
- Checkout with Egyptian phone/governorate validation, optional alternate phone (رقم الهاتف البديل), a city dropdown that lists cities of the selected governorate, and a server-quoted order summary
- Order success page with new order numbers `BT-XXXXXX` (legacy `BS-XXXXXX` orders still trackable)
- SEO: per-product metadata, canonical URLs, Open Graph/Twitter cards, JSON-LD (Organization/OnlineStore + WebSite + Product + Breadcrumb + FAQ), `sitemap.xml`, `robots.txt`, web manifest, Google Search Console verification + GA4 (env-driven)

### Admin dashboard (`/admin`)
- Supabase Auth login (rate-limited, server-side protected routes: middleware **and** layout guard)
- Stats overview: orders by status, total sales, **total sourcing cost**, **net profit (after product cost + free-shipping cost; paid shipping is pass-through)**, 7-day sales chart, recent orders
- Orders management: search / filter, pagination, order details, status updates
- **Real-time Safka registration lock**: when several admins work on orders at the same time, an order is claimed with «جاري التسجيل» while one admin enters it on Safka, then «تم التسجيل» once confirmed — the Safka serial number is optional and can be added later. Another open account sees the state change live (polled every ~1.5s), cannot register the same order twice, and abandoned claims auto-expire after ~2 minutes
- **Customers CRM** (`/admin/customers`): every purchasing customer is saved automatically by phone from orders (name, phone, last address, orders count, total spent excluding cancelled orders, first/last order), searchable list, full order history per customer, and admin-only notes + tags
- **Abandoned carts** (`/admin/abandoned-carts`): while a customer types in the checkout form their data (name, phone, alternate phone, governorate/city, address, notes) + cart items are auto-saved (debounced, admin-only RLS via write-only RPCs); incomplete checkouts appear here for follow-up, searchable by name/phone/address, and disappear automatically once the order is placed
- **Per-product free shipping**: toggle «شحن مجاني لهذا المنتج» in the product form; when every line in an order is a free-shipping product the whole order ships free (mirrored in the authoritative `create_order` RPC)
- **Sourcing & profit on every order**: each order item snapshots the supplier platform (تاجر / صفقة), real cost price, and supplier link at order time; order details show per-item cost/profit and total order profit
- Products management:
  - create / edit / delete, activate / deactivate, feature toggle, category, options + stock, colors, attributes
  - **dropshipping sourcing fields**: supplier platform (admin-managed list — defaults: `tajer` تاجر / `safqa` صفقة, plus any platforms you add from `/admin/settings`), real cost price, supplier URL (optional), supplier notes (optional)
  - **automatic profit preview** in the product form: profit = selling price − cost price, margin % = profit ÷ selling price
  - products list shows platform badge, cost, profit and margin %
  - **manual display order** (move up/down = storefront order)
- Categories management: add / edit / delete / hide / reorder
- **Settings page** (`/admin/settings`): maintenance mode, announcement bar, contact info, shipping note, **shipping settings** (flat fee / per-governorate fees / free shipping for everyone + free-shipping threshold), **supplier platforms** (add/edit/remove the platforms shown in the product sourcing form), home sections manager (banner hero, categories, deals, best sellers, category showcase, new arrivals, why us, FAQ, CTA — reorderable and toggleable), banner slides with **per-banner links** (link each banner slide to a product, a custom path/URL, or none), categories grid size, offers image, and **Meta Pixel ID**
- Image management: upload (multi), delete, reorder — stored in Supabase Storage; **link existing or newly uploaded images to a product color** so the product page filters images by the selected color
- **Product videos**: upload up to 3 videos per product (MP4/WebM, 50 MB each) and reorder/delete them
- **Analytics dashboard** (`/admin/analytics`): visitors/sessions, pageviews, bounce rate, average visit & page duration, scroll depth, product views (unique visitors + time on product), cart/wishlist/checkout funnel, purchases + revenue, top products, traffic sources & campaigns (UTM / `fbclid` / `gclid`), devices/browsers/OS, top pages, event breakdown, and per-session details (`?days=7|14|30|90`)

### Tracking & Meta ads
- First-party analytics stored in Supabase: `site_visits` (session + attribution), `analytics_pageviews` (duration, scroll depth, resolved product) and `analytics_events` (view_content, add_to_cart, remove_from_cart, add_to_wishlist, remove_from_wishlist, search, initiate_checkout, submit_review, purchase)
- Dwell time is visibility-aware (background tabs are not counted) and flushed with `sendBeacon` on navigation/unload; a heartbeat keeps session duration accurate
- **Meta Pixel** (browser) — `PageView` on route change plus `ViewContent`, `AddToCart`, `AddToWishlist`, `Search`, `InitiateCheckout`, `Purchase` with shared `event_id`
- **Meta Conversions API** (server) — same events with SHA-256 hashed user data and `_fbp`/`_fbc` cookies, so Pixel and CAPI deduplicate correctly; `Purchase` is sent only from the server (never from `/api/track`)
- Tracking is always best-effort: a tracking/CAPI failure never blocks browsing, cart or checkout

### Order notifications
- **Email (Resend)** — branded bitora HTML notification to `ADMIN_EMAIL`.
- **Telegram** — instant message via a bot (`TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID`).
- Both are **best-effort**: a notification failure is logged and never deletes/rolls back a saved order.

### Dropshipping data privacy (important)
- Real supplier cost, platform and supplier URL live in a separate `product_sourcing` table with **admin-only RLS** — the storefront (`anon`) can never read them.
- The `create_order` RPC copies a snapshot into `order_items` (`cost_price`, `platform`, `supplier_url`) for historical profit reporting.
- The RPC's response to the customer contains **no** cost/platform/supplier data.

### Security model (see `sql/` for the full picture)
- **Price manipulation impossible** — the client sends only `product_id / size / color / quantity`; prices and totals are computed inside the `create_order` Postgres function.
- **Overselling impossible** — `SELECT ... FOR UPDATE` row locks on `product_sizes` inside a single transaction.
- **RLS everywhere** — anon can only read the catalog; orders/order_items/sourcing have no anon access; admin (authenticated) manages everything.
- **No service-role key in the app at all** — order creation runs through a validated `SECURITY DEFINER` RPC; admin writes run through the admin's own session.
- Resend API key and Telegram bot token are server-only; notification failures never roll back a saved order.
- In-memory rate limiting on order submission, tracking and admin login; honeypot field on checkout.

---

## Tech stack

| Layer | Choice |
|---|---|
| Framework | Next.js (App Router, Server Actions, Server Components) |
| Language | TypeScript (strict) |
| Styling | Tailwind CSS v4 (brand tokens in `globals.css`: white base + brand green `#C8F000` accent) |
| Database / Auth / Storage | Supabase (Postgres RLS + Auth + Storage) |
| Email | Resend (server-only) |
| Telegram | Bot API via `fetch` (server-only) |
| Images | Custom `next/image` loader → `/api/image` (sharp resize + WebP + long CDN/browser cache; no Vercel Image Optimization quota) |
| Validation | Zod (shared client/server schemas) |
| Tests | Vitest |

## Brand system

White dominates the UI; the brand green is used only for CTAs, badges,
selected states, and accents. Logo files: `public/bitora-logo.png` and the
favicon/app icon `src/app/icon.png`. Derived shades live in
`src/app/globals.css` (`brand-strong`, `brand-soft`, `brand-ink`, `brand-line`).

---

## Project structure

```
sql/                      # Database: schema, RLS, storage, functions, seed, dropshipping upgrade
src/
  actions/                # Server Actions (checkout, tracking, admin auth/products/orders)
  app/
    (store)/              # Public storefront (white header/footer layout)
      page.tsx            # Home
      products/           # Listing (+ category/offers/search filters) + [slug] details
      cart/ checkout/ order-success/ track/
    admin/
      login/              # Admin login
      (dashboard)/        # Protected: dashboard, orders, customers, products, categories, coupons, reviews, analytics, settings
    api/track/            # Analytics events + best-effort CAPI forwarding
    sitemap.ts robots.ts
  components/
    ui/                   # Design system: Button, Input, Badge, Modal, Toast, ...
    layout/ products/ cart/ checkout/ admin/ orders/
  lib/
    supabase/             # Server client + middleware session handling
    db/                   # Query layer (products, categories, orders, settings) + types
    validation/           # Zod schemas (checkout, product)
    cart/                 # localStorage cart store (product+size+color lines)
    analytics/            # Client tracker (pageviews, dwell, scroll) + event helpers
    meta/                 # Meta Pixel loader, shared event data, CAPI sender
    email/                # Resend sender + branded HTML template
    telegram/             # Telegram bot order notification (server-only)
    profit.ts             # calcProfit(price, costPrice) -> profit + margin %
    rate-limit.ts format.ts slugify.ts constants.ts
tests/                    # Vitest unit tests
docs/TESTING.md           # Full manual QA plan
```

---

## Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Environment variables

Copy `.env.example` → `.env.local` and fill in:

```env
NEXT_PUBLIC_SUPABASE_URL=https://YOUR-PROJECT-REF.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR-ANON-PUBLIC-KEY
NEXT_PUBLIC_SITE_URL=http://localhost:3000
RESEND_API_KEY=re_xxxxxxxx
RESEND_FROM_EMAIL="bitora <orders@yourdomain.com>"
ADMIN_EMAIL=admin@bitora.com
TELEGRAM_BOT_TOKEN=
TELEGRAM_CHAT_ID=
```

> **Never** add `SUPABASE_SERVICE_ROLE_KEY` — the app is designed to work without it.

### 3. Database

In the Supabase dashboard → **SQL Editor**, run in order:

1. `sql/01_schema.sql` — tables (incl. `product_sourcing`, categories, product_colors, settings), indexes, RLS
2. `sql/02_storage.sql` — `product-images` bucket + storage policies
3. `sql/03_functions.sql` — base `create_order` + `admin_dashboard_stats` RPCs
4. `sql/04_seed.sql` — *(optional)* general categories + 8 dropshipping demo products with sourcing data (تاجر/صفقة)
5. `sql/05_seed_real_images.sql` — *(optional)* Unsplash images for the demo products
6. `sql/06_visits_and_admin_password.sql` — `site_visits` (dashboard visitor stats) + `admin_passwords` (password-gated maintenance toggle) + their RPCs
7. `sql/07_features.sql` — coupons, product reviews, shipping fee / free-shipping threshold, and the shipping+coupon `create_order` overload
8. `sql/08_bitora_dropshipping.sql` — **required**: `product_sourcing` (admin-only RLS), `order_items` sourcing snapshot columns, general categories, 8-arg `create_order` with `BT-` order numbers + sourcing snapshot, `admin_dashboard_stats` with `total_cost`/`total_profit`, and `track_order` accepting `BT-` and legacy `BS-`
9. `sql/09_product_videos.sql` — `product_videos` table + RLS (public read, admin write)
10. `sql/10_analytics.sql` — **required for analytics/Meta**: `analytics_pageviews` + `analytics_events`, extra attribution/device columns on `site_visits`, and the `track_visit_start` / `track_visit_beat` / `track_pageview` / `track_analytics_event` / `admin_analytics_overview` / `admin_analytics_sessions` RPCs
11. `sql/11_shipping_settings.sql` — **required for configurable shipping**: recreates `create_order` to read admin shipping settings (`shipping_mode`, `shipping_fee`, `free_shipping_threshold`, `governorate_fees`) and drops the legacy 7-arg overload so every order uses the same shipping calculation
12. `sql/12_product_image_color.sql` — **required for color-linked images**: adds `product_images.color` + index so images can be linked to a product color
13. `sql/13_supplier_platforms.sql` — **required for custom supplier platforms**: replaces the hard-coded `platform in ('tajer','safqa')` check on `product_sourcing` with a generic non-empty check so platforms added in `/admin/settings` can be saved
14. `sql/14_safka_integration.sql` — **required for Safka integration**: `safka_integration` (admin-only API key + webhook secret + cached price list), `safka_product_links`, `safka_order_events`, Safka columns on `orders`, webhook RPCs (`safka_upsert_product`, `safka_apply_order_status`, `safka_store_key`) and an updated `track_order` that exposes Safka's detailed status/rejection reason
15. `sql/15_free_shipping_profit_crm.sql` — **required**: `products.free_shipping`, updated `create_order` (free-shipping products waive shipping when the whole order qualifies), updated `admin_dashboard_stats` (paid shipping is pass-through), and the `customers` CRM table + sync trigger/backfill from orders
16. `sql/16_product_offers.sql` — **required for quantity/complementary offers**: `products.quantity_tiers` (`[{ "quantity": 2, "totalPrice": 300 }]`), `products.bundle_product_id` + `bundle_price` (منتج مرافق + سعر الاثنين معًا), `product_offer_price()` helper, and updated `create_order` so checkout/order totals match the offers. Mirrors the client pricing engine in `src/lib/offers.ts`
17. `sql/17_checkout_alternate_phone.sql` — **required for alternate phone**: adds nullable `orders.alternate_phone` (validated Egyptian mobile) and updates `create_order` to accept `p_alternate_phone` (replaces the legacy 8-arg overload). Run after `sql/16`.
18. `sql/18_free_shipping_profit.sql` — adds `orders.shipping_cost` (courier cost snapshot) and makes `create_order` store it even when shipping is waived. Run after `sql/17`.
19. `sql/19_safka_order_registration_lock.sql` — **required for multi-admin Safka order registration**: adds `orders.safka_claim_*` + `safka_registered_by_email`/`safka_registered_at` columns and atomic RPCs (`safka_claim_order_registration`, `safka_heartbeat_order_registration`, `safka_release_order_registration`, `safka_complete_order_registration`, `safka_unlink_order_registration`) so two accounts can never register the same order twice; the Safka serial number is optional when confirming registration. Run after `sql/18`.
20. `sql/20_shipping_not_profit.sql` — updates `admin_dashboard_stats` so collected shipping is not profit. Superseded by `sql/21_free_shipping_cost_profit.sql`.
21. `sql/21_free_shipping_cost_profit.sql` — **required for correct profit**: free/waived shipping cost (`shipping_cost` per governorate) is deducted from product profit, while paid shipping remains a pass-through. Run after `sql/20`.
22. `sql/22_checkout_drafts.sql` — **required for abandoned carts**: `checkout_drafts` table (admin-only RLS) + write-only `save_checkout_draft` / `convert_checkout_draft` RPCs used by the checkout auto-save. Run after `sql/21`.
23. `sql/23_ensure_shipping_cost_snapshot.sql` — **required for free-shipping profit accounting**: re-applies the authoritative 9-arg `create_order()` that snapshots the governorate courier cost in `orders.shipping_cost` even when shipping is waived, and backfills historical orders with `shipping_cost = 0`. Run after `sql/22` (fixes databases where an older `create_order` was applied after `sql/18`, leaving free-shipping orders with a zero cost snapshot).

> **Upgrading an existing database?** All SQL files are idempotent. At minimum re-run `sql/08_bitora_dropshipping.sql`, `sql/11_shipping_settings.sql`, `sql/12_product_image_color.sql`, `sql/13_supplier_platforms.sql`, `sql/15_free_shipping_profit_crm.sql`, `sql/16_product_offers.sql`, `sql/17_checkout_alternate_phone.sql`, `sql/18_free_shipping_profit.sql`, `sql/19_safka_order_registration_lock.sql`, `sql/20_shipping_not_profit.sql`, `sql/21_free_shipping_cost_profit.sql`, `sql/22_checkout_drafts.sql` and `sql/23_ensure_shipping_cost_snapshot.sql` so the sourcing table,` order snapshots, `BT-` numbering, profit stats, admin-controlled shipping RPCs, per-color product images, custom supplier platforms, per-product free shipping, the customers CRM, product offers (quantity tiers + bundle pricing), alternate phone support, the multi-admin Safka registration lock, free-shipping cost profit accounting and abandoned-cart saving are active. Re-run `sql/01_schema.sql` too if you want the full schema updated for fresh installs.

**Maintenance password:** the maintenance switch on `/admin/settings` asks
for a password. You set it yourself in the SQL editor:

```sql
insert into public.admin_passwords (purpose, password)
values ('maintenance', 'YOUR-PASSWORD-HERE')
on conflict (purpose) do update
  set password = excluded.password, updated_at = now();
```

The table has no RLS policies — the app can only verify through the
`verify_admin_password()` RPC (admin session required), never read the
password directly.

**About seed images:** `05_seed_real_images.sql` stores full `https://`
URLs in `product_images.storage_path` — the app detects external URLs and
uses them directly. Images you upload through the admin go to Supabase
Storage as usual.

### 4. Admin authentication (important!)

1. Supabase dashboard → **Authentication → Sign In / Providers** → disable **"Allow new users to sign up"**. This makes the authenticated role admin-only.
2. **Authentication → Users → Add user** → create your admin account (email + password).
3. Use those credentials at `/admin/login`.

### 5. Adding dropshipping products & understanding profit

From `/admin/products/new` or the edit page, every product requires:

- **منصة التوريد** — `تاجر` (`tajer`) or `صفقة` (`safqa`)
- **سعر التكلفة الحقيقي** — what you pay the supplier
- Optional: supplier URL, supplier notes

The form calculates live:

```
الربح = سعر البيع − سعر التكلفة
هامش الربح % = (الربح ÷ سعر البيع) × 100
```

All sourcing/profit data is visible **only** in the admin dashboard. In the
storefront, products without multiple options use a single hidden option
named `قياسي` so adding to cart works with the same stock/cart logic.

### 6. Resend email notifications

1. Create an API key at [resend.com](https://resend.com/api-keys) → `RESEND_API_KEY`.
2. Verify your domain and set `RESEND_FROM_EMAIL`.
   While testing you can use `bitora <onboarding@resend.dev>`.
3. `ADMIN_EMAIL` receives the new-order notifications.

### 7. Telegram notifications

1. In Telegram, open **@BotFather** → `/newbot` → follow prompts → copy the bot token into `TELEGRAM_BOT_TOKEN`.
2. Send any message to your new bot (or add it to an admin group and send a message there).
3. Open `https://api.telegram.org/bot<TOKEN>/getUpdates` in a browser and copy the chat id from `"chat":{"id": ...}` (group ids are negative, e.g. `-1001234567890`) into `TELEGRAM_CHAT_ID`.
4. Restart the dev/production server. New orders will now arrive as formatted Telegram messages in addition to email. If either env var is missing, Telegram is skipped silently.

### 8. Meta Pixel + analytics

1. Run `sql/10_analytics.sql` (or the matching migration) so the tracking tables and RPCs exist.
2. Open `/admin/settings` and paste your **Meta Pixel ID** (digits only). This is stored in the public `settings` table on purpose — a Pixel ID is not a secret.
3. In `.env.local` add the server-only CAPI variables and restart the server:

   ```env
   META_CAPI_ACCESS_TOKEN=EAAG...        # Events Manager → Settings → Conversions API
   META_TEST_EVENT_CODE=TEST12345        # optional — shows events in the Test Events tab
   META_API_VERSION=v23.0                # optional — defaults to v23.0
   ```

   `NEXT_PUBLIC_META_PIXEL_ID` is only a fallback for the Pixel ID when the admin setting is empty.
4. Verify: open the site with `?utm_source=meta&utm_medium=paid_social&utm_campaign=test_launch&fbclid=test123`, browse a product, add to cart and open checkout. `/admin/analytics` should show the session with its source/campaign, page durations, product views and the funnel.
5. `/admin/settings` shows whether the Pixel ID and CAPI token are configured — the token itself is never rendered or stored in the database.

> The CAPI access token is **never** written to `settings` (that table is publicly readable); it lives only in the server environment.

### 9. Safka integration (Public API)

`/admin/safka` integrates with Safka's Public API **without Create Order** — orders are entered manually on Safka's website, then linked to store orders.

1. Run `sql/14_safka_integration.sql` (or `supabase db push` with the matching migration `20261219090000_bitora_safka_integration.sql`).
2. Open `/admin/safka`. Webhook URLs with a per-store secret are generated automatically.
3. Either click **الاتصال بصفقة** → log in to Safka → **Allow** (Safka posts the new API key to `callbackAPI` and redirects back to `/admin/safka?connected=1`), or paste an existing `api-safka-key` manually and click **حفظ المفتاح**.
4. Click **اختبار الاتصال** to verify access (`GET /products`).
5. **Products**: search/browse Safka products and import them using either the suggested selling price (parsed from the Safka product note) or cost + margin %. Imported products are linked in `safka_product_links`, use the `safqa` sourcing platform, copy full-size CDN images, and update automatically when Safka calls `productHook`.
6. **Shipping**: **تحديث قائمة الأسعار** pulls `/price-list`; **تطبيق على أسعار الشحن** writes matching governorate fees to the store shipping settings (`shipping_mode = governorates`).
7. **Orders**: enter the order manually on Safka, then paste its Safka serial number (`sk-...`) on `/admin/orders/[id]` under «ربط صفقة». When Safka calls `orderHook` (`order.status.updated`), the linked order receives its Safka status, mapped store status and cancellation/return reason; the customer also sees the detailed status on the order tracking page.
8. **Endpoints** (public, protected by the per-store webhook secret):
   - `POST /api/safka/product-hook?secret=...`
   - `POST /api/safka/order-hook?secret=...`
   - `POST /api/safka/callback?secret=...`

> Security: the Safka API key is stored in the admin-only `safka_integration` table (RLS authenticated-only), never in the publicly readable `settings` table. Webhook routes validate the secret inside SECURITY DEFINER RPCs (`safka_upsert_product`, `safka_apply_order_status`, `safka_store_key`). The API base URL can be overridden with the server-only `SAFKA_API_BASE_URL` env var. Safka product images are external URLs — `next.config.ts` allows `safka-eg.com` / `safqa` CDN hostnames (extend if Safka changes CDN host).

### 10. Run

```bash
npm run dev        # http://localhost:3000
```

---

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm run start` | Serve the production build |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript strict check |
| `npm run test` | Vitest unit tests |

---

## Production deployment (Vercel)

1. Push the repo to GitHub (`.env.local` is git-ignored).
2. Import the project in Vercel.
3. Set the environment variables from `.env.example` in **Project → Settings → Environment Variables** (Production + Preview). Use the production `NEXT_PUBLIC_SITE_URL`.
4. Deploy. `npm run build` runs automatically.
5. Post-deploy checklist:
   - Run `sql/08_bitora_dropshipping.sql`, `sql/09_product_videos.sql`, `sql/10_analytics.sql`, `sql/11_shipping_settings.sql`, `sql/12_product_image_color.sql`, `sql/13_supplier_platforms.sql`, `sql/14_safka_integration.sql`, `sql/15_free_shipping_profit_crm.sql`, `sql/16_product_offers.sql`, `sql/17_checkout_alternate_phone.sql`, `sql/18_free_shipping_profit.sql`, `sql/19_safka_order_registration_lock.sql`, `sql/20_shipping_not_profit.sql`, `sql/21_free_shipping_cost_profit.sql`, `sql/22_checkout_drafts.sql` and `sql/23_ensure_shipping_cost_snapshot.sql` (and the earlier SQL files for a fresh DB).
   - Place a test order → verify it appears in `/admin/orders`, starts with `BT-`, and both the Resend email and Telegram message arrive.
   - Verify sourcing cost/profit appears in `/admin/products`, `/admin/orders/[id]` and `/admin`.
   - Verify product images load through `/api/image?...` (resized WebP, `Cache-Control: ... s-maxage=31536000`) instead of `/_next/image`. This bypasses Vercel's paid Image Optimization quota; `sharp` must stay in `dependencies`.
   - Verify `https://your-domain/sitemap.xml` and `/robots.txt`.
   - Follow `docs/SEO.md` to verify Google Search Console, submit the sitemap, and enable GA4 (set `NEXT_PUBLIC_SITE_URL` to the live domain first).
   - Visit the site with a `utm_*` / `fbclid` link, browse and add to cart, then check `/admin/analytics` shows the session and funnel; confirm events arrive in Meta Events Manager (Test Events while `META_TEST_EVENT_CODE` is set).
   - Supabase → Authentication → confirm public signup stays disabled.

**Rate limiting note:** the built-in limiter is per-server-instance. For multi-instance deployments, swap `src/lib/rate-limit.ts` for a shared store such as Upstash Redis — the function signature is intentionally tiny.

---

## Known limitations / decisions

- **No online payments** — cash on delivery only; payment integration can be added later.
- **No customer accounts** — order status is communicated by phone/tracking.
- Reviews: honest empty states only — wire a real review system before showing ratings.
- Order-success page shows only the order number (never customer data).
- In-memory rate limiting (see deployment note above).
- Telegram notifications require server env vars; they are never stored in the public `settings` table.

## Testing

- `npm run test` — unit tests (validation, order numbers, profit, Telegram message, email template, checkout/tracking actions, cart logic, rate limiter, analytics/Meta events, tracking endpoint, analytics dashboard)
- `docs/TESTING.md` — the complete manual QA plan
