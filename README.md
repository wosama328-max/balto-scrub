# بالطو واسكراب — BALTO & SCRUB

متجر إلكتروني متكامل متخصص في **الملابس الطبية** — بالطو أطباء، اسكراب، ويونيفورمات طبية. مبني بـ **Next.js 15 + TypeScript + Tailwind CSS v4 + Supabase + Resend**.

A production-ready e-commerce platform for an Egyptian medical-clothing brand: white, clean, professional Arabic RTL storefront, guest checkout with cash-on-delivery, atomic server-side order processing, and a full admin dashboard.

---

## Features

### Storefront (Arabic, RTL, mobile-first, white & clean)
- Medical-clothing focused landing page: hero, categories, best sellers, new arrivals, why-BALTO & SCRUB, CTA
- Category browsing (البالطو الطبي / الاسكراب الطبي / الملابس الطبية / العروض)
- Products listing with category filter chips + product details (gallery, colors, size selector, stock states, attributes: خامة/جنس/قصّة/استخدام)
- Product cards with inline size selection and **أضف للسلة** (color-option products link to the product page)
- Honest reviews section (empty state until real reviews exist — no fabricated content)
- Persistent guest cart with color support (localStorage, cross-tab sync, no account required)
- Checkout with Egyptian phone/governorate validation and a server-quoted order summary
- Order success page with order number `BS-XXXXXX`
- SEO: per-product metadata, canonical URLs, Open Graph, JSON-LD (Product + Organization), `sitemap.xml`, `robots.txt`

### Admin dashboard (`/admin`)
- Supabase Auth login (rate-limited, server-side protected routes: middleware **and** layout guard)
- Stats overview: total/new/preparing/shipped/delivered orders, total sales, 7-day sales chart, recent orders
- Orders management: search / filter by status & date, pagination, order details, status updates
- Products management: create / edit / delete, activate / deactivate, feature toggle, category, sizes + stock, colors (name + hex), material/gender/fit/usage attributes, **manual display order** (move up/down = storefront order)
- Categories management: add / edit / delete / hide / reorder (product counts shown; deleting keeps products, just unassigned)
- **Settings page** (`/admin/settings`):
  - **Maintenance mode** — locks the storefront for visitors (clean branded maintenance page with your contact info) while you can still preview the store as an admin; new orders are rejected while active
  - **Announcement bar** — optional green bar above the header
  - **Contact info** — phone / WhatsApp / email / Facebook / Instagram (shown in the footer and maintenance page)
  - **Shipping note** — configurable delivery text
  - **Home sections manager** — toggle visibility and reorder every home section (hero, categories, best sellers, new arrivals, why-us, CTA)
- Image management: upload (multi), delete, reorder — stored in Supabase Storage

### Security model (see `sql/` for the full picture)
- **Price manipulation impossible** — the client sends only `product_id / size / color / quantity`; prices and totals are computed inside the `create_order` Postgres function.
- **Overselling impossible** — `SELECT ... FOR UPDATE` row locks on `product_sizes` inside a single transaction.
- **RLS everywhere** — anon can only read the catalog; orders/order_items have **no anon policies**; admin (authenticated) manages everything.
- **No service-role key in the app at all** — order creation runs through a validated `SECURITY DEFINER` RPC; admin writes run through the admin's own session.
- Resend API key is server-only; email failure never rolls back a saved order.
- In-memory rate limiting on order submission and admin login; honeypot field on checkout.

---

## Tech stack

| Layer | Choice |
|---|---|
| Framework | Next.js 15 (App Router, Server Actions, Server Components) |
| Language | TypeScript (strict) |
| Styling | Tailwind CSS v4 (brand tokens in `globals.css`: white base + logo green `#C8F000` accent) |
| Database / Auth / Storage | Supabase (Postgres RLS + Auth + Storage) |
| Email | Resend (server-only) |
| Validation | Zod (shared client/server schemas) |
| Tests | Vitest |

## Brand system

The green (`#C8F000`) was extracted programmatically from the official logo
(`public/logo-official.jpg`). White dominates the UI; green is used only for
CTAs, badges, selected states, and accents. Derived shades live in
`src/app/globals.css` (`brand-strong`, `brand-soft`, `brand-ink`, `brand-line`).

---

## Project structure

