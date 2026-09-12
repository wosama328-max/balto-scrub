# بالطو واسكراب / BALTO & SCRUB — Testing Plan

Automated checks (run before every release):

```bash
npm run typecheck   # TypeScript strict
npm run lint        # ESLint (next/core-web-vitals + next/typescript)
npm run test        # Vitest unit tests
npm run build       # Production build must succeed
```

The unit tests cover: Egyptian phone validation, order number pattern
(`BS-XXXXXX`), checkout/product Zod schemas (incl. colors), slug generation,
price/number formatting, rate limiter behavior (limits, windows, key
isolation), and cart store logic (merging by product+size+color, caps,
quantity bounds, price refresh).

Everything else is verified manually below. Prerequisites: a configured
Supabase project (README steps 2–4), `npm run dev` running, and an admin
user created.

---

## 1. AUTH (admin)

| # | Scenario | Steps | Expected |
|---|---|---|---|
| A1 | Valid login | `/admin/login` → correct email + password | Redirects to `/admin`; sidebar shows admin email |
| A2 | Wrong password | Valid email + wrong password | Stays on login; shows "بيانات تسجيل الدخول غير صحيحة" |
| A3 | Empty fields | Submit with empty email/password | Inline error, no request sent to Supabase |
| A4 | Unauthorized dashboard access | Logged out → visit `/admin`, `/admin/orders`, `/admin/products` | Redirected to `/admin/login` (middleware + layout guard) |
| A5 | Logout | Click "تسجيل الخروج" | Session cleared; any /admin URL redirects to login |
| A6 | Login rate limit | 11 wrong attempts within 10 min | "عدد محاولات كبير" error |
| A7 | Logged-in user visits login | While authenticated, open `/admin/login` | Redirected to `/admin` |

## 2. PRODUCTS (admin)

