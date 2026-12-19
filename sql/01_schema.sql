-- ============================================================
-- bitora — 01_schema.sql
-- Tables, indexes, triggers, and Row Level Security.
--
-- FULLY IDEMPOTENT / MIGRATION-SAFE:
-- safe to run on a fresh project AND on a project that ran an
-- earlier version of this schema — missing columns are added
-- automatically, existing objects are left untouched.
--
-- Run this file in the Supabase SQL editor (or via `supabase db push`).
-- Requires: sql/02_storage.sql, sql/03_functions.sql afterwards.
-- ============================================================

create extension if not exists pgcrypto;

-- ------------------------------------------------------------
-- categories (بالطو / اسكراب / ملابس طبية ...)
-- ------------------------------------------------------------
create table if not exists public.categories (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique check (char_length(btrim(name)) between 1 and 60),
  slug        text not null unique check (
                char_length(slug) between 1 and 60
                and slug ~ '^[a-z0-9؀-ۿ-]+$'
              ),
  description text,
  image_url   text,
  sort_order  integer not null default 0,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

-- MIGRATION: projects that ran the earlier schema version have a
-- `categories` table without the card image. Added automatically
-- (no-op when it already exists).
alter table public.categories add column if not exists image_url text;

-- ------------------------------------------------------------
-- products (medical clothing)
-- ------------------------------------------------------------
create table if not exists public.products (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 1 and 120),
  slug        text not null unique check (
                char_length(slug) between 1 and 90
                and slug ~ '^[a-z0-9؀-ۿ-]+$'
              ),
  description text,
  category_id uuid references public.categories(id) on delete set null,
  material    text check (material is null or char_length(material) <= 60),
  gender      text check (gender is null or char_length(gender) <= 20),
  fit         text check (fit is null or char_length(fit) <= 40),
  usage_note  text check (usage_note is null or char_length(usage_note) <= 120),
  price       numeric(10,2) not null check (price >= 0),
  old_price   numeric(10,2) check (old_price is null or old_price > 0),
  sort_order  integer not null default 0,
  is_active     boolean not null default true,
  featured      boolean not null default false,
  free_shipping boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- MIGRATION: projects that ran the earlier schema version have a
-- `products` table without the medical-clothing columns. Add them
-- (no-ops when they already exist). Column-level CHECK constraints
-- only apply to fresh installs; the application validates these
-- soft attribute fields with Zod regardless.
alter table public.products add column if not exists category_id uuid references public.categories(id) on delete set null;
alter table public.products add column if not exists material text;
alter table public.products add column if not exists gender text;
alter table public.products add column if not exists fit text;
alter table public.products add column if not exists usage_note text;
alter table public.products add column if not exists sort_order integer not null default 0;
alter table public.products add column if not exists free_shipping boolean not null default false;

-- ------------------------------------------------------------
-- product_sourcing (dropshipping: Tajer / Safqa platform + real cost)
-- Admin-only via RLS — the storefront/anon can never read cost prices.
-- ------------------------------------------------------------
create table if not exists public.product_sourcing (
  product_id    uuid primary key references public.products(id) on delete cascade,
  platform      text not null check (char_length(btrim(platform)) between 1 and 40),
  cost_price    numeric(10,2) not null default 0 check (cost_price >= 0),
  supplier_url  text check (supplier_url is null or char_length(supplier_url) <= 500),
  supplier_note text check (supplier_note is null or char_length(supplier_note) <= 300),
  updated_at    timestamptz not null default now()
);

-- ------------------------------------------------------------
-- settings (single store-wide configuration, key/value)
-- Managed from /admin/settings. Public read is required so the
-- storefront layout can apply settings for anonymous visitors.
-- ------------------------------------------------------------
create table if not exists public.settings (
  key        text primary key check (char_length(key) between 1 and 60),
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------------------
-- product_sizes (size-based stock)
-- ------------------------------------------------------------
create table if not exists public.product_sizes (
  id         uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  size       text not null check (char_length(btrim(size)) between 1 and 10),
  stock      integer not null default 0 check (stock >= 0),
  created_at timestamptz not null default now(),
  unique (product_id, size)
);

-- ------------------------------------------------------------
-- product_colors (attribute options — stock is tracked per size)
-- ------------------------------------------------------------
create table if not exists public.product_colors (
  id         uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 1 and 40),
  hex        text not null default '#FFFFFF' check (hex ~ '^#[0-9A-Fa-f]{6}$'),
  created_at timestamptz not null default now(),
  unique (product_id, name)
);

-- ------------------------------------------------------------
-- product_images (paths inside the `product-images` bucket)
-- ------------------------------------------------------------
create table if not exists public.product_images (
  id           uuid primary key default gen_random_uuid(),
  product_id   uuid not null references public.products(id) on delete cascade,
  storage_path text not null,
  alt          text,
  color        text, -- optional product_colors.name this image belongs to
  sort_order   integer not null default 0,
  created_at   timestamptz not null default now()
);

-- ------------------------------------------------------------
-- orders
-- Created EXCLUSIVELY by public.create_order() (sql/03_functions.sql).
-- Anon users have NO policies on this table — they cannot read,
-- insert, update or delete orders directly.
-- ------------------------------------------------------------
create table if not exists public.orders (
  id            uuid primary key default gen_random_uuid(),
  order_number  text not null unique,
  customer_name text not null,
  phone         text not null check (phone ~ '^01[0125][0-9]{8}$'),
  governorate   text not null,
  city          text not null,
  address       text not null,
  notes         text,
  subtotal      numeric(12,2) not null check (subtotal >= 0),
  total         numeric(12,2) not null check (total >= 0),
  status        text not null default 'pending' check (
                  status in ('pending','confirmed','preparing','shipped','delivered','cancelled')
                ),
  created_at    timestamptz not null default now()
);

-- ------------------------------------------------------------
-- order_items (immutable snapshot of what was purchased)
-- ------------------------------------------------------------
create table if not exists public.order_items (
  id                 uuid primary key default gen_random_uuid(),
  order_id           uuid not null references public.orders(id) on delete cascade,
  product_id         uuid references public.products(id) on delete set null,
  product_name       text not null,
  product_slug       text,
  image_storage_path text,
  size               text not null,
  color              text,
  quantity           integer not null check (quantity > 0),
  unit_price         numeric(10,2) not null check (unit_price >= 0),
  subtotal           numeric(12,2) not null check (subtotal >= 0),
  created_at         timestamptz not null default now()
);

-- MIGRATION: snapshot columns for pre-existing tables.
alter table public.order_items add column if not exists color text;
alter table public.order_items add column if not exists cost_price numeric(10,2) not null default 0;
alter table public.order_items add column if not exists platform text;
alter table public.order_items add column if not exists supplier_url text;

-- ------------------------------------------------------------
-- Order numbers: BS-100001, BS-100002, ...
-- ------------------------------------------------------------
create sequence if not exists public.order_number_seq start 100001;

-- ------------------------------------------------------------
-- Indexes
-- ------------------------------------------------------------
create index if not exists idx_categories_slug      on public.categories(slug);
create index if not exists idx_products_slug        on public.products(slug);
create index if not exists idx_products_category    on public.products(category_id);
create index if not exists idx_products_is_active   on public.products(is_active);
create index if not exists idx_products_featured    on public.products(featured) where featured;
create index if not exists idx_product_sizes_product on public.product_sizes(product_id);
create index if not exists idx_product_colors_product on public.product_colors(product_id);
create index if not exists idx_product_images_product on public.product_images(product_id, sort_order);
create index if not exists idx_product_images_product_color on public.product_images(product_id, color);
create index if not exists idx_orders_created_at     on public.orders(created_at desc);
create index if not exists idx_orders_status         on public.orders(status);
create index if not exists idx_orders_phone          on public.orders(phone);
create index if not exists idx_order_items_order     on public.order_items(order_id);

-- ------------------------------------------------------------
-- updated_at trigger for products
-- ------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists products_set_updated_at on public.products;
create trigger products_set_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

-- ============================================================
-- ROW LEVEL SECURITY
--
-- Model:
--   anon           -> read-only catalog (categories, products,
--                     sizes, colors, images)
--   authenticated  -> full management (admins only — see README:
--                     disable public signups in Supabase Auth)
--   orders         -> admin-only; creation happens via the
--                     security-definer create_order() RPC
-- ============================================================

alter table public.categories      enable row level security;
alter table public.products        enable row level security;
alter table public.product_sizes   enable row level security;
alter table public.product_colors  enable row level security;
alter table public.product_images  enable row level security;
alter table public.orders          enable row level security;
alter table public.order_items     enable row level security;
alter table public.product_sourcing enable row level security;
alter table public.settings        enable row level security;

-- ---------- public settings read (storefront needs it) ----------
drop policy if exists "public_select_settings" on public.settings;
create policy "public_select_settings"
  on public.settings for select
  using (true);

drop policy if exists "admin_insert_settings" on public.settings;
create policy "admin_insert_settings"
  on public.settings for insert to authenticated
  with check (true);

drop policy if exists "admin_update_settings" on public.settings;
create policy "admin_update_settings"
  on public.settings for update to authenticated
  using (true) with check (true);

drop policy if exists "admin_delete_settings" on public.settings;
create policy "admin_delete_settings"
  on public.settings for delete to authenticated
  using (true);

-- ---------- public catalog reads ----------
drop policy if exists "public_select_categories" on public.categories;
create policy "public_select_categories"
  on public.categories for select
  using (true);

drop policy if exists "public_select_products" on public.products;
create policy "public_select_products"
  on public.products for select
  using (true);

drop policy if exists "public_select_product_sizes" on public.product_sizes;
create policy "public_select_product_sizes"
  on public.product_sizes for select
  using (true);

drop policy if exists "public_select_product_colors" on public.product_colors;
create policy "public_select_product_colors"
  on public.product_colors for select
  using (true);

drop policy if exists "public_select_product_images" on public.product_images;
create policy "public_select_product_images"
  on public.product_images for select
  using (true);

-- ---------- admin writes on catalog ----------
drop policy if exists "admin_insert_categories" on public.categories;
create policy "admin_insert_categories"
  on public.categories for insert to authenticated
  with check (true);

drop policy if exists "admin_update_categories" on public.categories;
create policy "admin_update_categories"
  on public.categories for update to authenticated
  using (true) with check (true);

drop policy if exists "admin_delete_categories" on public.categories;
create policy "admin_delete_categories"
  on public.categories for delete to authenticated
  using (true);

drop policy if exists "admin_insert_products" on public.products;
create policy "admin_insert_products"
  on public.products for insert to authenticated
  with check (true);

drop policy if exists "admin_update_products" on public.products;
create policy "admin_update_products"
  on public.products for update to authenticated
  using (true) with check (true);

drop policy if exists "admin_delete_products" on public.products;
create policy "admin_delete_products"
  on public.products for delete to authenticated
  using (true);

drop policy if exists "admin_insert_product_sizes" on public.product_sizes;
create policy "admin_insert_product_sizes"
  on public.product_sizes for insert to authenticated
  with check (true);

drop policy if exists "admin_update_product_sizes" on public.product_sizes;
create policy "admin_update_product_sizes"
  on public.product_sizes for update to authenticated
  using (true) with check (true);

drop policy if exists "admin_delete_product_sizes" on public.product_sizes;
create policy "admin_delete_product_sizes"
  on public.product_sizes for delete to authenticated
  using (true);

drop policy if exists "admin_insert_product_colors" on public.product_colors;
create policy "admin_insert_product_colors"
  on public.product_colors for insert to authenticated
  with check (true);

drop policy if exists "admin_update_product_colors" on public.product_colors;
create policy "admin_update_product_colors"
  on public.product_colors for update to authenticated
  using (true) with check (true);

drop policy if exists "admin_delete_product_colors" on public.product_colors;
create policy "admin_delete_product_colors"
  on public.product_colors for delete to authenticated
  using (true);

drop policy if exists "admin_insert_product_images" on public.product_images;
create policy "admin_insert_product_images"
  on public.product_images for insert to authenticated
  with check (true);

drop policy if exists "admin_update_product_images" on public.product_images;
create policy "admin_update_product_images"
  on public.product_images for update to authenticated
  using (true) with check (true);

drop policy if exists "admin_delete_product_images" on public.product_images;
create policy "admin_delete_product_images"
  on public.product_images for delete to authenticated
  using (true);

-- ---------- product_sourcing: admin only (no anon policies) ----------
drop policy if exists "admin_select_product_sourcing" on public.product_sourcing;
create policy "admin_select_product_sourcing"
  on public.product_sourcing for select to authenticated
  using (true);

drop policy if exists "admin_insert_product_sourcing" on public.product_sourcing;
create policy "admin_insert_product_sourcing"
  on public.product_sourcing for insert to authenticated
  with check (true);

drop policy if exists "admin_update_product_sourcing" on public.product_sourcing;
create policy "admin_update_product_sourcing"
  on public.product_sourcing for update to authenticated
  using (true) with check (true);

drop policy if exists "admin_delete_product_sourcing" on public.product_sourcing;
create policy "admin_delete_product_sourcing"
  on public.product_sourcing for delete to authenticated
  using (true);

-- ---------- orders: admin only ----------
-- NOTE: there is intentionally NO insert policy for orders.
-- Orders are created solely through public.create_order()
-- (a SECURITY DEFINER function with strict validation), which is the
-- only way anonymous visitors can place orders — with server-side
-- prices, server-side totals and locked stock rows.

drop policy if exists "admin_select_orders" on public.orders;
create policy "admin_select_orders"
  on public.orders for select to authenticated
  using (true);

drop policy if exists "admin_update_orders" on public.orders;
create policy "admin_update_orders"
  on public.orders for update to authenticated
  using (true) with check (true);

drop policy if exists "admin_delete_orders" on public.orders;
create policy "admin_delete_orders"
  on public.orders for delete to authenticated
  using (true);

-- ---------- order_items: admin read/delete only ----------
drop policy if exists "admin_select_order_items" on public.order_items;
create policy "admin_select_order_items"
  on public.order_items for select to authenticated
  using (true);

drop policy if exists "admin_delete_order_items" on public.order_items;
create policy "admin_delete_order_items"
  on public.order_items for delete to authenticated
  using (true);