```
sql/                      # Database: schema, RLS, storage, functions, seed
src/
  actions/                # Server Actions (checkout, admin auth/products/orders)
  app/
    (store)/              # Public storefront (white header/footer layout)
      page.tsx            # Home
      products/           # Listing (+ category/offers filters) + [slug] details
      cart/ checkout/ order-success/
    admin/
      login/              # Admin login
      (dashboard)/        # Protected: dashboard, orders, products
    sitemap.ts robots.ts
  components/
    ui/                   # Design system: Button, Input, Badge, Modal, Toast, ...
    layout/ products/ cart/ checkout/ admin/ orders/
  lib/
    supabase/             # Server client + middleware session handling
    db/                   # Query layer (products, categories, orders) + types
    validation/           # Zod schemas (checkout, product)
    cart/                 # localStorage cart store (product+size+color lines)
    email/                # Resend sender + branded HTML template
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
RESEND_FROM_EMAIL="BALTO & SCRUB <orders@yourdomain.com>"
ADMIN_EMAIL=admin@baltoscrub.com
```

> **Never** add `SUPABASE_SERVICE_ROLE_KEY` — the app is designed to work without it.

### 3. Database

In the Supabase dashboard → **SQL Editor**, run in order:

1. `sql/01_schema.sql` — tables (incl. categories, product_colors, settings), indexes, RLS
2. `sql/02_storage.sql` — `product-images` bucket + storage policies
3. `sql/03_functions.sql` — `create_order` + `admin_dashboard_stats` RPCs
4. `sql/04_seed.sql` — *(optional)* demo categories + medical products
5. `sql/05_seed_real_images.sql` — *(optional)* real product photography (Unsplash URLs) for the demo products so you can see the store with real images
6. `sql/06_visits_and_admin_password.sql` — `site_visits` (dashboard visitor stats) + `admin_passwords` (password-gated maintenance toggle) + their RPCs
7. `sql/07_features.sql` — coupons, product reviews, shipping fee / free-shipping threshold, and the new `create_order` overload (shipping + coupon)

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

> **Already ran an earlier version of the schema?** All SQL files are
> idempotent — simply re-run them in order from the top. Missing columns
> (`products.category_id`, `material`, `gender`, `fit`, `usage_note`,
> `products.sort_order`, `order_items.color`, `categories.image_url`) and
> the `settings` table are added automatically. If old winter-clothing
> demo products exist, delete them from the admin dashboard or use the
> cleanup snippet at the top of `sql/04_seed.sql`.

**About seed images:** `05_seed_real_images.sql` stores full `https://`
URLs in `product_images.storage_path` — the app detects external URLs and
uses them directly. Images you upload through the admin go to Supabase
Storage as usual. Replace the seed images with your own photography when
ready (delete them from the product edit page).

### 4. Admin authentication (important!)

1. Supabase dashboard → **Authentication → Sign In / Providers** → disable **"Allow new users to sign up"**. This makes the authenticated role admin-only.
2. **Authentication → Users → Add user** → create your admin account (email + password).
3. Use those credentials at `/admin/login`.

### 5. Product photography

Upload clean, consistently-lit product photos (white/light backgrounds, 4:5
aspect works best) through `/admin/products/[id]/edit`. Until images exist,
cards show the branded placeholder.

### 6. Resend

1. Create an API key at [resend.com](https://resend.com/api-keys) → `RESEND_API_KEY`.
2. Verify your domain and set `RESEND_FROM_EMAIL`.
   While testing you can use `BALTO & SCRUB <onboarding@resend.dev>`.
3. `ADMIN_EMAIL` receives the new-order notifications.

### 7. Run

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
   - Place a test order → verify it appears in `/admin/orders` and the Resend email arrives.
   - Verify `https://your-domain/sitemap.xml` and `/robots.txt`.
   - Supabase → Authentication → confirm public signup stays disabled.

**Rate limiting note:** the built-in limiter is per-server-instance. For multi-instance deployments, swap `src/lib/rate-limit.ts` for a shared store such as Upstash Redis — the function signature is intentionally tiny.

---

## Known limitations / decisions

- **No online payments** — cash on delivery only; payment integration can be added later.
- **No customer accounts** — order status is communicated by phone.
- Reviews: honest empty states only — wire a real review system before showing ratings.
- Category management (create/edit categories) is done via SQL/seed; the admin form picks from existing categories.
- Order-success page shows only the order number (never customer data).
- In-memory rate limiting (see deployment note above).

## Testing

- `npm run test` — unit tests (validation, order numbers, slug, formatting, rate limiter, cart logic incl. colors)
- `docs/TESTING.md` — the complete manual QA plan