| # | Scenario | Steps | Expected |
|---|---|---|---|
| P1 | Create product | `/admin/products/new` → fill name/slug/category/price, sizes M=5 L=3 XL=2, submit | Redirects to edit page with success banner; product appears in `/products` under its category |
| P2 | Validation — missing fields | Submit with empty name/price, no sizes, no category | Field-level Arabic errors; nothing saved |
| P3 | Validation — old price ≤ price | oldPrice 500, price 850 | Error: "السعر القديم يجب أن يكون أكبر من السعر الحالي" |
| P4 | Duplicate slug | Create product with existing slug | Error: "هذا الرابط مستخدم بالفعل" |
| P5 | Attributes | Set خامة/جنس/قصّة/استخدام | Shown in product page "تفاصيل المنتج" table |
| P6 | Colors editor | Add كحلي (#1F3A5F) + أخضر presets, save | Color chips with swatches on product page; card shows color dots |
| P7 | Colors validation | Duplicate color name | Error: "لا يمكن تكرار نفس اللون مرتين" |
| P8 | Image upload | Edit product → add 3 JPGs → save | Images appear, first = primary, gallery works in store |
| P9 | Image reorder/delete | Use arrows / delete in image manager | Order persists; deleted from storage and store |
| P10 | Image validation | >4MB file / .txt file | Clear error; nothing saved |
| P11 | Activate/deactivate | Toggle "إخفاء" on product row | Hidden from `/products` and home; still in admin |
| P12 | Feature toggle | Toggle "تمييز" | Product appears in "الأكثر مبيعًا" on home |
| P13 | Delete product | Delete with confirm | Product + images + sizes + colors removed |

## 3. STORE

| # | Scenario | Steps | Expected |
|---|---|---|---|
| S1 | Product listing | `/products` | Clean grid (2/3/4 cols), image-dominant cards, name, category/material, price, sizes, أضف للسلة |
| S2 | Category filter | Click chips + header links (البالطو/الاسكراب) | Only products of that category; العروض shows discounted only |
| S3 | Empty catalog | (fresh project) | Branded empty state |
| S4 | Error state | Stop Supabase → reload | Error state with retry, no crash |
| S5 | Loading skeletons | Throttle network, navigate | Skeleton grid shows |
| S6 | Product details | Open a product | Gallery, badges, price, description, colors, sizes with per-size stock, attributes table |
| S7 | Size required | Details → "أضف للسلة" without size | Inline + toast error "يرجى اختيار المقاس أولًا" |
| S8 | Color selection | Pick color + size, add | Toast shows color and size; cart line includes color |
| S9 | Out-of-stock size | Pick size with stock 0 | Button disabled/struck-through |
| S10 | Card inline add | On card: select size chip → أضف للسلة | Adds directly with toast; color-option products show "اختر اللون والمقاس" instead |
| S11 | Quantity bounds | Selector on details/cart | Clamped 1..min(stock,10) |
| S12 | Cart persistence | Add items → refresh | Cart intact (localStorage) |
| S13 | Cart cross-tab | Add in tab 1, check tab 2 | Badge syncs via storage event |
| S14 | Cart remove/qty | Update/remove lines (incl. color lines) | Totals recompute live |

## 4. CHECKOUT

| # | Scenario | Steps | Expected |
|---|---|---|---|
| C1 | Valid order | Fill all fields correctly → "تأكيد الطلب" | Redirect to `/order-success?order=BS-XXXXXX`; cart cleared |
| C2 | Missing name | Empty name | Inline error under field |
| C3 | Invalid phone | `0101234` / `01312345678` | "رقم الهاتف غير صحيح" |
| C4 | Missing governorate/city/address | Submit empty | Inline errors; no order created |
| C5 | Empty cart | Visit `/checkout` with empty cart | Empty state with CTA |
| C6 | Stale line (removed size/color) | Craft cart line with removed size/color | Line marked غير متوفر + delete; submit disabled |
| C7 | Duplicate submission | Double-click confirm | Only one order (button disabled + ref guard + server rate limit) |
| C8 | Honeypot | Fill hidden `website` field (devtools) | Generic failure, no order |

## 5. ORDERS (correctness)

Test data: "بالطو طبي كلاسيك", price 850, sizes M=5, L=3, XL=2, colors أبيض.

| # | Scenario | Steps | Expected |
|---|---|---|---|
| O1 | Order math | Order 2 × L | Subtotal = 1,700 ج.م; order row `BS-xxxxxx` total 1,700 |
| O2 | Stock reduction | After O1 | Size L stock = 1 in admin |
| O3 | Oversell rejection | Order 2 × L again | Rejected: "الكمية المطلوبة من «بالطو طبي كلاسيك» بمقاس L غير متوفرة حاليًا" |
| O4 | Order items snapshot | Inspect order details | Name, size, color, qty, unit price, line totals, image |
| O5 | Price tampering | Edit localStorage cart price to 1 → checkout | Summary shows **real** price (server quote); order total from DB |
| O6 | Color tampering | Send invalid color via devtools | Rejected with INVALID_COLOR / line marked غير متوفر |
| O7 | RPC tampering | Call `create_order` with fake prices | Ignored — prices come from `products` table |
| O8 | Inactive product | Deactivate product with item in cart → checkout | Line marked غير متوفر |
| O9 | Concurrency | Two simultaneous orders for last piece | Exactly one succeeds; other gets OUT_OF_STOCK |
| O10 | Admin status flow | pending → confirmed → preparing → shipped → delivered | Badges + filters update; persisted |

## 6. EMAIL (Resend)

| # | Scenario | Steps | Expected |
|---|---|---|---|
| E1 | Success | Place order with valid `RESEND_API_KEY` | White/green branded RTL email to `ADMIN_EMAIL` with order number, customer, phone, address, items with sizes & colors, totals |
| E2 | Missing key | Empty `RESEND_API_KEY`, place order | Order saved; console warning; success page still works |
| E3 | Resend failure | Invalid key | Order saved; error logged; **order is NOT deleted** |
| E4 | Content check | Inspect email | All data present and HTML-escaped |

## 7. SECURITY

| # | Scenario | Steps | Expected |
|---|---|---|---|
| X1 | RLS — orders as anon | Supabase JS anon client: `select` from orders | Empty / permission denied |
| X2 | RLS — insert order as anon | Direct `insert` into orders | Denied (no policy) |
| X3 | RLS — catalog writes as anon | Direct `insert/update/delete` on products/categories/colors | Denied |
| X4 | Storage write as anon | Upload to `product-images` with anon client | Denied |
| X5 | Admin route without session | `curl -I http://localhost:3000/admin` | 307 → `/admin/login` |
| X6 | Secrets in client bundle | Search built `.next/static` for `RESEND_API_KEY` value / `service_role` | Not present |
| X7 | Order rate limit | >5 submissions per IP in 10 min | Blocked with retry message |
| X8 | Unauth action call | Fire `updateOrderStatusAction` / `deleteProductAction` without session | "غير مصرح لك بهذا الإجراء" |
| X9 | Invalid UUIDs | Call actions with garbage ids | Rejected before any query |
| X10 | Security headers | `curl -I` any page | X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy |

## 8. RESPONSIVE

Verify at **320 / 375 / 390 / 414 / 768 / 1024 / 1280 / 1440+ px**:

- [ ] Header: logo right, cart left, hamburger drawer on mobile
- [ ] Hero stacking + category cards column counts
- [ ] Product card image ratio + size chips wrap
- [ ] Product details: gallery + panel stacking at <1024px
- [ ] Cart: item rows wrap, sticky summary
- [ ] Checkout: form/summary stacking, no horizontal scroll
- [ ] Order success card
- [ ] Admin: sidebar → drawer, tables → cards, filters wrap
- [ ] Modals/toasts fit within viewport

## 9. SEO

- [ ] Home/product titles + meta descriptions in Arabic (view source)
- [ ] Canonical URLs point to `NEXT_PUBLIC_SITE_URL`
- [ ] OG tags + image on product pages
- [ ] JSON-LD: Organization (home), Product with offers (details) — validate at validator.schema.org
- [ ] `/sitemap.xml` lists all active products; `/robots.txt` disallows `/admin`, `/cart`, `/checkout`, `/order-success`
- [ ] `dir="rtl" lang="ar"` on `<html>`

## 10. SETTINGS (admin)

| # | Scenario | Steps | Expected |
|---|---|---|---|
| T1 | Maintenance ON | Toggle in `/admin/settings` → save → open `/` in a logged-out browser (or incognito) | Clean maintenance page with the message + contact info |
| T2 | Maintenance custom message | Change the message → save | New message appears on the maintenance page |
| T3 | Admin preview | While maintenance is ON, open the store as admin | Store renders normally + amber banner "وضع الصيانة مفعل" with a link to settings |
| T4 | Orders blocked in maintenance | (as a visitor, with devtools) call the checkout action while maintenance is ON | Rejected: "المتجر تحت الصيانة حاليًا" |
| T5 | Maintenance OFF | Toggle off → save | Store back to normal instantly |
| T6 | Announcement bar | Set text → save | Green bar above the header on all store pages; empty = hidden |
| T7 | Contact info | Set phone/WhatsApp/email/social → save | Footer + maintenance page show them; empty fields hidden |
| T8 | Shipping note | Change text → save | Footer + product page show the new note |
| T9 | Home sections — toggle | Disable "وصل حديثًا" → save | Section disappears from home |
| T10 | Home sections — reorder | Move "التصنيفات" below "الأكثر مبيعًا" → save | Home renders in the new order |
| T11 | Settings validation | Invalid email / URL → save | Field errors; nothing saved |
| T12 | Settings RLS | Anon client: `select * from settings` | Readable (public by design — no secrets); writes denied |

## 11. CATEGORIES (admin)

| # | Scenario | Steps | Expected |
|---|---|---|---|
| G1 | Create | Add "الملابس الطبية" → save | Appears in list + store filter chips + header if linked |
| G2 | Duplicate slug | Create with existing slug | Error: "هذا الرابط مستخدم بالفعل" |
| G3 | Edit | Rename + change description | Updates everywhere |
| G4 | Hide/Show | Toggle eye icon | Hidden category disappears from store chips/home cards |
| G5 | Reorder | Move up/down | Order changes in admin, store chips, and home category cards |
| G6 | Delete | Delete with products assigned | Confirm warns; products survive with "بدون تصنيف" |
| G7 | Product display order | Move product up/down in `/admin/products` | Storefront listing order matches |

## 12. PERFORMANCE & DESIGN

- [ ] `npm run build` — store pages render on the server (RSC), client JS limited to interactive islands
- [ ] Product images served via `next/image` with proper `sizes`
- [ ] Lighthouse (production build, mobile): Performance ≥ 90 target
- [ ] No heavy animation dependencies; only subtle hover/fade transitions
- [ ] White-dominant design: no dark sections, no gradients, no glassmorphism, no decorative blobs
