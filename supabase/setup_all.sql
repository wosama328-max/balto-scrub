-- ============================================================
-- bitora — one-time full Supabase setup
--
-- Run this ONCE in a fresh Supabase project:
--   Supabase Dashboard -> SQL Editor -> paste this file -> Run
--
-- Includes: tables, indexes, triggers, RLS policies, storage
-- bucket + policies, all SQL functions/RPCs, API grants,
-- analytics, shipping, coupons, Safka integration, CRM,
-- offers, and the latest profit accounting.
--
-- Optional demo seed products are intentionally omitted.
-- This file creates the structure only — restore your data dump
-- separately for existing products/orders/settings.
-- ============================================================

-- ============================================================
-- SOURCE: 20261217154409_bitora_full_schema.sql
-- ============================================================

-- ===== 01_schema.sql =====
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
  is_active   boolean not null default true,
  featured    boolean not null default false,
  created_at  timestamptz not null default now(),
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

-- ------------------------------------------------------------
-- product_sourcing (dropshipping: Tajer / Safqa platform + real cost)
-- Admin-only via RLS — the storefront/anon can never read cost prices.
-- ------------------------------------------------------------
create table if not exists public.product_sourcing (
  product_id    uuid primary key references public.products(id) on delete cascade,
  platform      text not null check (platform in ('tajer', 'safqa')),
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


-- ===== 02_storage.sql =====
-- ============================================================
-- بزوم / Bazzom — 02_storage.sql
-- Product images bucket + storage access policies.
--
-- Bucket: product-images (public read, admin-only write).
-- Object layout: products/{product_id}/{timestamp}-{uuid}.{ext}
-- ============================================================

insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do update
  set public = true;

-- Public read (the bucket is public, but keep the policy explicit).
drop policy if exists "public_read_product_images" on storage.objects;
create policy "public_read_product_images"
  on storage.objects for select
  using (bucket_id = 'product-images');

-- Admin-only writes (the app uploads through server actions that
-- carry the admin's authenticated session).
drop policy if exists "admin_insert_product_images" on storage.objects;
create policy "admin_insert_product_images"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'product-images');

drop policy if exists "admin_update_product_images" on storage.objects;
create policy "admin_update_product_images"
  on storage.objects for update to authenticated
  using (bucket_id = 'product-images');

drop policy if exists "admin_delete_product_images" on storage.objects;
create policy "admin_delete_product_images"
  on storage.objects for delete to authenticated
  using (bucket_id = 'product-images');


-- ===== 03_functions.sql =====
-- ============================================================
-- بالطو واسكراب / BALTO & SCRUB — 03_functions.sql
--
-- create_order(): the ONLY way an order can be created.
--   SECURITY DEFINER + strict validation + row locks.
--   - Prices are fetched from the products table (never trusted
--     from the client) and totals are computed server-side.
--   - product_sizes rows are locked with SELECT ... FOR UPDATE in
--     a deterministic order, which prevents overselling under
--     concurrency (the loser of the race gets OUT_OF_STOCK).
--   - Everything runs in one transaction: any failure rolls back
--     the order, its items and the stock changes.
--
-- admin_dashboard_stats(): aggregated dashboard numbers.
--   SECURITY DEFINER but requires an authenticated (admin) caller.
-- ============================================================

create or replace function public.create_order(
  p_customer_name text,
  p_phone         text,
  p_governorate   text,
  p_city          text,
  p_address       text,
  p_notes         text,
  p_items         jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_order_id     uuid;
  v_order_number text;
  v_subtotal     numeric(12,2) := 0;
  v_line_subtotal numeric(12,2);
  v_item         jsonb;
  v_items        jsonb;
  v_product_id   uuid;
  v_size         text;
  v_color        text;
  v_quantity     integer;
  v_product      public.products%rowtype;
  v_size_row     public.product_sizes%rowtype;
  v_image_path   text;
begin
  -- ---------------- input validation ----------------
  if p_customer_name is null
     or char_length(btrim(p_customer_name)) < 2
     or char_length(p_customer_name) > 80 then
    raise exception 'INVALID_NAME';
  end if;

  if p_phone is null or p_phone !~ '^01[0125][0-9]{8}$' then
    raise exception 'INVALID_PHONE';
  end if;

  if p_governorate is null
     or char_length(btrim(p_governorate)) = 0
     or char_length(p_governorate) > 60 then
    raise exception 'INVALID_GOVERNORATE';
  end if;

  if p_city is null
     or char_length(btrim(p_city)) < 2
     or char_length(p_city) > 60 then
    raise exception 'INVALID_CITY';
  end if;

  if p_address is null
     or char_length(btrim(p_address)) < 5
     or char_length(p_address) > 300 then
    raise exception 'INVALID_ADDRESS';
  end if;

  if p_notes is not null and char_length(p_notes) > 500 then
    raise exception 'INVALID_NOTES';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'INVALID_ITEMS';
  end if;

  if jsonb_array_length(p_items) < 1 then
    raise exception 'EMPTY_CART';
  end if;

  if jsonb_array_length(p_items) > 20 then
    raise exception 'TOO_MANY_ITEMS';
  end if;

  -- Normalize items and sort them (product_id, size, color) so
  -- concurrent transactions always lock size rows in the same
  -- order -> no deadlocks.
  select jsonb_agg(x order by (x->>'product_id'), (x->>'size'), (x->>'color'))
  into v_items
  from jsonb_array_elements(p_items) as x
  where jsonb_typeof(x) = 'object';

  if v_items is null then
    raise exception 'INVALID_ITEMS';
  end if;

  -- ---------------- create the order shell ----------------
  v_order_number := 'BS-' || lpad(nextval('public.order_number_seq')::text, 6, '0');

  insert into public.orders (
    order_number, customer_name, phone, governorate, city, address,
    notes, subtotal, total, status
  ) values (
    v_order_number,
    btrim(p_customer_name),
    btrim(p_phone),
    btrim(p_governorate),
    btrim(p_city),
    btrim(p_address),
    nullif(btrim(coalesce(p_notes, '')), ''),
    0, 0, 'pending'
  )
  returning id into v_order_id;

  -- ---------------- process items ----------------
  for v_item in select value from jsonb_array_elements(v_items) loop
    -- parse & validate the line
    v_product_id := null;
    v_size := null;
    v_color := null;
    v_quantity := null;
    begin
      v_product_id := (v_item->>'product_id')::uuid;
      v_size := btrim(coalesce(v_item->>'size', ''));
      v_color := nullif(btrim(coalesce(v_item->>'color', '')), '');
      v_quantity := (v_item->>'quantity')::int;
    exception when others then
      raise exception 'INVALID_ITEM';
    end;

    if v_size is null or char_length(v_size) < 1 or char_length(v_size) > 10 then
      raise exception 'INVALID_ITEM';
    end if;

    if v_color is not null and char_length(v_color) > 40 then
      raise exception 'INVALID_COLOR';
    end if;

    if v_quantity is null or v_quantity < 1 or v_quantity > 10 then
      raise exception 'INVALID_QUANTITY';
    end if;

    -- product must exist and be active
    select p.* into v_product
    from public.products p
    where p.id = v_product_id and p.is_active = true;

    if not found then
      raise exception 'PRODUCT_NOT_AVAILABLE';
    end if;

    -- validate the color (when provided) against product_colors
    if v_color is not null then
      if not exists (
        select 1 from public.product_colors pc
        where pc.product_id = v_product_id
          and lower(btrim(pc.name)) = lower(v_color)
      ) then
        raise exception 'INVALID_COLOR';
      end if;
    end if;

    -- lock the size row: concurrent orders for the last pieces block
    -- here, then see the decremented stock and fail cleanly.
    select s.* into v_size_row
    from public.product_sizes s
    where s.product_id = v_product_id and s.size = v_size
    for update;

    if not found then
      raise exception 'INVALID_SIZE';
    end if;

    if v_size_row.stock < v_quantity then
      raise exception 'OUT_OF_STOCK:%s|%s', v_product.name, v_size;
    end if;

    -- SERVER-SIDE pricing — the client never sends prices.
    v_line_subtotal := round(v_product.price * v_quantity, 2);
    v_subtotal := v_subtotal + v_line_subtotal;

    -- snapshot the primary image path for admin order views
    select pi.storage_path into v_image_path
    from public.product_images pi
    where pi.product_id = v_product_id
    order by pi.sort_order asc, pi.created_at asc
    limit 1;

    insert into public.order_items (
      order_id, product_id, product_name, product_slug,
      image_storage_path, size, color, quantity, unit_price, subtotal
    ) values (
      v_order_id, v_product_id, v_product.name, v_product.slug,
      v_image_path, v_size, v_color, v_quantity, v_product.price, v_line_subtotal
    );

    update public.product_sizes
    set stock = stock - v_quantity
    where id = v_size_row.id;
  end loop;

  -- ---------------- finalize totals ----------------
  update public.orders
  set subtotal = v_subtotal, total = v_subtotal
  where id = v_order_id;

  -- ---------------- response (used for the confirmation email) ----------------
  return jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_order_number,
    'subtotal', v_subtotal,
    'total', v_subtotal,
    'items', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'name', i.product_name,
            'size', i.size,
            'color', i.color,
            'quantity', i.quantity,
            'unit_price', i.unit_price,
            'subtotal', i.subtotal
          ) order by i.created_at
        ),
        '[]'::jsonb
      )
      from public.order_items i
      where i.order_id = v_order_id
    )
  );
end;
$$;

revoke all on function public.create_order(text, text, text, text, text, text, jsonb) from public;
grant execute on function public.create_order(text, text, text, text, text, text, jsonb) to anon, authenticated;

-- ============================================================

create or replace function public.admin_dashboard_stats()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  -- Only authenticated admin users may call this.
  if coalesce(auth.role(), '') <> 'authenticated' then
    raise exception 'UNAUTHORIZED';
  end if;

  return jsonb_build_object(
    'total_orders',     (select count(*) from public.orders),
    'pending_orders',   (select count(*) from public.orders where status = 'pending'),
    'confirmed_orders', (select count(*) from public.orders where status = 'confirmed'),
    'preparing_orders', (select count(*) from public.orders where status = 'preparing'),
    'shipped_orders',   (select count(*) from public.orders where status = 'shipped'),
    'delivered_orders', (select count(*) from public.orders where status = 'delivered'),
    'cancelled_orders', (select count(*) from public.orders where status = 'cancelled'),
    'total_sales',      (select coalesce(sum(total), 0) from public.orders where status <> 'cancelled'),
    'recent_orders', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', r.id,
            'order_number', r.order_number,
            'customer_name', r.customer_name,
            'total', r.total,
            'status', r.status,
            'created_at', r.created_at
          ) order by r.created_at desc
        ),
        '[]'::jsonb
      )
      from (
        select id, order_number, customer_name, total, status, created_at
        from public.orders
        order by created_at desc
        limit 8
      ) r
    ),
    'sales_last_7_days', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object('day', s.day, 'total', s.total)
          order by s.day
        ),
        '[]'::jsonb
      )
      from (
        select gs::date as day,
               coalesce((
                 select sum(o.total)
                 from public.orders o
                 where o.created_at >= gs::date
                   and o.created_at < gs::date + interval '1 day'
                   and o.status <> 'cancelled'
               ), 0) as total
        from generate_series(
          current_date - 6,
          current_date,
          interval '1 day'
        ) gs
      ) s
    )
  );
end;
$$;

revoke all on function public.admin_dashboard_stats() from public;
grant execute on function public.admin_dashboard_stats() to authenticated;

-- ============================================================
-- track_order(): public order tracking page (/track).
--
-- SECURITY DEFINER so anonymous visitors can look up their order
-- WITHOUT any direct RLS access to public.orders.
--
-- Safety notes:
--   * Requires BOTH the order number and the phone used in the
--     order — order numbers are sequential (BS-100001, ...), so a
--     number-only lookup would let anyone enumerate all orders.
--   * Returns ONLY non-personal fields: status, dates, items and
--     totals. Never the name, address, governorate or phone.
--   * Wrong number and wrong phone return the same null answer
--     (no oracle to distinguish them).
-- ============================================================

create or replace function public.track_order(
  p_order_number text,
  p_phone        text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_order public.orders%rowtype;
begin
  -- Strict format validation first (bad input never reaches a query).
  if p_order_number is null
     or p_order_number !~ '^BS-[0-9]{6}$' then
    raise exception 'INVALID_ORDER_NUMBER';
  end if;

  if p_phone is null or p_phone !~ '^01[0125][0-9]{8}$' then
    raise exception 'INVALID_PHONE';
  end if;

  select o.* into v_order
  from public.orders o
  where o.order_number = upper(btrim(p_order_number))
    and o.phone = btrim(p_phone);

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'order_number', v_order.order_number,
    'status', v_order.status,
    'created_at', v_order.created_at,
    'subtotal', v_order.subtotal,
    'total', v_order.total,
    'items', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'name', i.product_name,
            'size', i.size,
            'color', i.color,
            'quantity', i.quantity,
            'unit_price', i.unit_price,
            'subtotal', i.subtotal
          ) order by i.created_at
        ),
        '[]'::jsonb
      )
      from public.order_items i
      where i.order_id = v_order.id
    )
  );
end;
$$;

revoke all on function public.track_order(text, text) from public;
grant execute on function public.track_order(text, text) to anon, authenticated;


-- optional demo seed sections omitted for a clean setup

-- ===== 06_visits_and_admin_password.sql =====
-- ============================================================
-- بالطو واسكراب / BALTO & SCRUB — 06_visits_and_admin_password.sql
--
-- 1) site_visits      : تتبع زوار الموقع (عدد الزوار + متوسط مدة الزيارة)
-- 2) admin_passwords  : كلمات سر العمليات الحساسة (وضع الصيانة)
-- 3) RPCs             : admin_visit_stats() + verify_admin_password()
--
-- FULLY IDEMPOTENT: safe to run repeatedly in the Supabase SQL editor.
-- ============================================================

create extension if not exists pgcrypto;

-- ------------------------------------------------------------
-- 1) site_visits — one row per browsing session (visit)
--
-- Written ONLY by the app's /api/visits endpoint:
--   * "start"  -> insert (first page of the session)
--   * "beat"   -> update duration_seconds / last_seen_at
-- Anon insert/update is intentional (visitors are anonymous);
-- anon has NO delete/select-over-others exposure beyond these.
-- ------------------------------------------------------------
create table if not exists public.site_visits (
  id               uuid primary key default gen_random_uuid(),
  visit_id         text not null unique check (char_length(visit_id) between 8 and 64),
  visitor_id       text not null check (char_length(visitor_id) between 8 and 64),
  landing_path     text check (landing_path is null or char_length(landing_path) <= 200),
  referrer         text check (referrer is null or char_length(referrer) <= 500),
  duration_seconds integer not null default 0 check (duration_seconds >= 0 and duration_seconds <= 86400),
  entered_at       timestamptz not null default now(),
  last_seen_at     timestamptz not null default now()
);

create index if not exists site_visits_entered_at_idx
  on public.site_visits (entered_at desc);
create index if not exists site_visits_visitor_id_idx
  on public.site_visits (visitor_id);

alter table public.site_visits enable row level security;

drop policy if exists "public_insert_site_visits" on public.site_visits;
create policy "public_insert_site_visits"
  on public.site_visits for insert
  to anon, authenticated
  with check (true);

drop policy if exists "public_update_site_visits" on public.site_visits;
create policy "public_update_site_visits"
  on public.site_visits for update
  to anon, authenticated
  using (true) with check (true);

-- ------------------------------------------------------------
-- 2) admin_passwords — secrets for sensitive admin operations
--
-- Currently used purposes:
--   'maintenance' -> password required to toggle maintenance mode
--
-- NO RLS policies on purpose: anon/authenticated can NEVER read or
-- write this table through PostgREST. You manage it yourself in the
-- Supabase SQL editor (or dashboard), and the app verifies passwords
-- only through verify_admin_password() below.
--
-- أضف / غيّر كلمة سر الصيانة من الـ SQL editor:
--   insert into public.admin_passwords (purpose, password)
--   values ('maintenance', 'كلمة-السر-هنا')
--   on conflict (purpose) do update
--     set password = excluded.password, updated_at = now();
-- ------------------------------------------------------------
create table if not exists public.admin_passwords (
  purpose    text primary key check (char_length(btrim(purpose)) between 1 and 40),
  password   text not null check (char_length(btrim(password)) between 4 and 100),
  updated_at timestamptz not null default now()
);

alter table public.admin_passwords enable row level security;
-- (deliberately no policies)

-- ------------------------------------------------------------
-- 3) RPCs
-- ------------------------------------------------------------

-- admin_visit_stats(): dashboard visitor numbers. SECURITY DEFINER
-- but requires an authenticated (admin) caller.
create or replace function public.admin_visit_stats()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if coalesce(auth.role(), '') <> 'authenticated' then
    raise exception 'UNAUTHORIZED';
  end if;

  return jsonb_build_object(
    'unique_visitors',
      (select count(distinct visitor_id) from public.site_visits),
    'total_visits',
      (select count(*) from public.site_visits),
    'visits_today',
      (select count(*) from public.site_visits
        where entered_at >= date_trunc('day', now())),
    -- متوسط مدة الزيارة خلال آخر 30 يوم (زيارة بدون نبضات = 0 ثانية)
    'avg_duration_seconds',
      (select coalesce(round(avg(duration_seconds)), 0) from public.site_visits
        where entered_at > now() - interval '30 days')
  );
end;
$$;

revoke execute on function public.admin_visit_stats() from anon;
grant execute on function public.admin_visit_stats() to authenticated;

-- verify_admin_password(p_purpose, p_password): returns
--   'ok'      -> matches
--   'wrong'   -> wrong password / bad input
--   'not_set' -> no password row inserted yet for this purpose
create or replace function public.verify_admin_password(
  p_purpose  text,
  p_password text
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_stored text;
begin
  if coalesce(auth.role(), '') <> 'authenticated' then
    raise exception 'UNAUTHORIZED';
  end if;

  if p_purpose is null or p_password is null
     or length(btrim(p_purpose)) = 0 or length(btrim(p_password)) = 0 then
    return 'wrong';
  end if;

  select btrim(password) into v_stored
  from public.admin_passwords
  where purpose = btrim(p_purpose);

  if v_stored is null then
    return 'not_set';
  end if;

  if v_stored = btrim(p_password) then
    return 'ok';
  end if;

  return 'wrong';
end;
$$;

revoke execute on function public.verify_admin_password(text, text) from anon;
grant execute on function public.verify_admin_password(text, text) to authenticated;


-- ===== 07_features.sql =====
-- ============================================================
-- بالطو واسكراب / BALTO & SCRUB — 07_features.sql
--
-- 1) orders        : أعمدة الشحن + الخصم (كوبونات)
-- 2) coupons       : أكواد الخصم (إدارة من /admin/coupons)
-- 3) product_reviews: تقييمات المنتجات (إشراف أدمن)
-- 4) RPCs          : apply_coupon + create_order (شحن + كوبون)
--
-- FULLY IDEMPOTENT: safe to run repeatedly in the Supabase SQL editor.
-- Run AFTER sql/01..03 (replaces the create_order behaviour by adding
-- an 8-arg overload).
--
-- KEEP IN SYNC with src/lib/constants.ts:
--   FREE_SHIPPING_THRESHOLD = 1000 (ج.م) — الشحن مجاني فوقه
--   SHIPPING_FEE            = 50   (ج.م) — لغيره
-- ============================================================

create extension if not exists pgcrypto;

-- ------------------------------------------------------------
-- 1) orders — shipping fee + coupon discount columns
-- ------------------------------------------------------------
alter table public.orders add column if not exists shipping_fee numeric(10,2) not null default 0;
alter table public.orders add column if not exists discount      numeric(10,2) not null default 0;
alter table public.orders add column if not exists coupon_code   text;

-- ------------------------------------------------------------
-- 2) coupons
--    The `code` is stored uppercase; lookups normalize with upper().
--    anon has NO direct policies — coupons are only read/incremented
--    inside the SECURITY DEFINER RPCs, managed by admins.
-- ------------------------------------------------------------
create table if not exists public.coupons (
  id           uuid primary key default gen_random_uuid(),
  code         text not null check (char_length(btrim(code)) between 3 and 40 and btrim(code) = upper(btrim(code))),
  type         text not null check (type in ('fixed', 'percent')),
  value        numeric(10,2) not null check (value > 0 and (type <> 'percent' or value <= 100)),
  min_subtotal numeric(10,2) not null default 0 check (min_subtotal >= 0),
  max_uses     integer check (max_uses is null or max_uses >= 1),
  used_count   integer not null default 0 check (used_count >= 0),
  is_active    boolean not null default true,
  expires_at   timestamptz,
  created_at   timestamptz not null default now(),
  check (type <> 'fixed' or value <= 100000)
);

create unique index if not exists coupons_code_upper_idx
  on public.coupons (upper(code));

alter table public.coupons enable row level security;

drop policy if exists "admin_select_coupons" on public.coupons;
create policy "admin_select_coupons"
  on public.coupons for select to authenticated
  using (true);

drop policy if exists "admin_insert_coupons" on public.coupons;
create policy "admin_insert_coupons"
  on public.coupons for insert to authenticated
  with check (true);

drop policy if exists "admin_update_coupons" on public.coupons;
create policy "admin_update_coupons"
  on public.coupons for update to authenticated
  using (true) with check (true);

drop policy if exists "admin_delete_coupons" on public.coupons;
create policy "admin_delete_coupons"
  on public.coupons for delete to authenticated
  using (true);

-- apply_coupon(p_code, p_subtotal): validates a coupon for a given
-- cart subtotal and returns the discount. Raises:
--   COUPON_INVALID / COUPON_EXPIRED / COUPON_EXHAUSTED / COUPON_MIN_SUBTOTAL:<min>
create or replace function public.apply_coupon(
  p_code     text,
  p_subtotal numeric
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_coupon  public.coupons%rowtype;
  v_discount numeric(10,2);
begin
  if p_code is null or char_length(btrim(p_code)) = 0 then
    raise exception 'COUPON_INVALID';
  end if;

  if p_subtotal is null or p_subtotal <= 0 then
    raise exception 'COUPON_INVALID';
  end if;

  select c.* into v_coupon
  from public.coupons c
  where upper(btrim(c.code)) = upper(btrim(p_code))
    and c.is_active = true
  for update;

  if not found then
    raise exception 'COUPON_INVALID';
  end if;

  if v_coupon.expires_at is not null and v_coupon.expires_at < now() then
    raise exception 'COUPON_EXPIRED';
  end if;

  if v_coupon.max_uses is not null and v_coupon.used_count >= v_coupon.max_uses then
    raise exception 'COUPON_EXHAUSTED';
  end if;

  if p_subtotal < v_coupon.min_subtotal then
    raise exception 'COUPON_MIN_SUBTOTAL:%s', v_coupon.min_subtotal;
  end if;

  if v_coupon.type = 'fixed' then
    v_discount := least(v_coupon.value, p_subtotal);
  else
    v_discount := round(p_subtotal * v_coupon.value / 100.0, 2);
  end if;

  return jsonb_build_object(
    'code', v_coupon.code,
    'type', v_coupon.type,
    'value', v_coupon.value,
    'discount', v_discount
  );
end;
$$;

revoke all on function public.apply_coupon(text, numeric) from public;
grant execute on function public.apply_coupon(text, numeric) to anon, authenticated;

-- ------------------------------------------------------------
-- 3) product_reviews — visitor reviews, moderated by the admin
-- ------------------------------------------------------------
create table if not exists public.product_reviews (
  id          uuid primary key default gen_random_uuid(),
  product_id  uuid not null references public.products(id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 2 and 40),
  rating      integer not null check (rating between 1 and 5),
  comment     text not null check (char_length(btrim(comment)) between 5 and 500),
  is_approved boolean not null default false,
  created_at  timestamptz not null default now()
);

create index if not exists product_reviews_product_idx
  on public.product_reviews (product_id, created_at desc);

alter table public.product_reviews enable row level security;

-- Visitors read approved reviews only...
drop policy if exists "public_select_approved_reviews" on public.product_reviews;
create policy "public_select_approved_reviews"
  on public.product_reviews for select
  using (is_approved = true);

-- ...and can submit new ones, but can NEVER self-approve.
drop policy if exists "public_insert_pending_reviews" on public.product_reviews;
create policy "public_insert_pending_reviews"
  on public.product_reviews for insert
  to anon, authenticated
  with check (is_approved = false);

drop policy if exists "admin_select_reviews" on public.product_reviews;
create policy "admin_select_reviews"
  on public.product_reviews for select to authenticated
  using (true);

drop policy if exists "admin_update_reviews" on public.product_reviews;
create policy "admin_update_reviews"
  on public.product_reviews for update to authenticated
  using (true) with check (true);

drop policy if exists "admin_delete_reviews" on public.product_reviews;
create policy "admin_delete_reviews"
  on public.product_reviews for delete to authenticated
  using (true);

-- ------------------------------------------------------------
-- 4) create_order — 8-arg overload: shipping fee + coupon discount
--
-- totals: total = subtotal + shipping_fee - discount (>= 0)
-- The coupon row is locked FOR UPDATE inside the transaction and
-- its used_count incremented atomically, so concurrent orders can
-- never exceed max_uses.
-- ------------------------------------------------------------
create or replace function public.create_order(
  p_customer_name text,
  p_phone         text,
  p_governorate   text,
  p_city          text,
  p_address       text,
  p_notes         text,
  p_items         jsonb,
  p_coupon_code   text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_order_id      uuid;
  v_order_number  text;
  v_subtotal      numeric(12,2) := 0;
  v_line_subtotal numeric(12,2);
  v_item          jsonb;
  v_items         jsonb;
  v_product_id    uuid;
  v_size          text;
  v_color         text;
  v_quantity      integer;
  v_product       public.products%rowtype;
  v_size_row      public.product_sizes%rowtype;
  v_image_path    text;
  v_shipping      numeric(10,2) := 0;
  v_discount      numeric(10,2) := 0;
  v_coupon        public.coupons%rowtype;
  v_coupon_code   text := nullif(btrim(coalesce(p_coupon_code, '')), '');
  v_total         numeric(12,2);
begin
  -- ---------------- input validation ----------------
  if p_customer_name is null
     or char_length(btrim(p_customer_name)) < 2
     or char_length(p_customer_name) > 80 then
    raise exception 'INVALID_NAME';
  end if;

  if p_phone is null or p_phone !~ '^01[0125][0-9]{8}$' then
    raise exception 'INVALID_PHONE';
  end if;

  if p_governorate is null
     or char_length(btrim(p_governorate)) = 0
     or char_length(p_governorate) > 60 then
    raise exception 'INVALID_GOVERNORATE';
  end if;

  if p_city is null
     or char_length(btrim(p_city)) < 2
     or char_length(p_city) > 60 then
    raise exception 'INVALID_CITY';
  end if;

  if p_address is null
     or char_length(btrim(p_address)) < 5
     or char_length(p_address) > 300 then
    raise exception 'INVALID_ADDRESS';
  end if;

  if p_notes is not null and char_length(p_notes) > 500 then
    raise exception 'INVALID_NOTES';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'INVALID_ITEMS';
  end if;

  if jsonb_array_length(p_items) < 1 then
    raise exception 'EMPTY_CART';
  end if;

  if jsonb_array_length(p_items) > 20 then
    raise exception 'TOO_MANY_ITEMS';
  end if;

  select jsonb_agg(x order by (x->>'product_id'), (x->>'size'), (x->>'color'))
  into v_items
  from jsonb_array_elements(p_items) as x
  where jsonb_typeof(x) = 'object';

  if v_items is null then
    raise exception 'INVALID_ITEMS';
  end if;

  -- ---------------- create the order shell ----------------
  v_order_number := 'BS-' || lpad(nextval('public.order_number_seq')::text, 6, '0');

  insert into public.orders (
    order_number, customer_name, phone, governorate, city, address,
    notes, subtotal, total, status
  ) values (
    v_order_number,
    btrim(p_customer_name),
    btrim(p_phone),
    btrim(p_governorate),
    btrim(p_city),
    btrim(p_address),
    nullif(btrim(coalesce(p_notes, '')), ''),
    0, 0, 'pending'
  )
  returning id into v_order_id;

  -- ---------------- process items ----------------
  for v_item in select value from jsonb_array_elements(v_items) loop
    v_product_id := null;
    v_size := null;
    v_color := null;
    v_quantity := null;
    begin
      v_product_id := (v_item->>'product_id')::uuid;
      v_size := btrim(coalesce(v_item->>'size', ''));
      v_color := nullif(btrim(coalesce(v_item->>'color', '')), '');
      v_quantity := (v_item->>'quantity')::int;
    exception when others then
      raise exception 'INVALID_ITEM';
    end;

    if v_size is null or char_length(v_size) < 1 or char_length(v_size) > 10 then
      raise exception 'INVALID_ITEM';
    end if;

    if v_color is not null and char_length(v_color) > 40 then
      raise exception 'INVALID_COLOR';
    end if;

    if v_quantity is null or v_quantity < 1 or v_quantity > 10 then
      raise exception 'INVALID_QUANTITY';
    end if;

    select p.* into v_product
    from public.products p
    where p.id = v_product_id and p.is_active = true;

    if not found then
      raise exception 'PRODUCT_NOT_AVAILABLE';
    end if;

    if v_color is not null then
      if not exists (
        select 1 from public.product_colors pc
        where pc.product_id = v_product_id
          and lower(btrim(pc.name)) = lower(v_color)
      ) then
        raise exception 'INVALID_COLOR';
      end if;
    end if;

    select s.* into v_size_row
    from public.product_sizes s
    where s.product_id = v_product_id and s.size = v_size
    for update;

    if not found then
      raise exception 'INVALID_SIZE';
    end if;

    if v_size_row.stock < v_quantity then
      raise exception 'OUT_OF_STOCK:%s|%s', v_product.name, v_size;
    end if;

    v_line_subtotal := round(v_product.price * v_quantity, 2);
    v_subtotal := v_subtotal + v_line_subtotal;

    select pi.storage_path into v_image_path
    from public.product_images pi
    where pi.product_id = v_product_id
    order by pi.sort_order asc, pi.created_at asc
    limit 1;

    insert into public.order_items (
      order_id, product_id, product_name, product_slug,
      image_storage_path, size, color, quantity, unit_price, subtotal
    ) values (
      v_order_id, v_product_id, v_product.name, v_product.slug,
      v_image_path, v_size, v_color, v_quantity, v_product.price, v_line_subtotal
    );

    update public.product_sizes
    set stock = stock - v_quantity
    where id = v_size_row.id;
  end loop;

  -- ---------------- shipping fee (sync with src/lib/constants.ts) ----------------
  v_shipping := case when v_subtotal >= 1000 then 0 else 50 end;

  -- ---------------- coupon (locked + counted atomically) ----------------
  if v_coupon_code is not null then
    select c.* into v_coupon
    from public.coupons c
    where upper(btrim(c.code)) = upper(v_coupon_code)
      and c.is_active = true
    for update;

    if not found then
      raise exception 'COUPON_INVALID';
    end if;

    if v_coupon.expires_at is not null and v_coupon.expires_at < now() then
      raise exception 'COUPON_EXPIRED';
    end if;

    if v_coupon.max_uses is not null and v_coupon.used_count >= v_coupon.max_uses then
      raise exception 'COUPON_EXHAUSTED';
    end if;

    if v_subtotal < v_coupon.min_subtotal then
      raise exception 'COUPON_MIN_SUBTOTAL:%s', v_coupon.min_subtotal;
    end if;

    if v_coupon.type = 'fixed' then
      v_discount := least(v_coupon.value, v_subtotal);
    else
      v_discount := round(v_subtotal * v_coupon.value / 100.0, 2);
    end if;

    v_coupon_code := v_coupon.code;

    update public.coupons
    set used_count = used_count + 1
    where id = v_coupon.id;
  end if;

  -- ---------------- finalize totals ----------------
  v_total := greatest(v_subtotal + v_shipping - v_discount, 0);

  update public.orders
  set subtotal = v_subtotal,
      shipping_fee = v_shipping,
      discount = v_discount,
      coupon_code = v_coupon_code,
      total = v_total
  where id = v_order_id;

  -- ---------------- response ----------------
  return jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_order_number,
    'subtotal', v_subtotal,
    'shipping_fee', v_shipping,
    'discount', v_discount,
    'total', v_total,
    'items', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'name', i.product_name,
            'size', i.size,
            'color', i.color,
            'quantity', i.quantity,
            'unit_price', i.unit_price,
            'subtotal', i.subtotal
          ) order by i.created_at
        ),
        '[]'::jsonb
      )
      from public.order_items i
      where i.order_id = v_order_id
    )
  );
end;
$$;

revoke all on function public.create_order(text, text, text, text, text, text, jsonb, text) from public;
grant execute on function public.create_order(text, text, text, text, text, text, jsonb, text) to anon, authenticated;


-- ===== 08_bitora_dropshipping.sql =====
-- ============================================================
-- bitora — 08_bitora_dropshipping.sql
--
-- Dropshipping upgrade (Tajer / Safqa):
--   1) product_sourcing : platform + real cost price + supplier URL
--      (ADMIN-ONLY via RLS — never exposed to the storefront)
--   2) order_items      : snapshots cost/platform/supplier at order time
--   3) create_order()   : BT- order numbers + sourcing snapshot
--   4) admin_dashboard_stats(): adds total_cost + total_profit
--   5) track_order()    : accepts both new BT- and legacy BS- numbers
--   6) General store categories (idempotent)
--
-- FULLY IDEMPOTENT: safe to run repeatedly in the Supabase SQL editor.
-- Run AFTER sql/01..07.
-- ============================================================

create extension if not exists pgcrypto;

-- ------------------------------------------------------------
-- 1) product_sourcing — admin-only sourcing & profit data
--    Kept in a separate table so anon (storefront) can never read
--    the supplier cost price or supplier link.
-- ------------------------------------------------------------
create table if not exists public.product_sourcing (
  product_id    uuid primary key references public.products(id) on delete cascade,
  platform      text not null check (platform in ('tajer', 'safqa')),
  cost_price    numeric(10,2) not null default 0 check (cost_price >= 0),
  supplier_url  text check (supplier_url is null or char_length(supplier_url) <= 500),
  supplier_note text check (supplier_note is null or char_length(supplier_note) <= 300),
  updated_at    timestamptz not null default now()
);

alter table public.product_sourcing enable row level security;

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

-- ------------------------------------------------------------
-- 2) order_items — immutable sourcing snapshot for profit reports
-- ------------------------------------------------------------
alter table public.order_items add column if not exists cost_price numeric(10,2) not null default 0;
alter table public.order_items add column if not exists platform text;
alter table public.order_items add column if not exists supplier_url text;

-- ------------------------------------------------------------
-- 3) General dropshipping categories (no-op if slug exists)
--    Old demo categories can be edited/removed from /admin/categories.
-- ------------------------------------------------------------
insert into public.categories (name, slug, description, sort_order)
values
  ('الإلكترونيات',      'electronics',   'سماعات، ساعات ذكية، إكسسوارات موبايل وأجهزة مميزة', 1),
  ('المنزل والمطبخ',    'home-kitchen',  'أدوات منزلية ومطبخ عملية بتصميمات عصرية', 2),
  ('الموضة',            'fashion',       'ملابس، أحذية، شنط وإكسسوارات لكل الأذواق', 3),
  ('الجمال والعناية',   'beauty',        'منتجات عناية بالبشرة والشعر ومستحضرات تجميل', 4),
  ('الرياضة',           'sports',        'مستلزمات رياضية ولياقة بدنية', 5),
  ('مستلزمات الأطفال',  'kids',          'ألعاب ومستلزمات الأطفال والعناية بهم', 6),
  ('أدوات ومتفرقات',    'misc',          'منتجات عملية متنوعة للسيارة والعمل والاستخدام اليومي', 7)
on conflict (slug) do nothing;

-- ------------------------------------------------------------
-- 4) create_order — 8-arg overload with sourcing snapshot + BT- prefix
-- ------------------------------------------------------------
create or replace function public.create_order(
  p_customer_name text,
  p_phone         text,
  p_governorate   text,
  p_city          text,
  p_address       text,
  p_notes         text,
  p_items         jsonb,
  p_coupon_code   text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_order_id      uuid;
  v_order_number  text;
  v_subtotal      numeric(12,2) := 0;
  v_line_subtotal numeric(12,2);
  v_item          jsonb;
  v_items         jsonb;
  v_product_id    uuid;
  v_size          text;
  v_color         text;
  v_quantity      integer;
  v_product       public.products%rowtype;
  v_size_row      public.product_sizes%rowtype;
  v_sourcing      public.product_sourcing%rowtype;
  v_image_path    text;
  v_shipping      numeric(10,2) := 0;
  v_discount      numeric(10,2) := 0;
  v_coupon        public.coupons%rowtype;
  v_coupon_code   text := nullif(btrim(coalesce(p_coupon_code, '')), '');
  v_total         numeric(12,2);
begin
  -- ---------------- input validation ----------------
  if p_customer_name is null
     or char_length(btrim(p_customer_name)) < 2
     or char_length(p_customer_name) > 80 then
    raise exception 'INVALID_NAME';
  end if;

  if p_phone is null or p_phone !~ '^01[0125][0-9]{8}$' then
    raise exception 'INVALID_PHONE';
  end if;

  if p_governorate is null
     or char_length(btrim(p_governorate)) = 0
     or char_length(p_governorate) > 60 then
    raise exception 'INVALID_GOVERNORATE';
  end if;

  if p_city is null
     or char_length(btrim(p_city)) < 2
     or char_length(p_city) > 60 then
    raise exception 'INVALID_CITY';
  end if;

  if p_address is null
     or char_length(btrim(p_address)) < 5
     or char_length(p_address) > 300 then
    raise exception 'INVALID_ADDRESS';
  end if;

  if p_notes is not null and char_length(p_notes) > 500 then
    raise exception 'INVALID_NOTES';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'INVALID_ITEMS';
  end if;

  if jsonb_array_length(p_items) < 1 then
    raise exception 'EMPTY_CART';
  end if;

  if jsonb_array_length(p_items) > 20 then
    raise exception 'TOO_MANY_ITEMS';
  end if;

  select jsonb_agg(x order by (x->>'product_id'), (x->>'size'), (x->>'color'))
  into v_items
  from jsonb_array_elements(p_items) as x
  where jsonb_typeof(x) = 'object';

  if v_items is null then
    raise exception 'INVALID_ITEMS';
  end if;

  -- ---------------- create the order shell ----------------
  v_order_number := 'BT-' || lpad(nextval('public.order_number_seq')::text, 6, '0');

  insert into public.orders (
    order_number, customer_name, phone, governorate, city, address,
    notes, subtotal, total, status
  ) values (
    v_order_number,
    btrim(p_customer_name),
    btrim(p_phone),
    btrim(p_governorate),
    btrim(p_city),
    btrim(p_address),
    nullif(btrim(coalesce(p_notes, '')), ''),
    0, 0, 'pending'
  )
  returning id into v_order_id;

  -- ---------------- process items ----------------
  for v_item in select value from jsonb_array_elements(v_items) loop
    v_product_id := null;
    v_size := null;
    v_color := null;
    v_quantity := null;
    begin
      v_product_id := (v_item->>'product_id')::uuid;
      v_size := btrim(coalesce(v_item->>'size', ''));
      v_color := nullif(btrim(coalesce(v_item->>'color', '')), '');
      v_quantity := (v_item->>'quantity')::int;
    exception when others then
      raise exception 'INVALID_ITEM';
    end;

    if v_size is null or char_length(v_size) < 1 or char_length(v_size) > 10 then
      raise exception 'INVALID_ITEM';
    end if;

    if v_color is not null and char_length(v_color) > 40 then
      raise exception 'INVALID_COLOR';
    end if;

    if v_quantity is null or v_quantity < 1 or v_quantity > 10 then
      raise exception 'INVALID_QUANTITY';
    end if;

    select p.* into v_product
    from public.products p
    where p.id = v_product_id and p.is_active = true;

    if not found then
      raise exception 'PRODUCT_NOT_AVAILABLE';
    end if;

    if v_color is not null then
      if not exists (
        select 1 from public.product_colors pc
        where pc.product_id = v_product_id
          and lower(btrim(pc.name)) = lower(v_color)
      ) then
        raise exception 'INVALID_COLOR';
      end if;
    end if;

    select s.* into v_size_row
    from public.product_sizes s
    where s.product_id = v_product_id and s.size = v_size
    for update;

    if not found then
      raise exception 'INVALID_SIZE';
    end if;

    if v_size_row.stock < v_quantity then
      raise exception 'OUT_OF_STOCK:%s|%s', v_product.name, v_size;
    end if;

    v_line_subtotal := round(v_product.price * v_quantity, 2);
    v_subtotal := v_subtotal + v_line_subtotal;

    select pi.storage_path into v_image_path
    from public.product_images pi
    where pi.product_id = v_product_id
    order by pi.sort_order asc, pi.created_at asc
    limit 1;

    -- sourcing snapshot (admin-only source table; not returned to anon)
    select * into v_sourcing
    from public.product_sourcing ps
    where ps.product_id = v_product_id;

    insert into public.order_items (
      order_id, product_id, product_name, product_slug,
      image_storage_path, size, color, quantity, unit_price, subtotal,
      cost_price, platform, supplier_url
    ) values (
      v_order_id, v_product_id, v_product.name, v_product.slug,
      v_image_path, v_size, v_color, v_quantity, v_product.price, v_line_subtotal,
      coalesce(v_sourcing.cost_price, 0), v_sourcing.platform, v_sourcing.supplier_url
    );

    update public.product_sizes
    set stock = stock - v_quantity
    where id = v_size_row.id;
  end loop;

  -- ---------------- shipping fee (sync with src/lib/constants.ts) ----------------
  v_shipping := case when v_subtotal >= 1000 then 0 else 50 end;

  -- ---------------- coupon (locked + counted atomically) ----------------
  if v_coupon_code is not null then
    select c.* into v_coupon
    from public.coupons c
    where upper(btrim(c.code)) = upper(v_coupon_code)
      and c.is_active = true
    for update;

    if not found then
      raise exception 'COUPON_INVALID';
    end if;

    if v_coupon.expires_at is not null and v_coupon.expires_at < now() then
      raise exception 'COUPON_EXPIRED';
    end if;

    if v_coupon.max_uses is not null and v_coupon.used_count >= v_coupon.max_uses then
      raise exception 'COUPON_EXHAUSTED';
    end if;

    if v_subtotal < v_coupon.min_subtotal then
      raise exception 'COUPON_MIN_SUBTOTAL:%s', v_coupon.min_subtotal;
    end if;

    if v_coupon.type = 'fixed' then
      v_discount := least(v_coupon.value, v_subtotal);
    else
      v_discount := round(v_subtotal * v_coupon.value / 100.0, 2);
    end if;

    v_coupon_code := v_coupon.code;

    update public.coupons
    set used_count = used_count + 1
    where id = v_coupon.id;
  end if;

  -- ---------------- finalize totals ----------------
  v_total := greatest(v_subtotal + v_shipping - v_discount, 0);

  update public.orders
  set subtotal = v_subtotal,
      shipping_fee = v_shipping,
      discount = v_discount,
      coupon_code = v_coupon_code,
      total = v_total
  where id = v_order_id;

  -- ---------------- response ----------------
  return jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_order_number,
    'subtotal', v_subtotal,
    'shipping_fee', v_shipping,
    'discount', v_discount,
    'total', v_total,
    'items', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'name', i.product_name,
            'size', i.size,
            'color', i.color,
            'quantity', i.quantity,
            'unit_price', i.unit_price,
            'subtotal', i.subtotal
          ) order by i.created_at
        ),
        '[]'::jsonb
      )
      from public.order_items i
      where i.order_id = v_order_id
    )
  );
end;
$$;

revoke all on function public.create_order(text, text, text, text, text, text, jsonb, text) from public;
grant execute on function public.create_order(text, text, text, text, text, text, jsonb, text) to anon, authenticated;

-- ------------------------------------------------------------
-- 5) admin_dashboard_stats — adds total_cost + total_profit
-- ------------------------------------------------------------
create or replace function public.admin_dashboard_stats()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_sales numeric(12,2);
  v_cost  numeric(12,2);
begin
  if coalesce(auth.role(), '') <> 'authenticated' then
    raise exception 'UNAUTHORIZED';
  end if;

  select coalesce(sum(o.total), 0) into v_sales
  from public.orders o
  where o.status <> 'cancelled';

  select coalesce(sum(oi.cost_price * oi.quantity), 0) into v_cost
  from public.order_items oi
  join public.orders o on o.id = oi.order_id
  where o.status <> 'cancelled';

  return jsonb_build_object(
    'total_orders',     (select count(*) from public.orders),
    'pending_orders',   (select count(*) from public.orders where status = 'pending'),
    'confirmed_orders', (select count(*) from public.orders where status = 'confirmed'),
    'preparing_orders', (select count(*) from public.orders where status = 'preparing'),
    'shipped_orders',   (select count(*) from public.orders where status = 'shipped'),
    'delivered_orders', (select count(*) from public.orders where status = 'delivered'),
    'cancelled_orders', (select count(*) from public.orders where status = 'cancelled'),
    'total_sales',      v_sales,
    'total_cost',       v_cost,
    'total_profit',     v_sales - v_cost,
    'recent_orders', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', r.id,
            'order_number', r.order_number,
            'customer_name', r.customer_name,
            'total', r.total,
            'status', r.status,
            'created_at', r.created_at
          ) order by r.created_at desc
        ),
        '[]'::jsonb
      )
      from (
        select id, order_number, customer_name, total, status, created_at
        from public.orders
        order by created_at desc
        limit 8
      ) r
    ),
    'sales_last_7_days', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object('day', s.day, 'total', s.total)
          order by s.day
        ),
        '[]'::jsonb
      )
      from (
        select gs::date as day,
               coalesce((
                 select sum(o.total)
                 from public.orders o
                 where o.created_at >= gs::date
                   and o.created_at < gs::date + interval '1 day'
                   and o.status <> 'cancelled'
               ), 0) as total
        from generate_series(
          current_date - 6,
          current_date,
          interval '1 day'
        ) gs
      ) s
    )
  );
end;
$$;

revoke all on function public.admin_dashboard_stats() from public;
grant execute on function public.admin_dashboard_stats() to authenticated;

-- ------------------------------------------------------------
-- 6) track_order — accepts BT- (new) and BS- (legacy) numbers
-- ------------------------------------------------------------
create or replace function public.track_order(
  p_order_number text,
  p_phone        text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_order public.orders%rowtype;
begin
  if p_order_number is null
     or p_order_number !~ '^(BS|BT)-[0-9]{6}$' then
    raise exception 'INVALID_ORDER_NUMBER';
  end if;

  if p_phone is null or p_phone !~ '^01[0125][0-9]{8}$' then
    raise exception 'INVALID_PHONE';
  end if;

  select o.* into v_order
  from public.orders o
  where o.order_number = upper(btrim(p_order_number))
    and o.phone = btrim(p_phone);

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'order_number', v_order.order_number,
    'status', v_order.status,
    'created_at', v_order.created_at,
    'subtotal', v_order.subtotal,
    'total', v_order.total,
    'items', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'name', i.product_name,
            'size', i.size,
            'color', i.color,
            'quantity', i.quantity,
            'unit_price', i.unit_price,
            'subtotal', i.subtotal
          ) order by i.created_at
        ),
        '[]'::jsonb
      )
      from public.order_items i
      where i.order_id = v_order.id
    )
  );
end;
$$;

revoke all on function public.track_order(text, text) from public;
grant execute on function public.track_order(text, text) to anon, authenticated;

-- ============================================================
-- SOURCE: 20261217155155_bitora_grants.sql
-- ============================================================

-- ============================================================
-- bitora — bitora_grants.sql
--
-- Explicit privileges for the `anon` / `authenticated` API roles.
-- The hosted project does not inherit Supabase's legacy default
-- privileges for tables created in `public`, so without these
-- grants PostgREST fails with "permission denied for table ...".
--
-- RLS remains the authority for row access; these grants only let
-- the API roles reach the tables/functions under RLS.
-- ============================================================

grant usage on schema public to anon, authenticated, service_role;

-- Admin dashboard: full table access as the authenticated role,
-- scoped by the existing RLS policies (public signups are disabled).
grant all on all tables in schema public to authenticated, service_role;
grant all on all sequences in schema public to authenticated, service_role;

-- Storefront (anonymous visitor) — only the tables the storefront
-- reads and the two intentional public write paths.
grant select on table
  public.categories,
  public.products,
  public.product_sizes,
  public.product_colors,
  public.product_images,
  public.settings,
  public.product_reviews
to anon;

grant insert on table public.product_reviews to anon;
grant insert, update on table public.site_visits to anon;

-- RPCs used by the storefront / checkout / tracking (each function
-- enforces its own checks and runs with definer rights).
grant execute on all functions in schema public to anon, authenticated, service_role;

-- ============================================================
-- SOURCE: 20261217180417_fix_kids_blocks_image.sql
-- ============================================================

-- ============================================================
-- bitora — fix_kids_blocks_image.sql
--
-- The demo photo used for "kids-building-blocks-set" was removed
-- from Unsplash (404), which made next/image log upstream failures.
-- Replace it with a working kids building-blocks photo.
-- ============================================================

update public.product_images
set storage_path = 'https://images.unsplash.com/photo-1587654780291-39c9404d746b?q=80&w=900&h=1125&auto=format&fit=crop'
where product_id in (
  select id from public.products where slug = 'kids-building-blocks-set'
);

-- ============================================================
-- SOURCE: 20261217180557_track_visit_rpc.sql
-- ============================================================

-- ============================================================
-- bitora — track_visit_rpc.sql
--
-- Anonymous visit tracking via a SECURITY DEFINER RPC.
--
-- `anon` intentionally has no SELECT policy on site_visits, so a
-- direct PostgREST UPDATE cannot read the columns referenced in
-- its WHERE clause ("permission denied for table site_visits").
-- This RPC performs the insert (start) / monotonic duration update
-- (beat) server-side without exposing visitor rows to the anon role.
-- ============================================================

create or replace function public.track_visit(
  p_event text,
  p_visit_id text,
  p_visitor_id text,
  p_duration_seconds integer,
  p_landing_path text default null,
  p_referrer text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_visit_id is null or char_length(p_visit_id) not between 8 and 64 then
    raise exception 'invalid visit_id' using errcode = '22023';
  end if;
  if p_visitor_id is null or char_length(p_visitor_id) not between 8 and 64 then
    raise exception 'invalid visitor_id' using errcode = '22023';
  end if;

  if p_event = 'start' then
    insert into public.site_visits (
      visit_id,
      visitor_id,
      landing_path,
      referrer,
      duration_seconds,
      entered_at,
      last_seen_at
    )
    values (
      p_visit_id,
      p_visitor_id,
      left(p_landing_path, 200),
      left(p_referrer, 500),
      0,
      now(),
      now()
    )
    on conflict (visit_id) do nothing;

  elsif p_event = 'beat' then
    if p_duration_seconds is null
       or p_duration_seconds < 0
       or p_duration_seconds > 86400 then
      raise exception 'invalid duration_seconds' using errcode = '22023';
    end if;

    -- Only ever moves duration forward (client retries / clock skew
    -- must not shrink a stored duration).
    update public.site_visits
    set duration_seconds = p_duration_seconds,
        last_seen_at = now()
    where visit_id = p_visit_id
      and visitor_id = p_visitor_id
      and duration_seconds < p_duration_seconds;

  else
    raise exception 'invalid visit event' using errcode = '22023';
  end if;
end;
$$;

revoke all on function public.track_visit(text, text, text, integer, text, text) from public;
grant execute on function public.track_visit(text, text, text, integer, text, text)
  to anon, authenticated, service_role;

-- ============================================================
-- SOURCE: 20261217190000_bitora_product_videos.sql
-- ============================================================

-- ============================================================
-- bitora — product_videos
--
-- Admin-managed product videos. Files live in the existing
-- `product-images` Storage bucket under `videos/{product_id}/...`
-- (the bucket is public-read with admin-only writes, so no new
-- Storage policies are required).
-- ============================================================

create table if not exists public.product_videos (
  id           uuid primary key default gen_random_uuid(),
  product_id   uuid not null references public.products(id) on delete cascade,
  storage_path text not null,
  title        text,
  sort_order   integer not null default 0,
  created_at   timestamptz not null default now()
);

create index if not exists idx_product_videos_product
  on public.product_videos(product_id, sort_order);

alter table public.product_videos enable row level security;

-- ---------- public catalog reads ----------
drop policy if exists "public_select_product_videos" on public.product_videos;
create policy "public_select_product_videos"
  on public.product_videos for select
  using (true);

-- ---------- admin writes ----------
drop policy if exists "admin_insert_product_videos" on public.product_videos;
create policy "admin_insert_product_videos"
  on public.product_videos for insert to authenticated
  with check (true);

drop policy if exists "admin_update_product_videos" on public.product_videos;
create policy "admin_update_product_videos"
  on public.product_videos for update to authenticated
  using (true) with check (true);

drop policy if exists "admin_delete_product_videos" on public.product_videos;
create policy "admin_delete_product_videos"
  on public.product_videos for delete to authenticated
  using (true);

-- Explicit API role grants: new tables do not inherit the legacy
-- default privileges on the hosted project.
grant select on table public.product_videos to anon;
grant select, insert, update, delete
  on table public.product_videos
  to authenticated, service_role;

-- ============================================================
-- SOURCE: 20261217200000_bitora_analytics_meta.sql
-- ============================================================

-- ============================================================
-- bitora — analytics & Meta tracking
--
-- 1) Extend site_visits with attribution + device metadata.
-- 2) analytics_pageviews : per-page dwell time + scroll depth.
-- 3) analytics_events    : funnel / behaviour events (CART, search,
--                          checkout, purchase...).
-- 4) SECURITY DEFINER tracking RPCs (anonymous visitors never get
--    direct table access).
-- 5) Admin-only RPCs for the /admin/analytics dashboard.
--
-- Idempotent: safe to re-run via `supabase db push` / SQL editor.
-- ============================================================

create extension if not exists pgcrypto;

-- ------------------------------------------------------------
-- 1) site_visits — attribution & device columns
-- ------------------------------------------------------------
alter table public.site_visits
  add column if not exists source        text,
  add column if not exists medium        text,
  add column if not exists campaign      text,
  add column if not exists content       text,
  add column if not exists term          text,
  add column if not exists fbclid        text,
  add column if not exists gclid         text,
  add column if not exists device_type   text,
  add column if not exists browser       text,
  add column if not exists os            text,
  add column if not exists screen        text,
  add column if not exists language      text,
  add column if not exists timezone      text,
  add column if not exists referrer_host text;

create index if not exists site_visits_fbclid_idx
  on public.site_visits (fbclid)
  where fbclid is not null;
create index if not exists site_visits_source_idx
  on public.site_visits (source);

-- ------------------------------------------------------------
-- 2) analytics_pageviews — one row per page view
-- ------------------------------------------------------------
create table if not exists public.analytics_pageviews (
  id               uuid primary key,
  visit_id         text not null check (char_length(visit_id) between 8 and 64),
  visitor_id       text not null check (char_length(visitor_id) between 8 and 64),
  path             text not null check (char_length(path) between 1 and 300),
  title            text check (title is null or char_length(title) <= 200),
  referrer         text check (referrer is null or char_length(referrer) <= 500),
  product_id       uuid references public.products(id) on delete set null,
  product_slug     text check (product_slug is null or char_length(product_slug) <= 120),
  duration_seconds integer not null default 0 check (duration_seconds between 0 and 86400),
  max_scroll       integer not null default 0 check (max_scroll between 0 and 100),
  entered_at       timestamptz not null default now(),
  last_seen_at     timestamptz not null default now()
);

create index if not exists analytics_pageviews_entered_idx
  on public.analytics_pageviews (entered_at desc);
create index if not exists analytics_pageviews_visit_idx
  on public.analytics_pageviews (visit_id);
create index if not exists analytics_pageviews_visitor_idx
  on public.analytics_pageviews (visitor_id);
create index if not exists analytics_pageviews_product_idx
  on public.analytics_pageviews (product_id, entered_at desc);
create index if not exists analytics_pageviews_path_idx
  on public.analytics_pageviews (path);

alter table public.analytics_pageviews enable row level security;
-- (deliberately no policies: only SECURITY DEFINER RPCs touch this table)

-- ------------------------------------------------------------
-- 3) analytics_events — funnel & behaviour events
-- ------------------------------------------------------------
create table if not exists public.analytics_events (
  id             uuid primary key,
  visit_id       text check (visit_id is null or char_length(visit_id) between 8 and 64),
  visitor_id     text check (visitor_id is null or char_length(visitor_id) between 8 and 64),
  event_type     text not null check (event_type in (
                   'view_content', 'add_to_cart', 'remove_from_cart',
                   'add_to_wishlist', 'remove_from_wishlist', 'search',
                   'initiate_checkout', 'purchase', 'submit_review'
                 )),
  product_id     uuid references public.products(id) on delete set null,
  product_slug   text check (product_slug is null or char_length(product_slug) <= 120),
  path           text check (path is null or char_length(path) <= 300),
  value          numeric(12,2) check (value is null or value >= 0),
  currency       text not null default 'EGP' check (char_length(currency) = 3),
  metadata       jsonb not null default '{}'::jsonb,
  meta_event_id  text,
  created_at     timestamptz not null default now()
);

create index if not exists analytics_events_created_idx
  on public.analytics_events (created_at desc);
create index if not exists analytics_events_type_idx
  on public.analytics_events (event_type, created_at desc);
create index if not exists analytics_events_visit_idx
  on public.analytics_events (visit_id);
create index if not exists analytics_events_visitor_idx
  on public.analytics_events (visitor_id);
create index if not exists analytics_events_product_idx
  on public.analytics_events (product_id, created_at desc);

alter table public.analytics_events enable row level security;
-- (deliberately no policies: only SECURITY DEFINER RPCs touch this table)

-- Explicit API role grants (new tables do not inherit legacy defaults).
grant select on table public.analytics_pageviews to authenticated, service_role;
grant select on table public.analytics_events    to authenticated, service_role;

-- ------------------------------------------------------------
-- 4) Tracking RPCs
-- ------------------------------------------------------------

-- track_visit_start(): idempotent session start + attribution metadata.
create or replace function public.track_visit_start(
  p_visit_id text,
  p_visitor_id text,
  p_landing_path text default null,
  p_referrer text default null,
  p_source text default null,
  p_medium text default null,
  p_campaign text default null,
  p_content text default null,
  p_term text default null,
  p_fbclid text default null,
  p_gclid text default null,
  p_device_type text default null,
  p_browser text default null,
  p_os text default null,
  p_screen text default null,
  p_language text default null,
  p_timezone text default null,
  p_referrer_host text default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if p_visit_id is null or char_length(p_visit_id) not between 8 and 64 then
    raise exception 'invalid visit_id' using errcode = '22023';
  end if;
  if p_visitor_id is null or char_length(p_visitor_id) not between 8 and 64 then
    raise exception 'invalid visitor_id' using errcode = '22023';
  end if;

  insert into public.site_visits (
    visit_id, visitor_id, landing_path, referrer, source, medium, campaign,
    content, term, fbclid, gclid, device_type, browser, os, screen, language,
    timezone, referrer_host, duration_seconds, entered_at, last_seen_at
  )
  values (
    p_visit_id,
    p_visitor_id,
    left(p_landing_path, 200),
    left(p_referrer, 500),
    left(nullif(btrim(p_source), ''), 100),
    left(nullif(btrim(p_medium), ''), 100),
    left(nullif(btrim(p_campaign), ''), 150),
    left(nullif(btrim(p_content), ''), 150),
    left(nullif(btrim(p_term), ''), 150),
    left(nullif(btrim(p_fbclid), ''), 300),
    left(nullif(btrim(p_gclid), ''), 300),
    left(nullif(btrim(p_device_type), ''), 20),
    left(nullif(btrim(p_browser), ''), 40),
    left(nullif(btrim(p_os), ''), 40),
    left(nullif(btrim(p_screen), ''), 20),
    left(nullif(btrim(p_language), ''), 20),
    left(nullif(btrim(p_timezone), ''), 60),
    left(nullif(btrim(p_referrer_host), ''), 120),
    0,
    now(),
    now()
  )
  on conflict (visit_id) do update
  set landing_path  = coalesce(public.site_visits.landing_path, excluded.landing_path),
      referrer      = coalesce(public.site_visits.referrer, excluded.referrer),
      source        = coalesce(public.site_visits.source, excluded.source),
      medium        = coalesce(public.site_visits.medium, excluded.medium),
      campaign      = coalesce(public.site_visits.campaign, excluded.campaign),
      content       = coalesce(public.site_visits.content, excluded.content),
      term          = coalesce(public.site_visits.term, excluded.term),
      fbclid        = coalesce(public.site_visits.fbclid, excluded.fbclid),
      gclid         = coalesce(public.site_visits.gclid, excluded.gclid),
      device_type   = coalesce(public.site_visits.device_type, excluded.device_type),
      browser       = coalesce(public.site_visits.browser, excluded.browser),
      os            = coalesce(public.site_visits.os, excluded.os),
      screen        = coalesce(public.site_visits.screen, excluded.screen),
      language      = coalesce(public.site_visits.language, excluded.language),
      timezone      = coalesce(public.site_visits.timezone, excluded.timezone),
      referrer_host = coalesce(public.site_visits.referrer_host, excluded.referrer_host),
      last_seen_at  = now();
end;
$$;

-- track_visit_beat(): monotonic session duration heartbeat.
create or replace function public.track_visit_beat(
  p_visit_id text,
  p_visitor_id text,
  p_duration_seconds integer
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if p_visit_id is null or char_length(p_visit_id) not between 8 and 64 then
    raise exception 'invalid visit_id' using errcode = '22023';
  end if;
  if p_visitor_id is null or char_length(p_visitor_id) not between 8 and 64 then
    raise exception 'invalid visitor_id' using errcode = '22023';
  end if;
  if p_duration_seconds is null
     or p_duration_seconds < 0
     or p_duration_seconds > 86400 then
    raise exception 'invalid duration_seconds' using errcode = '22023';
  end if;

  update public.site_visits
  set duration_seconds = greatest(duration_seconds, p_duration_seconds),
      last_seen_at = now()
  where visit_id = p_visit_id
    and visitor_id = p_visitor_id;
end;
$$;

-- track_pageview(): 'start' inserts, 'update' moves dwell time/scroll monotonically.
create or replace function public.track_pageview(
  p_event text,
  p_pageview_id uuid,
  p_visit_id text,
  p_visitor_id text,
  p_path text default null,
  p_title text default null,
  p_referrer text default null,
  p_product_id uuid default null,
  p_product_slug text default null,
  p_duration_seconds integer default 0,
  p_max_scroll integer default 0
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_product_id uuid;
  v_path       text;
  v_slug       text;
begin
  if p_pageview_id is null then
    raise exception 'invalid pageview_id' using errcode = '22023';
  end if;
  if p_visit_id is null or char_length(p_visit_id) not between 8 and 64 then
    raise exception 'invalid visit_id' using errcode = '22023';
  end if;
  if p_visitor_id is null or char_length(p_visitor_id) not between 8 and 64 then
    raise exception 'invalid visitor_id' using errcode = '22023';
  end if;

  if p_event = 'start' then
    v_path := btrim(coalesce(p_path, ''));
    if char_length(v_path) = 0 then
      raise exception 'invalid path' using errcode = '22023';
    end if;
    v_slug := nullif(left(btrim(coalesce(p_product_slug, '')), 120), '');

    if p_product_id is not null then
      select p.id into v_product_id
      from public.products p
      where p.id = p_product_id;
    end if;
    if v_product_id is null and v_slug is not null then
      select p.id into v_product_id
      from public.products p
      where p.slug = v_slug
      limit 1;
    end if;

    insert into public.analytics_pageviews (
      id, visit_id, visitor_id, path, title, referrer, product_id, product_slug,
      duration_seconds, max_scroll, entered_at, last_seen_at
    )
    values (
      p_pageview_id,
      p_visit_id,
      p_visitor_id,
      left(v_path, 300),
      nullif(left(btrim(coalesce(p_title, '')), 200), ''),
      nullif(left(btrim(coalesce(p_referrer, '')), 500), ''),
      v_product_id,
      v_slug,
      0,
      0,
      now(),
      now()
    )
    on conflict (id) do nothing;

  elsif p_event = 'update' then
    if p_duration_seconds is null
       or p_duration_seconds < 0
       or p_duration_seconds > 86400 then
      raise exception 'invalid duration_seconds' using errcode = '22023';
    end if;
    if p_max_scroll is null or p_max_scroll < 0 or p_max_scroll > 100 then
      raise exception 'invalid max_scroll' using errcode = '22023';
    end if;

    update public.analytics_pageviews
    set duration_seconds = greatest(duration_seconds, p_duration_seconds),
        max_scroll = greatest(max_scroll, p_max_scroll),
        last_seen_at = now()
    where id = p_pageview_id
      and visit_id = p_visit_id
      and visitor_id = p_visitor_id;

  else
    raise exception 'invalid pageview event' using errcode = '22023';
  end if;
end;
$$;

-- track_analytics_event(): insert once per client-generated event id.
create or replace function public.track_analytics_event(
  p_event_id uuid,
  p_visit_id text,
  p_visitor_id text,
  p_event_type text,
  p_product_id uuid default null,
  p_product_slug text default null,
  p_path text default null,
  p_value numeric default null,
  p_currency text default 'EGP',
  p_metadata jsonb default '{}'::jsonb,
  p_meta_event_id text default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_product_id uuid;
  v_slug       text;
  v_metadata   jsonb := coalesce(p_metadata, '{}'::jsonb);
  v_currency   text;
begin
  if p_event_id is null then
    raise exception 'invalid event_id' using errcode = '22023';
  end if;

  if coalesce(p_event_type, '') not in (
    'view_content', 'add_to_cart', 'remove_from_cart',
    'add_to_wishlist', 'remove_from_wishlist', 'search',
    'initiate_checkout', 'purchase', 'submit_review'
  ) then
    raise exception 'invalid event_type' using errcode = '22023';
  end if;

  if p_visit_id is not null
     and char_length(btrim(p_visit_id)) > 0
     and char_length(btrim(p_visit_id)) not between 8 and 64 then
    raise exception 'invalid visit_id' using errcode = '22023';
  end if;
  if p_visitor_id is not null
     and char_length(btrim(p_visitor_id)) > 0
     and char_length(btrim(p_visitor_id)) not between 8 and 64 then
    raise exception 'invalid visitor_id' using errcode = '22023';
  end if;
  if p_value is not null and (p_value < 0 or p_value > 10000000) then
    raise exception 'invalid value' using errcode = '22023';
  end if;

  if jsonb_typeof(v_metadata) <> 'object' or pg_column_size(v_metadata) > 8192 then
    v_metadata := '{}'::jsonb;
  end if;

  v_slug := nullif(left(btrim(coalesce(p_product_slug, '')), 120), '');
  if p_product_id is not null then
    select p.id into v_product_id
    from public.products p
    where p.id = p_product_id;
  end if;
  if v_product_id is null and v_slug is not null then
    select p.id into v_product_id
    from public.products p
    where p.slug = v_slug
    limit 1;
  end if;

  v_currency := case
    when char_length(btrim(coalesce(p_currency, ''))) = 3
      then upper(btrim(p_currency))
    else 'EGP'
  end;

  insert into public.analytics_events (
    id, visit_id, visitor_id, event_type, product_id, product_slug, path,
    value, currency, metadata, meta_event_id, created_at
  )
  values (
    p_event_id,
    nullif(left(btrim(coalesce(p_visit_id, '')), 64), ''),
    nullif(left(btrim(coalesce(p_visitor_id, '')), 64), ''),
    p_event_type,
    v_product_id,
    v_slug,
    nullif(left(btrim(coalesce(p_path, '')), 300), ''),
    p_value,
    v_currency,
    v_metadata,
    left(nullif(btrim(coalesce(p_meta_event_id, '')), ''), 100),
    now()
  )
  on conflict (id) do nothing;
end;
$$;

revoke all on function public.track_visit_start(text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text) from public;
grant execute on function public.track_visit_start(text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text)
  to anon, authenticated, service_role;

revoke all on function public.track_visit_beat(text, text, integer) from public;
grant execute on function public.track_visit_beat(text, text, integer)
  to anon, authenticated, service_role;

revoke all on function public.track_pageview(text, uuid, text, text, text, text, text, uuid, text, integer, integer) from public;
grant execute on function public.track_pageview(text, uuid, text, text, text, text, text, uuid, text, integer, integer)
  to anon, authenticated, service_role;

revoke all on function public.track_analytics_event(uuid, text, text, text, uuid, text, text, numeric, text, jsonb, text) from public;
grant execute on function public.track_analytics_event(uuid, text, text, text, uuid, text, text, numeric, text, jsonb, text)
  to anon, authenticated, service_role;

-- ------------------------------------------------------------
-- 5) Admin-only analytics RPCs (authenticated dashboard only)
-- ------------------------------------------------------------

create or replace function public.admin_analytics_overview(p_days integer default 7)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_days   integer := greatest(1, least(coalesce(p_days, 7), 90));
  v_start  timestamptz := date_trunc('day', now()) - make_interval(days => v_days - 1);
begin
  if coalesce(auth.role(), '') <> 'authenticated' then
    raise exception 'UNAUTHORIZED';
  end if;

  return (
    with
    visits as (
      select sv.* from public.site_visits sv where sv.entered_at >= v_start
    ),
    pageviews as (
      select pv.* from public.analytics_pageviews pv where pv.entered_at >= v_start
    ),
    events as (
      select ev.* from public.analytics_events ev where ev.created_at >= v_start
    ),
    visits_per_pv as (
      select sv.visit_id, count(pv.id)::int as page_count
      from visits sv
      left join pageviews pv on pv.visit_id = sv.visit_id
      group by sv.visit_id
    ),
    pv_by_visit as (
      select pv.visit_id, count(*)::int as pageviews
      from pageviews pv
      group by pv.visit_id
    ),
    ev_by_visit as (
      select ev.visit_id,
             count(*) filter (where ev.event_type = 'purchase')::int as purchases,
             coalesce(sum(case when ev.event_type = 'purchase' then ev.value else 0 end), 0) as purchase_value
      from events ev
      where ev.visit_id is not null
      group by ev.visit_id
    ),
    kpi as (
      select
        (select count(distinct visitor_id)::int from visits) as visitors,
        (select count(*)::int from visits) as visits,
        (select count(*)::int from pageviews) as pageviews,
        (select coalesce(round(avg(duration_seconds)), 0)::int from visits) as avg_visit_duration_seconds,
        (select coalesce(round(avg(duration_seconds)), 0)::int from pageviews) as avg_page_duration_seconds,
        (select coalesce(round(avg(max_scroll)), 0)::int from pageviews) as avg_scroll,
        coalesce(round((select count(*)::numeric from pageviews) / nullif((select count(*) from visits), 0), 1), 0) as pages_per_visit,
        (select coalesce(round(100.0 * count(*) filter (where page_count <= 1) / nullif(count(*), 0), 1), 0) from visits_per_pv) as bounce_rate,
        (select count(*)::int from pageviews where product_id is not null) as product_views,
        (select count(distinct visitor_id)::int from pageviews where product_id is not null) as product_viewers,
        (select count(*)::int from events where event_type = 'add_to_cart') as add_to_cart,
        (select count(*)::int from events where event_type = 'add_to_wishlist') as add_to_wishlist,
        (select count(*)::int from events where event_type = 'initiate_checkout') as initiate_checkout,
        (select count(*)::int from events where event_type = 'purchase') as purchases,
        (select coalesce(sum(value), 0) from events where event_type = 'purchase') as purchase_value,
        (select count(*)::int from events) as events_total,
        (select count(*)::int from visits where fbclid is not null or lower(coalesce(source, '')) = 'meta') as meta_visits,
        coalesce(round(100.0 * (select count(*) from events where event_type = 'purchase') / nullif((select count(*) from visits), 0), 1), 0) as conversion_rate
    ),
    daily_visits as (
      select entered_at::date as day, count(*)::int as visits, count(distinct visitor_id)::int as visitors
      from visits group by 1
    ),
    daily_pv as (
      select entered_at::date as day, count(*)::int as pageviews
      from pageviews group by 1
    ),
    daily_purchases as (
      select created_at::date as day, count(*)::int as purchases, coalesce(sum(value), 0) as purchase_value
      from events where event_type = 'purchase' group by 1
    ),
    daily as (
      select coalesce(jsonb_agg(jsonb_build_object(
        'day', to_char(d.day, 'YYYY-MM-DD'),
        'visitors', coalesce(dv.visitors, 0),
        'visits', coalesce(dv.visits, 0),
        'pageviews', coalesce(dp.pageviews, 0),
        'purchases', coalesce(dpu.purchases, 0),
        'purchase_value', coalesce(dpu.purchase_value, 0)
      ) order by d.day), '[]'::jsonb) as data
      from (
        select generate_series(v_start::date, current_date, interval '1 day')::date as day
      ) d
      left join daily_visits dv on dv.day = d.day
      left join daily_pv dp on dp.day = d.day
      left join daily_purchases dpu on dpu.day = d.day
    ),
    funnel as (
      select jsonb_build_object(
        'product_views', k.product_views,
        'product_viewers', k.product_viewers,
        'add_to_cart', k.add_to_cart,
        'add_to_cart_visitors', (select count(distinct visitor_id)::int from events where event_type = 'add_to_cart' and visitor_id is not null),
        'initiate_checkout', k.initiate_checkout,
        'initiate_checkout_visitors', (select count(distinct visitor_id)::int from events where event_type = 'initiate_checkout' and visitor_id is not null),
        'purchases', k.purchases,
        'purchase_visitors', (select count(distinct visitor_id)::int from events where event_type = 'purchase' and visitor_id is not null),
        'purchase_value', k.purchase_value
      ) as data
      from kpi k
    ),
    top_products as (
      select coalesce(jsonb_agg(jsonb_build_object(
        'product_id', t.product_id,
        'slug', t.slug,
        'name', t.name,
        'views', t.views,
        'unique_visitors', t.unique_visitors,
        'avg_duration_seconds', t.avg_duration_seconds,
        'total_duration_seconds', t.total_duration_seconds,
        'avg_scroll', t.avg_scroll,
        'add_to_cart', t.add_to_cart,
        'wishlist_adds', t.wishlist_adds
      ) order by t.views desc), '[]'::jsonb) as data
      from (
        select pv.product_id,
               p.slug,
               p.name,
               count(*)::int as views,
               count(distinct pv.visitor_id)::int as unique_visitors,
               coalesce(round(avg(pv.duration_seconds)), 0)::int as avg_duration_seconds,
               coalesce(sum(pv.duration_seconds), 0)::int as total_duration_seconds,
               coalesce(round(avg(pv.max_scroll)), 0)::int as avg_scroll,
               (select count(*)::int from events e where e.product_id = pv.product_id and e.event_type = 'add_to_cart') as add_to_cart,
               (select count(*)::int from events e where e.product_id = pv.product_id and e.event_type = 'add_to_wishlist') as wishlist_adds
        from pageviews pv
        join public.products p on p.id = pv.product_id
        where pv.product_id is not null
        group by pv.product_id, p.slug, p.name
        order by count(*) desc
        limit 20
      ) t
    ),
    sources as (
      select coalesce(jsonb_agg(jsonb_build_object(
        'source', s.source,
        'medium', s.medium,
        'campaign', s.campaign,
        'visits', s.visits,
        'visitors', s.visitors,
        'pageviews', s.pageviews,
        'meta_visits', s.meta_visits,
        'purchases', s.purchases,
        'purchase_value', s.purchase_value
      ) order by s.visits desc), '[]'::jsonb) as data
      from (
        select coalesce(nullif(btrim(v.source), ''), 'direct') as source,
               nullif(btrim(v.medium), '') as medium,
               nullif(btrim(v.campaign), '') as campaign,
               count(*)::int as visits,
               count(distinct v.visitor_id)::int as visitors,
               coalesce(sum(coalesce(pb.pageviews, 0)), 0)::int as pageviews,
               count(*) filter (where nullif(btrim(v.fbclid), '') is not null)::int as meta_visits,
               coalesce(sum(coalesce(eb.purchases, 0)), 0)::int as purchases,
               coalesce(sum(coalesce(eb.purchase_value, 0)), 0) as purchase_value
        from visits v
        left join pv_by_visit pb on pb.visit_id = v.visit_id
        left join ev_by_visit eb on eb.visit_id = v.visit_id
        group by 1, 2, 3
        order by count(*) desc
        limit 20
      ) s
    ),
    device_types as (
      select coalesce(jsonb_agg(jsonb_build_object(
        'label', d.device_type, 'visits', d.visits, 'visitors', d.visitors
      ) order by d.visits desc), '[]'::jsonb) as data
      from (
        select coalesce(nullif(btrim(v.device_type), ''), 'unknown') as device_type,
               count(*)::int as visits,
               count(distinct v.visitor_id)::int as visitors
        from visits v group by 1
      ) d
    ),
    browsers as (
      select coalesce(jsonb_agg(jsonb_build_object(
        'label', b.browser, 'visits', b.visits, 'visitors', b.visitors
      ) order by b.visits desc), '[]'::jsonb) as data
      from (
        select coalesce(nullif(btrim(v.browser), ''), 'unknown') as browser,
               count(*)::int as visits,
               count(distinct v.visitor_id)::int as visitors
        from visits v group by 1
      ) b
    ),
    os_list as (
      select coalesce(jsonb_agg(jsonb_build_object(
        'label', o.os, 'visits', o.visits, 'visitors', o.visitors
      ) order by o.visits desc), '[]'::jsonb) as data
      from (
        select coalesce(nullif(btrim(v.os), ''), 'unknown') as os,
               count(*)::int as visits,
               count(distinct v.visitor_id)::int as visitors
        from visits v group by 1
      ) o
    ),
    pages as (
      select coalesce(jsonb_agg(jsonb_build_object(
        'path', pg.path,
        'views', pg.views,
        'unique_visitors', pg.unique_visitors,
        'avg_duration_seconds', pg.avg_duration_seconds,
        'avg_scroll', pg.avg_scroll
      ) order by pg.views desc), '[]'::jsonb) as data
      from (
        select pv.path,
               count(*)::int as views,
               count(distinct pv.visitor_id)::int as unique_visitors,
               coalesce(round(avg(pv.duration_seconds)), 0)::int as avg_duration_seconds,
               coalesce(round(avg(pv.max_scroll)), 0)::int as avg_scroll
        from pageviews pv
        group by pv.path
        order by count(*) desc
        limit 20
      ) pg
    ),
    events_summary as (
      select coalesce(jsonb_agg(jsonb_build_object(
        'event_type', e.event_type,
        'count', e.cnt,
        'unique_visitors', e.unique_visitors,
        'purchase_value', e.purchase_value
      ) order by e.cnt desc), '[]'::jsonb) as data
      from (
        select ev.event_type,
               count(*)::int as cnt,
               count(distinct ev.visitor_id)::int as unique_visitors,
               coalesce(sum(case when ev.event_type = 'purchase' then ev.value else 0 end), 0) as purchase_value
        from events ev
        group by ev.event_type
        order by count(*) desc
      ) e
    )
    select jsonb_build_object(
      'days', v_days,
      'range_start', to_char(v_start, 'YYYY-MM-DD'),
      'range_end', to_char(current_date, 'YYYY-MM-DD'),
      'kpis', (select to_jsonb(k) from kpi k),
      'daily', (select data from daily),
      'funnel', (select data from funnel),
      'top_products', (select data from top_products),
      'sources', (select data from sources),
      'devices', (select data from device_types),
      'browsers', (select data from browsers),
      'operating_systems', (select data from os_list),
      'pages', (select data from pages),
      'events', (select data from events_summary)
    )
  );
end;
$$;

create or replace function public.admin_analytics_sessions(p_limit integer default 50)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 50), 200));
begin
  if coalesce(auth.role(), '') <> 'authenticated' then
    raise exception 'UNAUTHORIZED';
  end if;

  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'visit_id', s.visit_id,
      'visitor_id', s.visitor_id,
      'entered_at', s.entered_at,
      'last_seen_at', s.last_seen_at,
      'duration_seconds', s.duration_seconds,
      'landing_path', s.landing_path,
      'referrer', s.referrer,
      'referrer_host', s.referrer_host,
      'source', s.source,
      'medium', s.medium,
      'campaign', s.campaign,
      'content', s.content,
      'term', s.term,
      'fbclid', s.fbclid,
      'gclid', s.gclid,
      'device_type', s.device_type,
      'browser', s.browser,
      'os', s.os,
      'screen', s.screen,
      'language', s.language,
      'timezone', s.timezone,
      'page_count', (select count(*)::int from public.analytics_pageviews pv where pv.visit_id = s.visit_id),
      'event_count', (select count(*)::int from public.analytics_events ev where ev.visit_id = s.visit_id),
      'purchase_value', (select coalesce(sum(ev.value), 0) from public.analytics_events ev where ev.visit_id = s.visit_id and ev.event_type = 'purchase'),
      'pages', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', pg.id,
          'path', pg.path,
          'title', pg.title,
          'product_id', pg.product_id,
          'product_slug', pg.product_slug,
          'product_name', pg.product_name,
          'duration_seconds', pg.duration_seconds,
          'max_scroll', pg.max_scroll,
          'entered_at', pg.entered_at
        ) order by pg.entered_at asc), '[]'::jsonb)
        from (
          select pv.id, pv.path, pv.title, pv.product_id, pv.product_slug,
                 p.name as product_name, pv.duration_seconds, pv.max_scroll, pv.entered_at
          from public.analytics_pageviews pv
          left join public.products p on p.id = pv.product_id
          where pv.visit_id = s.visit_id
          order by pv.entered_at asc
          limit 100
        ) pg
      ),
      'events', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', ev.id,
          'event_type', ev.event_type,
          'product_id', ev.product_id,
          'product_slug', ev.product_slug,
          'path', ev.path,
          'value', ev.value,
          'currency', ev.currency,
          'metadata', ev.metadata,
          'created_at', ev.created_at
        ) order by ev.created_at asc), '[]'::jsonb)
        from (
          select e.*
          from public.analytics_events e
          where e.visit_id = s.visit_id
          order by e.created_at asc
          limit 100
        ) ev
      )
    ) order by s.entered_at desc), '[]'::jsonb)
    from (
      select sv.*
      from public.site_visits sv
      order by sv.entered_at desc
      limit v_limit
    ) s
  );
end;
$$;

revoke all on function public.admin_analytics_overview(integer) from public;
grant execute on function public.admin_analytics_overview(integer) to authenticated;

revoke all on function public.admin_analytics_sessions(integer) from public;
grant execute on function public.admin_analytics_sessions(integer) to authenticated;

-- ============================================================
-- SOURCE: 20261218090000_bitora_shipping_settings.sql
-- ============================================================

-- ============================================================
-- bitora — 11_shipping_settings.sql
--
-- Admin-controlled shipping fees (settings table):
--   shipping_mode            : 'flat' (default) | 'governorates' | 'free'
--   shipping_fee             : flat fee (default 50) — also the fallback
--                              for governorates without a custom fee
--   free_shipping_threshold  : subtotal that ships free (default 1000);
--                              0 disables free shipping
--   governorate_fees         : jsonb object { "<governorate>": fee }
--
-- Recreates create_order (8-arg, used by the app) so the order total
-- computed server-side mirrors src/lib/shipping.ts, and makes the legacy
-- 7-arg overload delegate to it so no caller can bypass the shipping fee.
--
-- FULLY IDEMPOTENT: safe to run repeatedly. Run AFTER sql/08 or sql/10.
-- ============================================================

create or replace function public.create_order(
  p_customer_name text,
  p_phone         text,
  p_governorate   text,
  p_city          text,
  p_address       text,
  p_notes         text,
  p_items         jsonb,
  p_coupon_code   text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_order_id        uuid;
  v_order_number    text;
  v_subtotal        numeric(12,2) := 0;
  v_line_subtotal   numeric(12,2);
  v_item            jsonb;
  v_items           jsonb;
  v_product_id      uuid;
  v_size            text;
  v_color           text;
  v_quantity        integer;
  v_product         public.products%rowtype;
  v_size_row        public.product_sizes%rowtype;
  v_sourcing        public.product_sourcing%rowtype;
  v_image_path      text;
  v_shipping        numeric(10,2) := 0;
  v_shipping_mode   text := 'flat';
  v_base_shipping   numeric(10,2) := 50;
  v_free_threshold  numeric(12,2) := 1000;
  v_gov_fee         numeric(10,2);
  v_discount        numeric(10,2) := 0;
  v_coupon          public.coupons%rowtype;
  v_coupon_code     text := nullif(btrim(coalesce(p_coupon_code, '')), '');
  v_total           numeric(12,2);
begin
  -- ---------------- input validation ----------------
  if p_customer_name is null
     or char_length(btrim(p_customer_name)) < 2
     or char_length(p_customer_name) > 80 then
    raise exception 'INVALID_NAME';
  end if;

  if p_phone is null or p_phone !~ '^01[0125][0-9]{8}$' then
    raise exception 'INVALID_PHONE';
  end if;

  if p_governorate is null
     or char_length(btrim(p_governorate)) = 0
     or char_length(p_governorate) > 60 then
    raise exception 'INVALID_GOVERNORATE';
  end if;

  if p_city is null
     or char_length(btrim(p_city)) < 2
     or char_length(p_city) > 60 then
    raise exception 'INVALID_CITY';
  end if;

  if p_address is null
     or char_length(btrim(p_address)) < 5
     or char_length(p_address) > 300 then
    raise exception 'INVALID_ADDRESS';
  end if;

  if p_notes is not null and char_length(p_notes) > 500 then
    raise exception 'INVALID_NOTES';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'INVALID_ITEMS';
  end if;

  if jsonb_array_length(p_items) < 1 then
    raise exception 'EMPTY_CART';
  end if;

  if jsonb_array_length(p_items) > 20 then
    raise exception 'TOO_MANY_ITEMS';
  end if;

  select jsonb_agg(x order by (x->>'product_id'), (x->>'size'), (x->>'color'))
  into v_items
  from jsonb_array_elements(p_items) as x
  where jsonb_typeof(x) = 'object';

  if v_items is null then
    raise exception 'INVALID_ITEMS';
  end if;

  -- ---------------- create the order shell ----------------
  v_order_number := 'BT-' || lpad(nextval('public.order_number_seq')::text, 6, '0');

  insert into public.orders (
    order_number, customer_name, phone, governorate, city, address,
    notes, subtotal, total, status
  ) values (
    v_order_number,
    btrim(p_customer_name),
    btrim(p_phone),
    btrim(p_governorate),
    btrim(p_city),
    btrim(p_address),
    nullif(btrim(coalesce(p_notes, '')), ''),
    0, 0, 'pending'
  )
  returning id into v_order_id;

  -- ---------------- process items ----------------
  for v_item in select value from jsonb_array_elements(v_items) loop
    v_product_id := null;
    v_size := null;
    v_color := null;
    v_quantity := null;
    begin
      v_product_id := (v_item->>'product_id')::uuid;
      v_size := btrim(coalesce(v_item->>'size', ''));
      v_color := nullif(btrim(coalesce(v_item->>'color', '')), '');
      v_quantity := (v_item->>'quantity')::int;
    exception when others then
      raise exception 'INVALID_ITEM';
    end;

    if v_size is null or char_length(v_size) < 1 or char_length(v_size) > 10 then
      raise exception 'INVALID_ITEM';
    end if;

    if v_color is not null and char_length(v_color) > 40 then
      raise exception 'INVALID_COLOR';
    end if;

    if v_quantity is null or v_quantity < 1 or v_quantity > 10 then
      raise exception 'INVALID_QUANTITY';
    end if;

    select p.* into v_product
    from public.products p
    where p.id = v_product_id and p.is_active = true;

    if not found then
      raise exception 'PRODUCT_NOT_AVAILABLE';
    end if;

    if v_color is not null then
      if not exists (
        select 1 from public.product_colors pc
        where pc.product_id = v_product_id
          and lower(btrim(pc.name)) = lower(v_color)
      ) then
        raise exception 'INVALID_COLOR';
      end if;
    end if;

    select s.* into v_size_row
    from public.product_sizes s
    where s.product_id = v_product_id and s.size = v_size
    for update;

    if not found then
      raise exception 'INVALID_SIZE';
    end if;

    if v_size_row.stock < v_quantity then
      raise exception 'OUT_OF_STOCK:%s|%s', v_product.name, v_size;
    end if;

    v_line_subtotal := round(v_product.price * v_quantity, 2);
    v_subtotal := v_subtotal + v_line_subtotal;

    select pi.storage_path into v_image_path
    from public.product_images pi
    where pi.product_id = v_product_id
    order by pi.sort_order asc, pi.created_at asc
    limit 1;

    -- sourcing snapshot (admin-only source table; not returned to anon)
    select * into v_sourcing
    from public.product_sourcing ps
    where ps.product_id = v_product_id;

    insert into public.order_items (
      order_id, product_id, product_name, product_slug,
      image_storage_path, size, color, quantity, unit_price, subtotal,
      cost_price, platform, supplier_url
    ) values (
      v_order_id, v_product_id, v_product.name, v_product.slug,
      v_image_path, v_size, v_color, v_quantity, v_product.price, v_line_subtotal,
      coalesce(v_sourcing.cost_price, 0), v_sourcing.platform, v_sourcing.supplier_url
    );

    update public.product_sizes
    set stock = stock - v_quantity
    where id = v_size_row.id;
  end loop;

  -- ---------------- shipping fee (admin settings; mirrors src/lib/shipping.ts) ----------------
  select lower(coalesce(nullif(btrim(value #>> '{}'), ''), 'flat'))
    into v_shipping_mode
  from public.settings
  where key = 'shipping_mode'
    and jsonb_typeof(value) = 'string';

  v_shipping_mode := coalesce(v_shipping_mode, 'flat');
  if v_shipping_mode not in ('flat', 'governorates', 'free') then
    v_shipping_mode := 'flat';
  end if;

  select (value #>> '{}')::numeric
    into v_base_shipping
  from public.settings
  where key = 'shipping_fee'
    and jsonb_typeof(value) in ('number', 'string')
    and (value #>> '{}') ~ '^[0-9]{1,7}(\.[0-9]{1,2})?$';

  v_base_shipping := coalesce(v_base_shipping, 50);

  select (value #>> '{}')::numeric
    into v_free_threshold
  from public.settings
  where key = 'free_shipping_threshold'
    and jsonb_typeof(value) in ('number', 'string')
    and (value #>> '{}') ~ '^[0-9]{1,8}(\.[0-9]{1,2})?$';

  v_free_threshold := coalesce(v_free_threshold, 1000);

  if v_shipping_mode = 'free' then
    v_shipping := 0;
  elsif v_free_threshold > 0 and v_subtotal >= v_free_threshold then
    v_shipping := 0;
  elsif v_shipping_mode = 'governorates' then
    select (g.value #>> '{}')::numeric
      into v_gov_fee
    from public.settings s
    cross join lateral jsonb_each(
      case when jsonb_typeof(s.value) = 'object' then s.value else '{}'::jsonb end
    ) as g(key, value)
    where s.key = 'governorate_fees'
      and g.key = btrim(p_governorate)
      and jsonb_typeof(g.value) in ('number', 'string')
      and (g.value #>> '{}') ~ '^[0-9]{1,7}(\.[0-9]{1,2})?$'
    limit 1;

    v_shipping := coalesce(v_gov_fee, v_base_shipping);
  else
    v_shipping := v_base_shipping;
  end if;

  -- ---------------- coupon (locked + counted atomically) ----------------
  if v_coupon_code is not null then
    select c.* into v_coupon
    from public.coupons c
    where upper(btrim(c.code)) = upper(v_coupon_code)
      and c.is_active = true
    for update;

    if not found then
      raise exception 'COUPON_INVALID';
    end if;

    if v_coupon.expires_at is not null and v_coupon.expires_at < now() then
      raise exception 'COUPON_EXPIRED';
    end if;

    if v_coupon.max_uses is not null and v_coupon.used_count >= v_coupon.max_uses then
      raise exception 'COUPON_EXHAUSTED';
    end if;

    if v_subtotal < v_coupon.min_subtotal then
      raise exception 'COUPON_MIN_SUBTOTAL:%s', v_coupon.min_subtotal;
    end if;

    if v_coupon.type = 'fixed' then
      v_discount := least(v_coupon.value, v_subtotal);
    else
      v_discount := round(v_subtotal * v_coupon.value / 100.0, 2);
    end if;

    v_coupon_code := v_coupon.code;

    update public.coupons
    set used_count = used_count + 1
    where id = v_coupon.id;
  end if;

  -- ---------------- finalize totals ----------------
  v_total := greatest(v_subtotal + v_shipping - v_discount, 0);

  update public.orders
  set subtotal = v_subtotal,
      shipping_fee = v_shipping,
      discount = v_discount,
      coupon_code = v_coupon_code,
      total = v_total
  where id = v_order_id;

  -- ---------------- response ----------------
  return jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_order_number,
    'subtotal', v_subtotal,
    'shipping_fee', v_shipping,
    'discount', v_discount,
    'total', v_total,
    'items', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'name', i.product_name,
            'size', i.size,
            'color', i.color,
            'quantity', i.quantity,
            'unit_price', i.unit_price,
            'subtotal', i.subtotal
          ) order by i.created_at
        ),
        '[]'::jsonb
      )
      from public.order_items i
      where i.order_id = v_order_id
    )
  );
end;
$$;

revoke all on function public.create_order(text, text, text, text, text, text, jsonb, text) from public;
grant execute on function public.create_order(text, text, text, text, text, text, jsonb, text) to anon, authenticated;

-- Remove the legacy 7-arg overload (it predates p_coupon_code). Keeping it
-- would make 7-argument calls ambiguous; with it gone, legacy 7-arg calls
-- resolve to the 8-arg function default (p_coupon_code = null) and go
-- through the same admin-controlled shipping calculation.
drop function if exists public.create_order(
  text, text, text, text, text, text, jsonb
);

-- ============================================================
-- SOURCE: 20261218100000_bitora_product_image_color.sql
-- ============================================================

-- ============================================================
-- bitora — 12_product_image_color.sql
--
-- Optional per-color product images:
--   product_images.color = the product_colors.name this image
--   belongs to (null = generic image shown for every color).
--
-- FULLY IDEMPOTENT: safe to run repeatedly. Run AFTER sql/01_schema.sql.
-- ============================================================

alter table public.product_images
  add column if not exists color text;

create index if not exists idx_product_images_product_color
  on public.product_images(product_id, color);

-- ============================================================
-- SOURCE: 20261218120000_bitora_supplier_platforms.sql
-- ============================================================

-- ============================================================
-- bitora — 13_supplier_platforms.sql
--
-- Admin-managed supplier platforms:
--   platforms are stored in settings.product_platforms (defaults:
--   tajer / safqa) and can be extended from /admin/settings.
--
-- Removes the hard-coded `platform in ('tajer', 'safqa')` check on
-- product_sourcing and replaces it with a generic non-empty length
-- check. order_items.platform is already plain text.
--
-- FULLY IDEMPOTENT: safe to run repeatedly. Run AFTER sql/08.
-- ============================================================

do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = to_regclass('public.product_sourcing')
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%platform%'
  loop
    execute format(
      'alter table public.product_sourcing drop constraint %I',
      c.conname
    );
  end loop;
end $$;

alter table public.product_sourcing
  add constraint product_sourcing_platform_check
  check (char_length(btrim(platform)) between 1 and 40);

-- ============================================================
-- SOURCE: 20261219090000_bitora_safka_integration.sql
-- ============================================================

-- ============================================================
-- bitora — 14_safka_integration.sql
--
-- Safka Public API integration (everything EXCEPT Create Order —
-- orders are entered manually on Safka's website).
--
--   1) safka_integration     : admin-only singleton with API key,
--                              webhook secret, hooks + cached price list.
--   2) safka_product_links   : maps bitora products <-> Safka products
--                              (id, barcode, variants snapshot).
--   3) orders.safka_* columns: manual link to the Safka order + the
--                              latest status pushed by Safka's orderHook.
--   4) safka_order_events    : audit log of every orderHook delivery.
--   5) SECURITY DEFINER RPCs used by the public webhook routes
--      (secret-validated): upsert product, apply order status, save key.
--   6) track_order() updated to expose Safka's detailed status.
--
-- FULLY IDEMPOTENT: safe to run repeatedly. Run AFTER sql/13.
-- ============================================================

create extension if not exists pgcrypto;

-- ------------------------------------------------------------
-- 1) safka_integration (singleton row, admin-only via RLS)
-- ------------------------------------------------------------
create table if not exists public.safka_integration (
  id                    boolean primary key default true check (id),
  api_key               text,
  api_key_id            text,
  key_name              text,
  webhook_secret        text not null default encode(gen_random_bytes(24), 'hex'),
  product_hook          text,
  order_hook            text,
  callback_url          text,
  connected_at          timestamptz,
  last_verified_at      timestamptz,
  last_price_sync_at    timestamptz,
  price_list            jsonb not null default '[]'::jsonb,
  price_list_synced_at  timestamptz,
  updated_at            timestamptz not null default now()
);

alter table public.safka_integration enable row level security;

drop policy if exists "admin_select_safka_integration" on public.safka_integration;
create policy "admin_select_safka_integration"
  on public.safka_integration for select to authenticated
  using (true);

drop policy if exists "admin_insert_safka_integration" on public.safka_integration;
create policy "admin_insert_safka_integration"
  on public.safka_integration for insert to authenticated
  with check (true);

drop policy if exists "admin_update_safka_integration" on public.safka_integration;
create policy "admin_update_safka_integration"
  on public.safka_integration for update to authenticated
  using (true) with check (true);

grant select, insert, update, delete on table public.safka_integration
  to authenticated, service_role;

-- ------------------------------------------------------------
-- 2) safka_product_links (admin-only via RLS)
-- ------------------------------------------------------------
create table if not exists public.safka_product_links (
  product_id        uuid primary key references public.products(id) on delete cascade,
  safka_product_id  text not null unique check (char_length(btrim(safka_product_id)) between 1 and 80),
  barcode           text,
  safka_sale_price  numeric(10,2),
  safka_payload     jsonb,
  properties        jsonb not null default '[]'::jsonb,
  synced_at         timestamptz not null default now(),
  created_at        timestamptz not null default now()
);

create index if not exists idx_safka_product_links_safka_id
  on public.safka_product_links (safka_product_id);
create index if not exists idx_safka_product_links_barcode
  on public.safka_product_links (barcode);

alter table public.safka_product_links enable row level security;

drop policy if exists "admin_select_safka_product_links" on public.safka_product_links;
create policy "admin_select_safka_product_links"
  on public.safka_product_links for select to authenticated
  using (true);

drop policy if exists "admin_insert_safka_product_links" on public.safka_product_links;
create policy "admin_insert_safka_product_links"
  on public.safka_product_links for insert to authenticated
  with check (true);

drop policy if exists "admin_update_safka_product_links" on public.safka_product_links;
create policy "admin_update_safka_product_links"
  on public.safka_product_links for update to authenticated
  using (true) with check (true);

drop policy if exists "admin_delete_safka_product_links" on public.safka_product_links;
create policy "admin_delete_safka_product_links"
  on public.safka_product_links for delete to authenticated
  using (true);

grant select, insert, update, delete on table public.safka_product_links
  to authenticated, service_role;

-- ------------------------------------------------------------
-- 3) orders — Safka order link + pushed status
-- ------------------------------------------------------------
alter table public.orders
  add column if not exists safka_order_id text,
  add column if not exists safka_serial_number text,
  add column if not exists safka_status text,
  add column if not exists safka_status_ar text,
  add column if not exists safka_status_updated_at timestamptz,
  add column if not exists safka_rejection_reason jsonb;

create unique index if not exists idx_orders_safka_order_id
  on public.orders (safka_order_id)
  where safka_order_id is not null;
create unique index if not exists idx_orders_safka_serial_number
  on public.orders (safka_serial_number)
  where safka_serial_number is not null;

-- ------------------------------------------------------------
-- 4) safka_order_events — audit log of orderHook deliveries
-- ------------------------------------------------------------
create table if not exists public.safka_order_events (
  id              uuid primary key default gen_random_uuid(),
  event           text,
  safka_order_id  text,
  serial_number   text,
  order_id        uuid references public.orders(id) on delete set null,
  status          text,
  status_ar       text,
  previous_status text,
  matched         boolean not null default false,
  payload         jsonb not null,
  created_at      timestamptz not null default now()
);

create index if not exists idx_safka_order_events_created
  on public.safka_order_events (created_at desc);
create index if not exists idx_safka_order_events_order
  on public.safka_order_events (order_id, created_at desc);

alter table public.safka_order_events enable row level security;

drop policy if exists "admin_select_safka_order_events" on public.safka_order_events;
create policy "admin_select_safka_order_events"
  on public.safka_order_events for select to authenticated
  using (true);

drop policy if exists "admin_delete_safka_order_events" on public.safka_order_events;
create policy "admin_delete_safka_order_events"
  on public.safka_order_events for delete to authenticated
  using (true);

grant select, delete on table public.safka_order_events
  to authenticated, service_role;

-- ------------------------------------------------------------
-- Shared secret check helper (internal; not granted to anon directly
-- as a standalone endpoint — callers are the SECURITY DEFINER RPCs).
-- ------------------------------------------------------------
create or replace function public.safka_check_secret(p_secret text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_expected text;
begin
  select webhook_secret into v_expected
  from public.safka_integration
  where id = true;

  if v_expected is null
     or p_secret is null
     or char_length(btrim(p_secret)) = 0
     or btrim(p_secret) <> v_expected then
    raise exception 'INVALID_SECRET' using errcode = '28000';
  end if;
end;
$$;

revoke all on function public.safka_check_secret(text) from public;
revoke all on function public.safka_check_secret(text) from anon, authenticated;

-- ------------------------------------------------------------
-- RPC: upsert a normalized Safka product (productHook / admin import)
-- p_data shape (built by src/lib/safka/normalize.ts):
-- {
--   safka_product_id, barcode, name, slug, description,
--   price, old_price, is_active, category_id, cost_price,
--   supplier_url, supplier_note, images: [url...],
--   sizes: [{ size, stock }], properties: [...], raw_product: {...}
-- }
-- ------------------------------------------------------------
create or replace function public.safka_upsert_product(
  p_secret text,
  p_data   jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_safka_id     text := nullif(btrim(coalesce(p_data->>'safka_product_id', '')), '');
  v_name         text := left(nullif(btrim(coalesce(p_data->>'name', '')), ''), 120);
  v_slug         text := nullif(btrim(coalesce(p_data->>'slug', '')), '');
  v_description  text := left(nullif(btrim(coalesce(p_data->>'description', '')), ''), 2000);
  v_price        numeric(10,2);
  v_old_price    numeric(10,2);
  v_cost         numeric(10,2);
  v_is_active    boolean := coalesce((p_data->>'is_active')::boolean, true);
  v_category_id  uuid;
  v_supplier_url text;
  v_supplier_note text;
  v_safka_sale   numeric(10,2);
  v_barcode      text;
  v_images       jsonb := coalesce(p_data->'images', '[]'::jsonb);
  v_sizes        jsonb := coalesce(p_data->'sizes', '[]'::jsonb);
  v_properties   jsonb := coalesce(p_data->'properties', '[]'::jsonb);
  v_raw          jsonb := coalesce(p_data->'raw_product', '{}'::jsonb);
  v_product_id   uuid;
  v_created      boolean := false;
  v_attempts     integer := 0;
begin
  perform public.safka_check_secret(p_secret);

  if v_safka_id is null then
    raise exception 'INVALID_PAYLOAD';
  end if;
  if v_name is null then
    v_name := left(v_safka_id, 120);
  end if;

  v_price := round(coalesce((p_data->>'price')::numeric, 0), 2);
  if v_price is null or v_price < 0 then
    raise exception 'INVALID_PAYLOAD';
  end if;
  if v_price = 0 then
    v_price := 0.01;
  end if;

  v_cost := round(greatest(0, coalesce((p_data->>'cost_price')::numeric, 0)), 2);
  if nullif(p_data->>'old_price', '') is not null then
    v_old_price := round((p_data->>'old_price')::numeric, 2);
    if v_old_price is not null and v_old_price <= v_price then
      v_old_price := null;
    end if;
  end if;

  if nullif(btrim(coalesce(p_data->>'category_id', '')), '') is not null then
    v_category_id := (p_data->>'category_id')::uuid;
  end if;
  v_supplier_url := left(nullif(btrim(coalesce(p_data->>'supplier_url', '')), ''), 500);
  v_supplier_note := left(nullif(btrim(coalesce(p_data->>'supplier_note', '')), ''), 300);
  v_safka_sale := round(greatest(0, coalesce((v_raw->>'sale_price')::numeric, v_cost)), 2);
  v_barcode := left(nullif(btrim(coalesce(p_data->>'barcode', v_raw->>'barcode', '')), ''), 100);

  select l.product_id into v_product_id
  from public.safka_product_links l
  where l.safka_product_id = v_safka_id;

  if v_product_id is not null then
    update public.products
    set name        = v_name,
        description = v_description,
        price       = v_price,
        old_price   = coalesce(v_old_price, old_price),
        category_id = coalesce(v_category_id, category_id),
        is_active   = v_is_active,
        updated_at  = now()
    where id = v_product_id;
  else
    -- Build a safe, unique slug. Keep Arabic letters.
    if v_slug is null or v_slug !~ '^[a-z0-9\u0600-\u06FF-]+$' then
      v_slug := 'safka-' || lower(right(v_safka_id, 8));
    end if;
    v_slug := left(v_slug, 80);
    while exists (select 1 from public.products p where p.slug = v_slug) loop
      v_attempts := v_attempts + 1;
      v_slug := left(v_slug, 74) || '-' || substr(md5(v_safka_id || v_attempts::text), 1, 4);
      if v_attempts > 20 then
        raise exception 'SLUG_CONFLICT';
      end if;
    end loop;

    insert into public.products (
      name, slug, description, category_id, price, old_price, is_active
    ) values (
      v_name, v_slug, v_description, v_category_id, v_price, v_old_price, v_is_active
    )
    returning id into v_product_id;

    v_created := true;
  end if;

  -- Sourcing snapshot (admin-only table).
  insert into public.product_sourcing (
    product_id, platform, cost_price, supplier_url, supplier_note, updated_at
  ) values (
    v_product_id, 'safqa', v_cost, v_supplier_url, v_supplier_note, now()
  )
  on conflict (product_id) do update
    set platform      = excluded.platform,
        cost_price    = excluded.cost_price,
        supplier_url  = excluded.supplier_url,
        supplier_note = excluded.supplier_note,
        updated_at    = now();

  -- Replace options (sizes) with Safka variants.
  delete from public.product_sizes where product_id = v_product_id;
  insert into public.product_sizes (product_id, size, stock)
  select v_product_id,
         left(btrim(s->>'size'), 10),
         greatest(0, coalesce((s->>'stock')::integer, 0))
  from jsonb_array_elements(v_sizes) as s
  where char_length(btrim(coalesce(s->>'size', ''))) between 1 and 10
  on conflict (product_id, size) do update set stock = excluded.stock;

  if not exists (select 1 from public.product_sizes where product_id = v_product_id) then
    insert into public.product_sizes (product_id, size, stock)
    values (v_product_id, 'قياسي', 100);
  end if;

  -- Replace gallery with Safka CDN images (external URLs are supported).
  delete from public.product_images where product_id = v_product_id;
  insert into public.product_images (product_id, storage_path, alt, sort_order)
  select v_product_id,
         img,
         v_name,
         (ord - 1)::integer
  from jsonb_array_elements_text(v_images) with ordinality as t(img, ord)
  where char_length(img) <= 500
    and img ~* '^https?://'
  order by ord
  limit 8;

  -- Link row (mapping + variant snapshot for manual order entry).
  insert into public.safka_product_links (
    product_id, safka_product_id, barcode, safka_sale_price,
    safka_payload, properties, synced_at
  ) values (
    v_product_id, v_safka_id, v_barcode, v_safka_sale,
    v_raw, v_properties, now()
  )
  on conflict (product_id) do update
    set safka_product_id = excluded.safka_product_id,
        barcode          = excluded.barcode,
        safka_sale_price = excluded.safka_sale_price,
        safka_payload    = excluded.safka_payload,
        properties       = excluded.properties,
        synced_at        = now();

  return jsonb_build_object(
    'ok', true,
    'created', v_created,
    'product_id', v_product_id,
    'slug', (select p.slug from public.products p where p.id = v_product_id)
  );
end;
$$;

revoke all on function public.safka_upsert_product(text, jsonb) from public;
grant execute on function public.safka_upsert_product(text, jsonb) to anon, authenticated, service_role;

-- ------------------------------------------------------------
-- RPC: apply a Safka order status webhook (orderHook)
-- ------------------------------------------------------------
create or replace function public.safka_apply_order_status(
  p_secret       text,
  p_payload      jsonb,
  p_store_status text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_order_json   jsonb := coalesce(p_payload->'order', p_payload);
  v_event        text := nullif(btrim(coalesce(p_payload->>'event', '')), '');
  v_safka_id     text := nullif(btrim(coalesce(v_order_json->>'_id', '')), '');
  v_serial       text := nullif(btrim(coalesce(v_order_json->>'serial_number', '')), '');
  v_status       text := nullif(btrim(coalesce(v_order_json->>'status', '')), '');
  v_status_ar    text := left(nullif(btrim(coalesce(v_order_json->>'status_ar', '')), ''), 120);
  v_prev         text := left(nullif(btrim(coalesce(v_order_json->>'previous_status', '')), ''), 80);
  v_has_reason   boolean := v_order_json ? 'customer_rejection_reason';
  v_reason       jsonb := case
                            when v_order_json ? 'customer_rejection_reason'
                                 and jsonb_typeof(v_order_json->'customer_rejection_reason') <> 'null'
                              then v_order_json->'customer_rejection_reason'
                            else null
                          end;
  v_updated_at   timestamptz;
  v_order        public.orders%rowtype;
  v_matched      boolean := false;
  v_store_status text := nullif(btrim(coalesce(p_store_status, '')), '');
begin
  perform public.safka_check_secret(p_secret);

  if v_safka_id is null and v_serial is null then
    raise exception 'INVALID_PAYLOAD';
  end if;

  if v_store_status is not null and v_store_status not in (
    'pending', 'confirmed', 'preparing', 'shipped', 'delivered', 'cancelled'
  ) then
    raise exception 'INVALID_STATUS';
  end if;

  if nullif(v_order_json->>'updated_at', '') ~ '^\d{4}-\d{2}-\d{2}' then
    begin
      v_updated_at := (v_order_json->>'updated_at')::timestamptz;
    exception when others then
      v_updated_at := now();
    end;
  else
    v_updated_at := now();
  end if;

  select o.* into v_order
  from public.orders o
  where (v_safka_id is not null and o.safka_order_id = v_safka_id)
     or (v_serial is not null and o.safka_serial_number = v_serial)
     or (v_serial is not null and o.safka_order_id = v_serial)
     or (v_safka_id is not null and o.safka_serial_number = v_safka_id)
  limit 1;

  if found then
    v_matched := true;
    update public.orders
    set safka_order_id          = coalesce(v_safka_id, safka_order_id),
        safka_serial_number     = coalesce(v_serial, safka_serial_number),
        safka_status            = coalesce(v_status, safka_status),
        safka_status_ar         = coalesce(v_status_ar, safka_status_ar),
        safka_status_updated_at = coalesce(v_updated_at, now()),
        safka_rejection_reason  = case
                                    when v_has_reason then v_reason
                                    else safka_rejection_reason
                                  end,
        status                  = coalesce(v_store_status, status)
    where id = v_order.id
    returning * into v_order;
  end if;

  insert into public.safka_order_events (
    event, safka_order_id, serial_number, order_id, status, status_ar,
    previous_status, matched, payload
  ) values (
    v_event, v_safka_id, v_serial,
    case when v_matched then v_order.id else null end,
    v_status, v_status_ar, v_prev, v_matched, p_payload
  );

  return jsonb_build_object(
    'ok', true,
    'matched', v_matched,
    'order_id', case when v_matched then v_order.id else null end,
    'order_number', case when v_matched then v_order.order_number else null end,
    'status', case when v_matched then v_order.status else null end
  );
end;
$$;

revoke all on function public.safka_apply_order_status(text, jsonb, text) from public;
grant execute on function public.safka_apply_order_status(text, jsonb, text) to anon, authenticated, service_role;

-- ------------------------------------------------------------
-- RPC: persist the API key posted to callbackAPI by Safka
-- ------------------------------------------------------------
create or replace function public.safka_store_key(
  p_secret  text,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_key text := nullif(btrim(coalesce(p_payload->>'api_safka_key', '')), '');
begin
  perform public.safka_check_secret(p_secret);

  if v_key is null or char_length(v_key) > 300 then
    raise exception 'INVALID_PAYLOAD';
  end if;

  update public.safka_integration
  set api_key         = v_key,
      api_key_id      = left(nullif(btrim(coalesce(p_payload->>'_id', '')), ''), 100),
      key_name        = left(nullif(btrim(coalesce(p_payload->>'name', '')), ''), 120),
      product_hook    = left(nullif(btrim(coalesce(p_payload->>'productHook', '')), ''), 500),
      order_hook      = left(nullif(btrim(coalesce(p_payload->>'orderHook', '')), ''), 500),
      callback_url    = left(nullif(btrim(coalesce(p_payload->>'callbackAPI', '')), ''), 500),
      connected_at    = now(),
      last_verified_at = null,
      updated_at      = now()
  where id = true;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.safka_store_key(text, jsonb) from public;
grant execute on function public.safka_store_key(text, jsonb) to anon, authenticated, service_role;

-- ------------------------------------------------------------
-- track_order(): expose Safka's detailed status to the customer
-- (same signature + checks as sql/08_bitora_dropshipping.sql).
-- ------------------------------------------------------------
create or replace function public.track_order(
  p_order_number text,
  p_phone        text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_order public.orders%rowtype;
begin
  if p_order_number is null
     or p_order_number !~ '^(BS|BT)-[0-9]{6}$' then
    raise exception 'INVALID_ORDER_NUMBER';
  end if;

  if p_phone is null or p_phone !~ '^01[0125][0-9]{8}$' then
    raise exception 'INVALID_PHONE';
  end if;

  select o.* into v_order
  from public.orders o
  where o.order_number = upper(btrim(p_order_number))
    and o.phone = btrim(p_phone);

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'order_number', v_order.order_number,
    'status', v_order.status,
    'created_at', v_order.created_at,
    'subtotal', v_order.subtotal,
    'total', v_order.total,
    'safka_status', v_order.safka_status,
    'safka_status_ar', v_order.safka_status_ar,
    'safka_status_updated_at', v_order.safka_status_updated_at,
    'safka_rejection_reason', v_order.safka_rejection_reason,
    'items', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'name', i.product_name,
            'size', i.size,
            'color', i.color,
            'quantity', i.quantity,
            'unit_price', i.unit_price,
            'subtotal', i.subtotal
          ) order by i.created_at
        ),
        '[]'::jsonb
      )
      from public.order_items i
      where i.order_id = v_order.id
    )
  );
end;
$$;

revoke all on function public.track_order(text, text) from public;
grant execute on function public.track_order(text, text) to anon, authenticated;

-- ============================================================
-- SOURCE: 20261219120000_bitora_free_shipping_profit_crm.sql
-- ============================================================

-- ============================================================
-- bitora — 15_free_shipping_profit_crm.sql
--
-- 1) products.free_shipping : admin flag — when EVERY item in an
--    order is a free-shipping product, the whole order ships free.
--    Mirrored in src/lib/shipping.ts + getCartQuoteAction.
-- 2) create_order() updated: reads products.free_shipping and waives
--    the shipping fee when all lines are free-shipping products.
-- 3) admin_dashboard_stats() updated: net profit EXCLUDES shipping
--    fees (shipping is pass-through money, never profit).
-- 4) customers CRM table keyed by phone + automatic sync trigger
--    from orders (insert/update/delete) + backfill of existing
--    customers from historical orders. Admin-only via RLS.
--
-- FULLY IDEMPOTENT: safe to run repeatedly. Run AFTER sql/14.
-- ============================================================

create extension if not exists pgcrypto;

-- ------------------------------------------------------------
-- 1) products.free_shipping
-- ------------------------------------------------------------
alter table public.products
  add column if not exists free_shipping boolean not null default false;

-- ------------------------------------------------------------
-- 2) customers (CRM for purchasing customers)
-- ------------------------------------------------------------
create table if not exists public.customers (
  id             uuid primary key default gen_random_uuid(),
  phone          text not null unique check (phone ~ '^01[0125][0-9]{8}$'),
  full_name      text not null check (char_length(btrim(full_name)) between 2 and 80),
  governorate    text not null default '',
  city           text not null default '',
  address        text not null default '',
  orders_count   integer not null default 0 check (orders_count >= 0),
  total_spent    numeric(12,2) not null default 0 check (total_spent >= 0),
  first_order_at timestamptz,
  last_order_at  timestamptz,
  notes          text check (notes is null or char_length(notes) <= 1000),
  tags           text[] not null default '{}',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index if not exists idx_customers_last_order on public.customers(last_order_at desc);
create index if not exists idx_customers_total_spent on public.customers(total_spent desc);

drop trigger if exists customers_set_updated_at on public.customers;
create trigger customers_set_updated_at
  before update on public.customers
  for each row execute function public.set_updated_at();

alter table public.customers enable row level security;

drop policy if exists "admin_select_customers" on public.customers;
create policy "admin_select_customers"
  on public.customers for select to authenticated
  using (true);

drop policy if exists "admin_insert_customers" on public.customers;
create policy "admin_insert_customers"
  on public.customers for insert to authenticated
  with check (true);

drop policy if exists "admin_update_customers" on public.customers;
create policy "admin_update_customers"
  on public.customers for update to authenticated
  using (true) with check (true);

drop policy if exists "admin_delete_customers" on public.customers;
create policy "admin_delete_customers"
  on public.customers for delete to authenticated
  using (true);

-- RLS policies alone are not enough: the roles also need table
-- privileges. Grant the admin role full access and keep anon out.
grant select, insert, update, delete on table public.customers to authenticated;
revoke all on table public.customers from anon;

-- Recomputes a single customer row from its orders (or deletes the
-- customer when no orders remain). SECURITY DEFINER so the orders
-- trigger works for both create_order() and admin updates.
create or replace function public.refresh_customer_from_orders(p_phone text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_phone  text := btrim(coalesce(p_phone, ''));
  v_latest public.orders%rowtype;
  v_count  integer := 0;
  v_total  numeric(12,2) := 0;
  v_first  timestamptz;
  v_last   timestamptz;
begin
  if v_phone = '' then
    return;
  end if;

  select * into v_latest
  from public.orders
  where phone = v_phone
  order by created_at desc, id desc
  limit 1;

  if not found then
    delete from public.customers where phone = v_phone;
    return;
  end if;

  select count(*),
         coalesce(sum(case when status <> 'cancelled' then total else 0 end), 0),
         min(created_at),
         max(created_at)
    into v_count, v_total, v_first, v_last
  from public.orders
  where phone = v_phone;

  insert into public.customers (
    phone, full_name, governorate, city, address,
    orders_count, total_spent, first_order_at, last_order_at
  ) values (
    v_phone, v_latest.customer_name, v_latest.governorate, v_latest.city, v_latest.address,
    v_count, v_total, v_first, v_last
  )
  on conflict (phone) do update set
    full_name      = excluded.full_name,
    governorate    = excluded.governorate,
    city           = excluded.city,
    address        = excluded.address,
    orders_count   = excluded.orders_count,
    total_spent    = excluded.total_spent,
    first_order_at = excluded.first_order_at,
    last_order_at  = excluded.last_order_at,
    updated_at     = now();
end;
$$;

create or replace function public.customers_sync_from_order()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'DELETE' then
    perform public.refresh_customer_from_orders(old.phone);
    return old;
  elsif tg_op = 'UPDATE' then
    if old.phone is distinct from new.phone then
      perform public.refresh_customer_from_orders(old.phone);
    end if;
    perform public.refresh_customer_from_orders(new.phone);
    return new;
  else
    perform public.refresh_customer_from_orders(new.phone);
    return new;
  end if;
end;
$$;

revoke all on function public.refresh_customer_from_orders(text) from public;
revoke all on function public.customers_sync_from_order() from public;

drop trigger if exists orders_sync_customer on public.orders;
create trigger orders_sync_customer
  after insert or update or delete on public.orders
  for each row execute function public.customers_sync_from_order();

-- Backfill existing orders into the CRM.
do $$
declare
  r record;
begin
  for r in select distinct phone from public.orders loop
    perform public.refresh_customer_from_orders(r.phone);
  end loop;
end;
$$;

-- ------------------------------------------------------------
-- 3) create_order — product free-shipping support
--    (same signature/validation as sql/11, only shipping changed)
-- ------------------------------------------------------------
create or replace function public.create_order(
  p_customer_name text,
  p_phone         text,
  p_governorate   text,
  p_city          text,
  p_address       text,
  p_notes         text,
  p_items         jsonb,
  p_coupon_code   text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_order_id        uuid;
  v_order_number    text;
  v_subtotal        numeric(12,2) := 0;
  v_line_subtotal   numeric(12,2);
  v_item            jsonb;
  v_items           jsonb;
  v_product_id      uuid;
  v_size            text;
  v_color           text;
  v_quantity        integer;
  v_product         public.products%rowtype;
  v_size_row        public.product_sizes%rowtype;
  v_sourcing        public.product_sourcing%rowtype;
  v_image_path      text;
  v_all_free_shipping boolean := true;
  v_shipping        numeric(10,2) := 0;
  v_shipping_mode   text := 'flat';
  v_base_shipping   numeric(10,2) := 50;
  v_free_threshold  numeric(12,2) := 1000;
  v_gov_fee         numeric(10,2);
  v_discount        numeric(10,2) := 0;
  v_coupon          public.coupons%rowtype;
  v_coupon_code     text := nullif(btrim(coalesce(p_coupon_code, '')), '');
  v_total           numeric(12,2);
begin
  -- ---------------- input validation ----------------
  if p_customer_name is null
     or char_length(btrim(p_customer_name)) < 2
     or char_length(p_customer_name) > 80 then
    raise exception 'INVALID_NAME';
  end if;

  if p_phone is null or p_phone !~ '^01[0125][0-9]{8}$' then
    raise exception 'INVALID_PHONE';
  end if;

  if p_governorate is null
     or char_length(btrim(p_governorate)) = 0
     or char_length(p_governorate) > 60 then
    raise exception 'INVALID_GOVERNORATE';
  end if;

  if p_city is null
     or char_length(btrim(p_city)) < 2
     or char_length(p_city) > 60 then
    raise exception 'INVALID_CITY';
  end if;

  if p_address is null
     or char_length(btrim(p_address)) < 5
     or char_length(p_address) > 300 then
    raise exception 'INVALID_ADDRESS';
  end if;

  if p_notes is not null and char_length(p_notes) > 500 then
    raise exception 'INVALID_NOTES';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'INVALID_ITEMS';
  end if;

  if jsonb_array_length(p_items) < 1 then
    raise exception 'EMPTY_CART';
  end if;

  if jsonb_array_length(p_items) > 20 then
    raise exception 'TOO_MANY_ITEMS';
  end if;

  select jsonb_agg(x order by (x->>'product_id'), (x->>'size'), (x->>'color'))
  into v_items
  from jsonb_array_elements(p_items) as x
  where jsonb_typeof(x) = 'object';

  if v_items is null then
    raise exception 'INVALID_ITEMS';
  end if;

  -- ---------------- create the order shell ----------------
  v_order_number := 'BT-' || lpad(nextval('public.order_number_seq')::text, 6, '0');

  insert into public.orders (
    order_number, customer_name, phone, governorate, city, address,
    notes, subtotal, total, status
  ) values (
    v_order_number,
    btrim(p_customer_name),
    btrim(p_phone),
    btrim(p_governorate),
    btrim(p_city),
    btrim(p_address),
    nullif(btrim(coalesce(p_notes, '')), ''),
    0, 0, 'pending'
  )
  returning id into v_order_id;

  -- ---------------- process items ----------------
  for v_item in select value from jsonb_array_elements(v_items) loop
    v_product_id := null;
    v_size := null;
    v_color := null;
    v_quantity := null;
    begin
      v_product_id := (v_item->>'product_id')::uuid;
      v_size := btrim(coalesce(v_item->>'size', ''));
      v_color := nullif(btrim(coalesce(v_item->>'color', '')), '');
      v_quantity := (v_item->>'quantity')::int;
    exception when others then
      raise exception 'INVALID_ITEM';
    end;

    if v_size is null or char_length(v_size) < 1 or char_length(v_size) > 10 then
      raise exception 'INVALID_ITEM';
    end if;

    if v_color is not null and char_length(v_color) > 40 then
      raise exception 'INVALID_COLOR';
    end if;

    if v_quantity is null or v_quantity < 1 or v_quantity > 10 then
      raise exception 'INVALID_QUANTITY';
    end if;

    select p.* into v_product
    from public.products p
    where p.id = v_product_id and p.is_active = true;

    if not found then
      raise exception 'PRODUCT_NOT_AVAILABLE';
    end if;

    if not coalesce(v_product.free_shipping, false) then
      v_all_free_shipping := false;
    end if;

    if v_color is not null then
      if not exists (
        select 1 from public.product_colors pc
        where pc.product_id = v_product_id
          and lower(btrim(pc.name)) = lower(v_color)
      ) then
        raise exception 'INVALID_COLOR';
      end if;
    end if;

    select s.* into v_size_row
    from public.product_sizes s
    where s.product_id = v_product_id and s.size = v_size
    for update;

    if not found then
      raise exception 'INVALID_SIZE';
    end if;

    if v_size_row.stock < v_quantity then
      raise exception 'OUT_OF_STOCK:%s|%s', v_product.name, v_size;
    end if;

    v_line_subtotal := round(v_product.price * v_quantity, 2);
    v_subtotal := v_subtotal + v_line_subtotal;

    select pi.storage_path into v_image_path
    from public.product_images pi
    where pi.product_id = v_product_id
    order by pi.sort_order asc, pi.created_at asc
    limit 1;

    -- sourcing snapshot (admin-only source table; not returned to anon)
    select * into v_sourcing
    from public.product_sourcing ps
    where ps.product_id = v_product_id;

    insert into public.order_items (
      order_id, product_id, product_name, product_slug,
      image_storage_path, size, color, quantity, unit_price, subtotal,
      cost_price, platform, supplier_url
    ) values (
      v_order_id, v_product_id, v_product.name, v_product.slug,
      v_image_path, v_size, v_color, v_quantity, v_product.price, v_line_subtotal,
      coalesce(v_sourcing.cost_price, 0), v_sourcing.platform, v_sourcing.supplier_url
    );

    update public.product_sizes
    set stock = stock - v_quantity
    where id = v_size_row.id;
  end loop;

  -- ---------------- shipping fee (admin settings; mirrors src/lib/shipping.ts) ----------------
  select lower(coalesce(nullif(btrim(value #>> '{}'), ''), 'flat'))
    into v_shipping_mode
  from public.settings
  where key = 'shipping_mode'
    and jsonb_typeof(value) = 'string';

  v_shipping_mode := coalesce(v_shipping_mode, 'flat');
  if v_shipping_mode not in ('flat', 'governorates', 'free') then
    v_shipping_mode := 'flat';
  end if;

  select (value #>> '{}')::numeric
    into v_base_shipping
  from public.settings
  where key = 'shipping_fee'
    and jsonb_typeof(value) in ('number', 'string')
    and (value #>> '{}') ~ '^[0-9]{1,7}(\.[0-9]{1,2})?$';

  v_base_shipping := coalesce(v_base_shipping, 50);

  select (value #>> '{}')::numeric
    into v_free_threshold
  from public.settings
  where key = 'free_shipping_threshold'
    and jsonb_typeof(value) in ('number', 'string')
    and (value #>> '{}') ~ '^[0-9]{1,8}(\.[0-9]{1,2})?$';

  v_free_threshold := coalesce(v_free_threshold, 1000);

  if v_all_free_shipping then
    v_shipping := 0;
  elsif v_shipping_mode = 'free' then
    v_shipping := 0;
  elsif v_free_threshold > 0 and v_subtotal >= v_free_threshold then
    v_shipping := 0;
  elsif v_shipping_mode = 'governorates' then
    select (g.value #>> '{}')::numeric
      into v_gov_fee
    from public.settings s
    cross join lateral jsonb_each(
      case when jsonb_typeof(s.value) = 'object' then s.value else '{}'::jsonb end
    ) as g(key, value)
    where s.key = 'governorate_fees'
      and g.key = btrim(p_governorate)
      and jsonb_typeof(g.value) in ('number', 'string')
      and (g.value #>> '{}') ~ '^[0-9]{1,7}(\.[0-9]{1,2})?$'
    limit 1;

    v_shipping := coalesce(v_gov_fee, v_base_shipping);
  else
    v_shipping := v_base_shipping;
  end if;

  -- ---------------- coupon (locked + counted atomically) ----------------
  if v_coupon_code is not null then
    select c.* into v_coupon
    from public.coupons c
    where upper(btrim(c.code)) = upper(v_coupon_code)
      and c.is_active = true
    for update;

    if not found then
      raise exception 'COUPON_INVALID';
    end if;

    if v_coupon.expires_at is not null and v_coupon.expires_at < now() then
      raise exception 'COUPON_EXPIRED';
    end if;

    if v_coupon.max_uses is not null and v_coupon.used_count >= v_coupon.max_uses then
      raise exception 'COUPON_EXHAUSTED';
    end if;

    if v_subtotal < v_coupon.min_subtotal then
      raise exception 'COUPON_MIN_SUBTOTAL:%s', v_coupon.min_subtotal;
    end if;

    if v_coupon.type = 'fixed' then
      v_discount := least(v_coupon.value, v_subtotal);
    else
      v_discount := round(v_subtotal * v_coupon.value / 100.0, 2);
    end if;

    v_coupon_code := v_coupon.code;

    update public.coupons
    set used_count = used_count + 1
    where id = v_coupon.id;
  end if;

  -- ---------------- finalize totals ----------------
  v_total := greatest(v_subtotal + v_shipping - v_discount, 0);

  update public.orders
  set subtotal = v_subtotal,
      shipping_fee = v_shipping,
      discount = v_discount,
      coupon_code = v_coupon_code,
      total = v_total
  where id = v_order_id;

  -- ---------------- response ----------------
  return jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_order_number,
    'subtotal', v_subtotal,
    'shipping_fee', v_shipping,
    'discount', v_discount,
    'total', v_total,
    'items', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'name', i.product_name,
            'size', i.size,
            'color', i.color,
            'quantity', i.quantity,
            'unit_price', i.unit_price,
            'subtotal', i.subtotal
          ) order by i.created_at
        ),
        '[]'::jsonb
      )
      from public.order_items i
      where i.order_id = v_order_id
    )
  );
end;
$$;

revoke all on function public.create_order(text, text, text, text, text, text, jsonb, text) from public;
grant execute on function public.create_order(text, text, text, text, text, text, jsonb, text) to anon, authenticated;

-- ------------------------------------------------------------
-- 4) admin_dashboard_stats — profit excludes shipping fees
-- ------------------------------------------------------------
create or replace function public.admin_dashboard_stats()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_sales           numeric(12,2);
  v_product_revenue numeric(12,2);
  v_cost            numeric(12,2);
begin
  if coalesce(auth.role(), '') <> 'authenticated' then
    raise exception 'UNAUTHORIZED';
  end if;

  -- Total cash collected from orders (including shipping fees).
  select coalesce(sum(o.total), 0) into v_sales
  from public.orders o
  where o.status <> 'cancelled';

  -- Product revenue only (excluding shipping fees, net of coupons).
  -- Shipping money is not profit, so it is excluded from total_profit.
  select coalesce(sum(greatest(o.subtotal - coalesce(o.discount, 0), 0)), 0)
    into v_product_revenue
  from public.orders o
  where o.status <> 'cancelled';

  select coalesce(sum(oi.cost_price * oi.quantity), 0) into v_cost
  from public.order_items oi
  join public.orders o on o.id = oi.order_id
  where o.status <> 'cancelled';

  return jsonb_build_object(
    'total_orders',     (select count(*) from public.orders),
    'pending_orders',   (select count(*) from public.orders where status = 'pending'),
    'confirmed_orders', (select count(*) from public.orders where status = 'confirmed'),
    'preparing_orders', (select count(*) from public.orders where status = 'preparing'),
    'shipped_orders',   (select count(*) from public.orders where status = 'shipped'),
    'delivered_orders', (select count(*) from public.orders where status = 'delivered'),
    'cancelled_orders', (select count(*) from public.orders where status = 'cancelled'),
    'total_sales',      v_sales,
    'total_cost',       v_cost,
    'total_profit',     v_product_revenue - v_cost,
    'recent_orders', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', r.id,
            'order_number', r.order_number,
            'customer_name', r.customer_name,
            'total', r.total,
            'status', r.status,
            'created_at', r.created_at
          ) order by r.created_at desc
        ),
        '[]'::jsonb
      )
      from (
        select id, order_number, customer_name, total, status, created_at
        from public.orders
        order by created_at desc
        limit 8
      ) r
    ),
    'sales_last_7_days', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object('day', s.day, 'total', s.total)
          order by s.day
        ),
        '[]'::jsonb
      )
      from (
        select gs::date as day,
               coalesce((
                 select sum(o.total)
                 from public.orders o
                 where o.created_at >= gs::date
                   and o.created_at < gs::date + interval '1 day'
                   and o.status <> 'cancelled'
               ), 0) as total
        from generate_series(
          current_date - 6,
          current_date,
          interval '1 day'
        ) gs
      ) s
    )
  );
end;
$$;

revoke all on function public.admin_dashboard_stats() from public;
grant execute on function public.admin_dashboard_stats() to authenticated;

-- ============================================================
-- SOURCE: 20261222120000_bitora_product_offers.sql
-- ============================================================

-- ============================================================
-- bitora — 16_product_offers.sql
--
-- Admin-controlled offers per product:
-- 1) quantity_tiers (jsonb array of {quantity, totalPrice}):
--    "buy N pieces for X". Mirrored in src/lib/offers.ts
--    (productOfferPrice) and applied in getCartQuoteAction.
-- 2) bundle_product_id + bundle_price: complementary product
--    offer ("buy both together for X"). When both products are in
--    the cart, the engine picks the pairing that gives the lowest
--    total (mirrored in src/lib/offers.ts priceCartItems).
-- 3) product_offer_price() helper + create_order() updated so the
--    authoritative order total uses the SAME offer pricing as the
--    cart/checkout quote.
--
-- FULLY IDEMPOTENT: safe to run repeatedly. Run AFTER sql/15.
-- ============================================================

-- ------------------------------------------------------------
-- 1) products: offer columns
-- ------------------------------------------------------------
alter table public.products
  add column if not exists quantity_tiers jsonb not null default '[]'::jsonb,
  add column if not exists bundle_product_id uuid,
  add column if not exists bundle_price numeric(12,2);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'products_quantity_tiers_array_check'
  ) then
    alter table public.products
      add constraint products_quantity_tiers_array_check
      check (jsonb_typeof(quantity_tiers) = 'array');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'products_bundle_price_check'
  ) then
    alter table public.products
      add constraint products_bundle_price_check
      check (bundle_price is null or bundle_price > 0);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'products_bundle_product_fkey'
  ) then
    alter table public.products
      add constraint products_bundle_product_fkey
      foreign key (bundle_product_id) references public.products(id)
      on delete set null;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'products_bundle_not_self_check'
  ) then
    alter table public.products
      add constraint products_bundle_not_self_check
      check (bundle_product_id is null or bundle_product_id <> id);
  end if;
end;
$$;

-- ------------------------------------------------------------
-- 2) product_offer_price — best price for N units using tiers
--    (unbounded knapsack; mirrors productOfferPrice in offers.ts)
-- ------------------------------------------------------------
create or replace function public.product_offer_price(
  p_unit_price numeric,
  p_quantity   integer,
  p_tiers      jsonb
)
returns numeric
language plpgsql
immutable
set search_path = pg_catalog, public
as $$
declare
  v_unit       numeric(12,2) := round(greatest(coalesce(p_unit_price, 0), 0), 2);
  v_qty        integer := greatest(coalesce(p_quantity, 0), 0);
  v_dp         numeric[];
  v_n          integer;
  v_i          integer;
  v_best       numeric;
  v_candidate  numeric;
  v_element    jsonb;
  v_q_raw      text;
  v_p_raw      text;
  v_q          integer;
  v_p          numeric;
  v_idx        integer;
  v_tier_qty   integer[] := '{}';
  v_tier_price numeric[] := '{}';
begin
  if v_qty = 0 or v_unit = 0 then
    return 0;
  end if;

  if p_tiers is not null and jsonb_typeof(p_tiers) = 'array' then
    for v_element in select value from jsonb_array_elements(p_tiers) loop
      if jsonb_typeof(v_element) <> 'object' then
        continue;
      end if;
      v_q_raw := btrim(coalesce(v_element->>'quantity', ''));
      v_p_raw := btrim(coalesce(v_element->>'totalPrice', v_element->>'total_price', ''));
      if v_q_raw !~ '^[0-9]+$' or v_p_raw !~ '^[0-9]+(\.[0-9]+)?$' then
        continue;
      end if;
      v_q := v_q_raw::integer;
      v_p := round(v_p_raw::numeric, 2);
      if v_q < 2 or v_q > 10 or v_p <= 0 then
        continue;
      end if;
      v_idx := array_position(v_tier_qty, v_q);
      if v_idx is null then
        v_tier_qty := array_append(v_tier_qty, v_q);
        v_tier_price := array_append(v_tier_price, v_p);
      else
        v_tier_price[v_idx] := v_p;
      end if;
    end loop;
  end if;

  v_dp := array_fill(0::numeric, array[v_qty + 1], array[0]);
  v_dp[0] := 0;
  for v_n in 1..v_qty loop
    v_best := round(v_dp[v_n - 1] + v_unit, 2);
    for v_i in 1..coalesce(array_length(v_tier_qty, 1), 0) loop
      if v_tier_qty[v_i] <= v_n then
        v_candidate := round(v_dp[v_n - v_tier_qty[v_i]] + v_tier_price[v_i], 2);
        if v_candidate < v_best then
          v_best := v_candidate;
        end if;
      end if;
    end loop;
    v_dp[v_n] := v_best;
  end loop;

  return round(v_dp[v_qty], 2);
end;
$$;

-- ------------------------------------------------------------
-- 3) create_order — offer-aware authoritative pricing
--    (same signature/validation as sql/15; only pricing changed)
-- ------------------------------------------------------------
create or replace function public.create_order(
  p_customer_name text,
  p_phone         text,
  p_governorate   text,
  p_city          text,
  p_address       text,
  p_notes         text,
  p_items         jsonb,
  p_coupon_code   text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_order_id          uuid;
  v_order_number      text;
  v_subtotal          numeric(12,2) := 0;
  v_item              jsonb;
  v_items             jsonb;
  v_item_count        integer;
  v_product_id        uuid;
  v_size              text;
  v_color             text;
  v_quantity          integer;
  v_product           public.products%rowtype;
  v_size_row          public.product_sizes%rowtype;
  v_sourcing          public.product_sourcing%rowtype;
  v_image_path        text;
  v_all_free_shipping boolean := true;
  v_shipping          numeric(10,2) := 0;
  v_shipping_mode     text := 'flat';
  v_base_shipping     numeric(10,2) := 50;
  v_free_threshold    numeric(12,2) := 1000;
  v_gov_fee           numeric(10,2);
  v_discount          numeric(12,2) := 0;
  v_coupon            public.coupons%rowtype;
  v_coupon_code       text := nullif(btrim(coalesce(p_coupon_code, '')), '');
  v_total             numeric(12,2);
  v_response_items    jsonb := '[]'::jsonb;

  -- validated lines (1-based, sorted by product_id/size/color)
  v_l_pid             uuid[] := '{}';
  v_l_slug            text[] := '{}';
  v_l_name            text[] := '{}';
  v_l_size            text[] := '{}';
  v_l_color           text[] := '{}';
  v_l_qty             integer[] := '{}';
  v_l_unit            numeric(12,2)[] := '{}';
  v_l_regular         numeric(12,2)[] := '{}';
  v_l_subtotal        numeric(12,2)[] := '{}';
  v_l_image           text[] := '{}';
  v_l_cost            numeric(12,2)[] := '{}';
  v_l_platform        text[] := '{}';
  v_l_supplier_url    text[] := '{}';

  -- product states aggregated across lines (1-based, sorted by product id)
  v_s_count           integer := 0;
  v_s_pid             uuid[] := '{}';
  v_s_unit            numeric(12,2)[] := '{}';
  v_s_remaining       integer[] := '{}';
  v_s_regular         numeric(12,2)[] := '{}';
  v_s_tiers           jsonb[] := '{}';
  v_s_bundle_pid      uuid[] := '{}';
  v_s_bundle_price    numeric(12,2)[] := '{}';
  v_s_bundle_share    numeric(12,2)[] := '{}';
  v_s_charge          numeric(12,2)[] := '{}';

  v_idx               integer;
  v_i                 integer;
  v_j                 integer;
  v_k                 integer;
  v_s_idx             integer;
  v_partner_idx       integer;
  v_max_pairs         integer;
  v_best_pairs        integer;
  v_price_without     numeric(12,2);
  v_best_cost         numeric(12,2);
  v_cost_with         numeric(12,2);
  v_pair_cost         numeric(12,2);
  v_unit_sum          numeric(12,2);
  v_share_a           numeric(12,2);
  v_allocated         numeric(12,2);
  v_adjusted          numeric(12,2);
  v_is_last           boolean;
  v_line_count        integer;
  v_seen              integer;
  v_effective_unit    numeric(12,2);

  -- insertion-sort swaps
  v_swap_pid          uuid;
  v_swap_unit         numeric(12,2);
  v_swap_remaining    integer;
  v_swap_regular      numeric(12,2);
  v_swap_tiers        jsonb;
  v_swap_bundle_pid   uuid;
  v_swap_bundle_price numeric(12,2);
  v_swap_bundle_share numeric(12,2);
  v_swap_charge       numeric(12,2);
begin
  -- ---------------- input validation ----------------
  if p_customer_name is null
     or char_length(btrim(p_customer_name)) < 2
     or char_length(p_customer_name) > 80 then
    raise exception 'INVALID_NAME';
  end if;

  if p_phone is null or p_phone !~ '^01[0125][0-9]{8}$' then
    raise exception 'INVALID_PHONE';
  end if;

  if p_governorate is null
     or char_length(btrim(p_governorate)) = 0
     or char_length(p_governorate) > 60 then
    raise exception 'INVALID_GOVERNORATE';
  end if;

  if p_city is null
     or char_length(btrim(p_city)) < 2
     or char_length(p_city) > 60 then
    raise exception 'INVALID_CITY';
  end if;

  if p_address is null
     or char_length(btrim(p_address)) < 5
     or char_length(p_address) > 300 then
    raise exception 'INVALID_ADDRESS';
  end if;

  if p_notes is not null and char_length(p_notes) > 500 then
    raise exception 'INVALID_NOTES';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'INVALID_ITEMS';
  end if;

  if jsonb_array_length(p_items) < 1 then
    raise exception 'EMPTY_CART';
  end if;

  if jsonb_array_length(p_items) > 20 then
    raise exception 'TOO_MANY_ITEMS';
  end if;

  select jsonb_agg(x order by (x->>'product_id'), (x->>'size'), (x->>'color'))
  into v_items
  from jsonb_array_elements(p_items) as x
  where jsonb_typeof(x) = 'object';

  if v_items is null then
    raise exception 'INVALID_ITEMS';
  end if;

  -- ---------------- create the order shell ----------------
  v_order_number := 'BT-' || lpad(nextval('public.order_number_seq')::text, 6, '0');

  insert into public.orders (
    order_number, customer_name, phone, governorate, city, address,
    notes, subtotal, total, status
  ) values (
    v_order_number,
    btrim(p_customer_name),
    btrim(p_phone),
    btrim(p_governorate),
    btrim(p_city),
    btrim(p_address),
    nullif(btrim(coalesce(p_notes, '')), ''),
    0, 0, 'pending'
  )
  returning id into v_order_id;

  -- ---------------- validate + collect lines ----------------
  v_item_count := jsonb_array_length(v_items);

  for v_idx in 0..v_item_count - 1 loop
    v_item := v_items->v_idx;
    v_product_id := null;
    v_size := null;
    v_color := null;
    v_quantity := null;
    begin
      v_product_id := (v_item->>'product_id')::uuid;
      v_size := btrim(coalesce(v_item->>'size', ''));
      v_color := nullif(btrim(coalesce(v_item->>'color', '')), '');
      v_quantity := (v_item->>'quantity')::int;
    exception when others then
      raise exception 'INVALID_ITEM';
    end;

    if v_size is null or char_length(v_size) < 1 or char_length(v_size) > 10 then
      raise exception 'INVALID_ITEM';
    end if;

    if v_color is not null and char_length(v_color) > 40 then
      raise exception 'INVALID_COLOR';
    end if;

    if v_quantity is null or v_quantity < 1 or v_quantity > 10 then
      raise exception 'INVALID_QUANTITY';
    end if;

    select p.* into v_product
    from public.products p
    where p.id = v_product_id and p.is_active = true;

    if not found then
      raise exception 'PRODUCT_NOT_AVAILABLE';
    end if;

    if not coalesce(v_product.free_shipping, false) then
      v_all_free_shipping := false;
    end if;

    if v_color is not null then
      if not exists (
        select 1 from public.product_colors pc
        where pc.product_id = v_product_id
          and lower(btrim(pc.name)) = lower(v_color)
      ) then
        raise exception 'INVALID_COLOR';
      end if;
    end if;

    select s.* into v_size_row
    from public.product_sizes s
    where s.product_id = v_product_id and s.size = v_size
    for update;

    if not found then
      raise exception 'INVALID_SIZE';
    end if;

    if v_size_row.stock < v_quantity then
      raise exception 'OUT_OF_STOCK:%s|%s', v_product.name, v_size;
    end if;

    update public.product_sizes
    set stock = stock - v_quantity
    where id = v_size_row.id;

    select pi.storage_path into v_image_path
    from public.product_images pi
    where pi.product_id = v_product_id
    order by pi.sort_order asc, pi.created_at asc
    limit 1;

    select * into v_sourcing
    from public.product_sourcing ps
    where ps.product_id = v_product_id;

    v_l_pid := array_append(v_l_pid, v_product_id);
    v_l_slug := array_append(v_l_slug, v_product.slug);
    v_l_name := array_append(v_l_name, v_product.name);
    v_l_size := array_append(v_l_size, v_size);
    v_l_color := array_append(v_l_color, v_color);
    v_l_qty := array_append(v_l_qty, v_quantity);
    v_l_unit := array_append(v_l_unit, round(v_product.price, 2));
    v_l_regular := array_append(
      v_l_regular,
      round(v_product.price * v_quantity, 2)
    );
    v_l_subtotal := array_append(
      v_l_subtotal,
      round(v_product.price * v_quantity, 2)
    );
    v_l_image := array_append(v_l_image, v_image_path);
    v_l_cost := array_append(v_l_cost, coalesce(v_sourcing.cost_price, 0));
    v_l_platform := array_append(v_l_platform, v_sourcing.platform);
    v_l_supplier_url := array_append(v_l_supplier_url, v_sourcing.supplier_url);

    v_s_idx := null;
    for v_j in 1..v_s_count loop
      if v_s_pid[v_j] = v_product_id then
        v_s_idx := v_j;
        exit;
      end if;
    end loop;

    if v_s_idx is null then
      v_s_count := v_s_count + 1;
      v_s_pid := array_append(v_s_pid, v_product_id);
      v_s_unit := array_append(v_s_unit, round(v_product.price, 2));
      v_s_remaining := array_append(v_s_remaining, v_quantity);
      v_s_regular := array_append(
        v_s_regular,
        round(v_product.price * v_quantity, 2)
      );
      v_s_tiers := array_append(
        v_s_tiers,
        case
          when jsonb_typeof(v_product.quantity_tiers) = 'array'
            then v_product.quantity_tiers
          else '[]'::jsonb
        end
      );
      if v_product.bundle_product_id is not null
         and v_product.bundle_product_id <> v_product.id then
        v_s_bundle_pid := array_append(v_s_bundle_pid, v_product.bundle_product_id);
      else
        v_s_bundle_pid := array_append(v_s_bundle_pid, null::uuid);
      end if;
      if v_product.bundle_price is not null
         and v_product.bundle_price > 0 then
        v_s_bundle_price := array_append(
          v_s_bundle_price,
          round(v_product.bundle_price, 2)
        );
      else
        v_s_bundle_price := array_append(
          v_s_bundle_price,
          null::numeric(12,2)
        );
      end if;
      v_s_bundle_share := array_append(v_s_bundle_share, 0::numeric(12,2));
      v_s_charge := array_append(v_s_charge, null::numeric(12,2));
    else
      v_s_remaining[v_s_idx] := v_s_remaining[v_s_idx] + v_quantity;
      v_s_regular[v_s_idx] := round(
        v_s_regular[v_s_idx] + round(v_product.price * v_quantity, 2),
        2
      );
    end if;
  end loop;

  -- ---------------- sort states by product id (mirrors JS engine) ----------------
  for v_i in 2..v_s_count loop
    v_j := v_i;
    while v_j > 1 and v_s_pid[v_j] < v_s_pid[v_j - 1] loop
      v_swap_pid := v_s_pid[v_j - 1];
      v_s_pid[v_j - 1] := v_s_pid[v_j];
      v_s_pid[v_j] := v_swap_pid;

      v_swap_unit := v_s_unit[v_j - 1];
      v_s_unit[v_j - 1] := v_s_unit[v_j];
      v_s_unit[v_j] := v_swap_unit;

      v_swap_remaining := v_s_remaining[v_j - 1];
      v_s_remaining[v_j - 1] := v_s_remaining[v_j];
      v_s_remaining[v_j] := v_swap_remaining;

      v_swap_regular := v_s_regular[v_j - 1];
      v_s_regular[v_j - 1] := v_s_regular[v_j];
      v_s_regular[v_j] := v_swap_regular;

      v_swap_tiers := v_s_tiers[v_j - 1];
      v_s_tiers[v_j - 1] := v_s_tiers[v_j];
      v_s_tiers[v_j] := v_swap_tiers;

      v_swap_bundle_pid := v_s_bundle_pid[v_j - 1];
      v_s_bundle_pid[v_j - 1] := v_s_bundle_pid[v_j];
      v_s_bundle_pid[v_j] := v_swap_bundle_pid;

      v_swap_bundle_price := v_s_bundle_price[v_j - 1];
      v_s_bundle_price[v_j - 1] := v_s_bundle_price[v_j];
      v_s_bundle_price[v_j] := v_swap_bundle_price;

      v_swap_bundle_share := v_s_bundle_share[v_j - 1];
      v_s_bundle_share[v_j - 1] := v_s_bundle_share[v_j];
      v_s_bundle_share[v_j] := v_swap_bundle_share;

      v_swap_charge := v_s_charge[v_j - 1];
      v_s_charge[v_j - 1] := v_s_charge[v_j];
      v_s_charge[v_j] := v_swap_charge;

      v_j := v_j - 1;
    end loop;
  end loop;

  -- ---------------- apply complementary pair bundles ----------------
  for v_i in 1..v_s_count loop
    if v_s_bundle_pid[v_i] is null or v_s_bundle_price[v_i] is null then
      continue;
    end if;

    v_partner_idx := null;
    for v_j in 1..v_s_count loop
      if v_s_pid[v_j] = v_s_bundle_pid[v_i] then
        v_partner_idx := v_j;
        exit;
      end if;
    end loop;

    if v_partner_idx is null or v_partner_idx = v_i then
      continue;
    end if;

    v_max_pairs := least(v_s_remaining[v_i], v_s_remaining[v_partner_idx]);
    if v_max_pairs <= 0 then
      continue;
    end if;

    v_price_without := round(
      public.product_offer_price(
        v_s_unit[v_i], v_s_remaining[v_i], v_s_tiers[v_i]
      ) +
      public.product_offer_price(
        v_s_unit[v_partner_idx],
        v_s_remaining[v_partner_idx],
        v_s_tiers[v_partner_idx]
      ),
      2
    );
    v_best_cost := v_price_without;
    v_best_pairs := 0;

    for v_k in 1..v_max_pairs loop
      v_cost_with := round(
        public.product_offer_price(
          v_s_unit[v_i], v_s_remaining[v_i] - v_k, v_s_tiers[v_i]
        ) +
        public.product_offer_price(
          v_s_unit[v_partner_idx],
          v_s_remaining[v_partner_idx] - v_k,
          v_s_tiers[v_partner_idx]
        ) +
        round(v_k * v_s_bundle_price[v_i], 2),
        2
      );
      -- Strictly better only — ties keep fewer applied pairs (mirrors JS).
      if v_cost_with < v_best_cost then
        v_best_cost := v_cost_with;
        v_best_pairs := v_k;
      end if;
    end loop;

    if v_best_pairs > 0 then
      v_s_remaining[v_i] := v_s_remaining[v_i] - v_best_pairs;
      v_s_remaining[v_partner_idx] :=
        v_s_remaining[v_partner_idx] - v_best_pairs;

      v_pair_cost := round(v_best_pairs * v_s_bundle_price[v_i], 2);
      v_unit_sum := v_s_unit[v_i] + v_s_unit[v_partner_idx];

      if v_unit_sum > 0 then
        v_share_a := round((v_pair_cost * v_s_unit[v_i]) / v_unit_sum, 2);
      else
        v_share_a := round(v_pair_cost / 2, 2);
      end if;

      v_s_bundle_share[v_i] := round(
        v_s_bundle_share[v_i] + v_share_a,
        2
      );
      v_s_bundle_share[v_partner_idx] := round(
        v_s_bundle_share[v_partner_idx] + (v_pair_cost - v_share_a),
        2
      );
    end if;
  end loop;

  -- ---------------- final product charge ----------------
  for v_i in 1..v_s_count loop
    v_s_charge[v_i] := round(
      public.product_offer_price(
        v_s_unit[v_i], v_s_remaining[v_i], v_s_tiers[v_i]
      ) + v_s_bundle_share[v_i],
      2
    );
  end loop;

  -- ---------------- distribute product charge across its lines ----------------
  for v_i in 1..v_s_count loop
    v_line_count := 0;
    for v_idx in 1..v_item_count loop
      if v_l_pid[v_idx] = v_s_pid[v_i] then
        v_line_count := v_line_count + 1;
      end if;
    end loop;

    v_allocated := 0;
    v_seen := 0;
    for v_idx in 1..v_item_count loop
      if v_l_pid[v_idx] <> v_s_pid[v_i] then
        continue;
      end if;
      v_seen := v_seen + 1;
      v_is_last := (v_seen = v_line_count);

      if v_is_last then
        v_adjusted := round(v_s_charge[v_i] - v_allocated, 2);
      elsif v_s_regular[v_i] > 0 then
        v_adjusted := round(
          (v_s_charge[v_i] * v_l_regular[v_idx]) / v_s_regular[v_i],
          2
        );
      else
        v_adjusted := 0;
      end if;

      if v_adjusted < 0 then
        v_adjusted := 0;
      end if;
      v_allocated := round(v_allocated + v_adjusted, 2);
      v_l_subtotal[v_idx] := v_adjusted;
    end loop;
  end loop;

  -- ---------------- insert order items + accumulate subtotal ----------------
  v_subtotal := 0;
  for v_idx in 1..v_item_count loop
    v_subtotal := round(v_subtotal + v_l_subtotal[v_idx], 2);
    if v_l_qty[v_idx] > 0 then
      v_effective_unit := round(v_l_subtotal[v_idx] / v_l_qty[v_idx], 2);
    else
      v_effective_unit := v_l_unit[v_idx];
    end if;

    insert into public.order_items (
      order_id, product_id, product_name, product_slug,
      image_storage_path, size, color, quantity, unit_price, subtotal,
      cost_price, platform, supplier_url
    ) values (
      v_order_id, v_l_pid[v_idx], v_l_name[v_idx], v_l_slug[v_idx],
      v_l_image[v_idx], v_l_size[v_idx], v_l_color[v_idx],
      v_l_qty[v_idx], v_effective_unit, v_l_subtotal[v_idx],
      v_l_cost[v_idx], v_l_platform[v_idx], v_l_supplier_url[v_idx]
    );

    v_response_items := v_response_items || jsonb_build_array(
      jsonb_build_object(
        'name', v_l_name[v_idx],
        'size', v_l_size[v_idx],
        'color', v_l_color[v_idx],
        'quantity', v_l_qty[v_idx],
        'unit_price', v_effective_unit,
        'subtotal', v_l_subtotal[v_idx]
      )
    );
  end loop;

  -- ---------------- shipping fee (admin settings; mirrors src/lib/shipping.ts) ----------------
  select lower(coalesce(nullif(btrim(value #>> '{}'), ''), 'flat'))
    into v_shipping_mode
  from public.settings
  where key = 'shipping_mode'
    and jsonb_typeof(value) = 'string';

  v_shipping_mode := coalesce(v_shipping_mode, 'flat');
  if v_shipping_mode not in ('flat', 'governorates', 'free') then
    v_shipping_mode := 'flat';
  end if;

  select (value #>> '{}')::numeric
    into v_base_shipping
  from public.settings
  where key = 'shipping_fee'
    and jsonb_typeof(value) in ('number', 'string')
    and (value #>> '{}') ~ '^[0-9]{1,7}(\.[0-9]{1,2})?$';

  v_base_shipping := coalesce(v_base_shipping, 50);

  select (value #>> '{}')::numeric
    into v_free_threshold
  from public.settings
  where key = 'free_shipping_threshold'
    and jsonb_typeof(value) in ('number', 'string')
    and (value #>> '{}') ~ '^[0-9]{1,8}(\.[0-9]{1,2})?$';

  v_free_threshold := coalesce(v_free_threshold, 1000);

  if v_all_free_shipping then
    v_shipping := 0;
  elsif v_shipping_mode = 'free' then
    v_shipping := 0;
  elsif v_free_threshold > 0 and v_subtotal >= v_free_threshold then
    v_shipping := 0;
  elsif v_shipping_mode = 'governorates' then
    select (g.value #>> '{}')::numeric
      into v_gov_fee
    from public.settings s
    cross join lateral jsonb_each(
      case when jsonb_typeof(s.value) = 'object' then s.value else '{}'::jsonb end
    ) as g(key, value)
    where s.key = 'governorate_fees'
      and g.key = btrim(p_governorate)
      and jsonb_typeof(g.value) in ('number', 'string')
      and (g.value #>> '{}') ~ '^[0-9]{1,7}(\.[0-9]{1,2})?$'
    limit 1;

    v_shipping := coalesce(v_gov_fee, v_base_shipping);
  else
    v_shipping := v_base_shipping;
  end if;

  -- ---------------- coupon (locked + counted atomically) ----------------
  if v_coupon_code is not null then
    select c.* into v_coupon
    from public.coupons c
    where upper(btrim(c.code)) = upper(v_coupon_code)
      and c.is_active = true
    for update;

    if not found then
      raise exception 'COUPON_INVALID';
    end if;

    if v_coupon.expires_at is not null and v_coupon.expires_at < now() then
      raise exception 'COUPON_EXPIRED';
    end if;

    if v_coupon.max_uses is not null and v_coupon.used_count >= v_coupon.max_uses then
      raise exception 'COUPON_EXHAUSTED';
    end if;

    if v_subtotal < v_coupon.min_subtotal then
      raise exception 'COUPON_MIN_SUBTOTAL:%s', v_coupon.min_subtotal;
    end if;

    if v_coupon.type = 'fixed' then
      v_discount := least(v_coupon.value, v_subtotal);
    else
      v_discount := round(v_subtotal * v_coupon.value / 100.0, 2);
    end if;

    v_coupon_code := v_coupon.code;

    update public.coupons
    set used_count = used_count + 1
    where id = v_coupon.id;
  end if;

  -- ---------------- finalize totals ----------------
  v_total := greatest(v_subtotal + v_shipping - v_discount, 0);

  update public.orders
  set subtotal = v_subtotal,
      shipping_fee = v_shipping,
      discount = v_discount,
      coupon_code = v_coupon_code,
      total = v_total
  where id = v_order_id;

  -- ---------------- response ----------------
  return jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_order_number,
    'subtotal', v_subtotal,
    'shipping_fee', v_shipping,
    'discount', v_discount,
    'total', v_total,
    'items', v_response_items
  );
end;
$$;

revoke all on function public.create_order(text, text, text, text, text, text, jsonb, text) from public;
grant execute on function public.create_order(text, text, text, text, text, text, jsonb, text) to anon, authenticated;

revoke all on function public.product_offer_price(numeric, integer, jsonb) from public;
grant execute on function public.product_offer_price(numeric, integer, jsonb) to anon, authenticated;

-- ============================================================
-- SOURCE: 20261222130000_bitora_checkout_alternate_phone.sql
-- ============================================================

-- ============================================================
-- bitora — 17_checkout_alternate_phone.sql
--
-- Adds optional alternate phone (رقم الهاتف البديل) to checkout/orders:
-- 1) orders.alternate_phone (nullable, validated Egyptian mobile).
-- 2) create_order() accepts p_alternate_phone (default null), validates
--    and stores it. The legacy 8-arg function is dropped so every RPC
--    call resolves to the new 9-arg function. Offer/price calculations
--    are unchanged from sql/16.
--
-- FULLY IDEMPOTENT: safe to run repeatedly. Run AFTER sql/16.
-- ============================================================

-- ------------------------------------------------------------
-- 1) products: offer columns
-- ------------------------------------------------------------
alter table public.products
  add column if not exists quantity_tiers jsonb not null default '[]'::jsonb,
  add column if not exists bundle_product_id uuid,
  add column if not exists bundle_price numeric(12,2);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'products_quantity_tiers_array_check'
  ) then
    alter table public.products
      add constraint products_quantity_tiers_array_check
      check (jsonb_typeof(quantity_tiers) = 'array');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'products_bundle_price_check'
  ) then
    alter table public.products
      add constraint products_bundle_price_check
      check (bundle_price is null or bundle_price > 0);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'products_bundle_product_fkey'
  ) then
    alter table public.products
      add constraint products_bundle_product_fkey
      foreign key (bundle_product_id) references public.products(id)
      on delete set null;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'products_bundle_not_self_check'
  ) then
    alter table public.products
      add constraint products_bundle_not_self_check
      check (bundle_product_id is null or bundle_product_id <> id);
  end if;
end;
$$;

-- ------------------------------------------------------------
-- 2) product_offer_price — best price for N units using tiers
--    (unbounded knapsack; mirrors productOfferPrice in offers.ts)
-- ------------------------------------------------------------
create or replace function public.product_offer_price(
  p_unit_price numeric,
  p_quantity   integer,
  p_tiers      jsonb
)
returns numeric
language plpgsql
immutable
set search_path = pg_catalog, public
as $$
declare
  v_unit       numeric(12,2) := round(greatest(coalesce(p_unit_price, 0), 0), 2);
  v_qty        integer := greatest(coalesce(p_quantity, 0), 0);
  v_dp         numeric[];
  v_n          integer;
  v_i          integer;
  v_best       numeric;
  v_candidate  numeric;
  v_element    jsonb;
  v_q_raw      text;
  v_p_raw      text;
  v_q          integer;
  v_p          numeric;
  v_idx        integer;
  v_tier_qty   integer[] := '{}';
  v_tier_price numeric[] := '{}';
begin
  if v_qty = 0 or v_unit = 0 then
    return 0;
  end if;

  if p_tiers is not null and jsonb_typeof(p_tiers) = 'array' then
    for v_element in select value from jsonb_array_elements(p_tiers) loop
      if jsonb_typeof(v_element) <> 'object' then
        continue;
      end if;
      v_q_raw := btrim(coalesce(v_element->>'quantity', ''));
      v_p_raw := btrim(coalesce(v_element->>'totalPrice', v_element->>'total_price', ''));
      if v_q_raw !~ '^[0-9]+$' or v_p_raw !~ '^[0-9]+(\.[0-9]+)?$' then
        continue;
      end if;
      v_q := v_q_raw::integer;
      v_p := round(v_p_raw::numeric, 2);
      if v_q < 2 or v_q > 10 or v_p <= 0 then
        continue;
      end if;
      v_idx := array_position(v_tier_qty, v_q);
      if v_idx is null then
        v_tier_qty := array_append(v_tier_qty, v_q);
        v_tier_price := array_append(v_tier_price, v_p);
      else
        v_tier_price[v_idx] := v_p;
      end if;
    end loop;
  end if;

  v_dp := array_fill(0::numeric, array[v_qty + 1], array[0]);
  v_dp[0] := 0;
  for v_n in 1..v_qty loop
    v_best := round(v_dp[v_n - 1] + v_unit, 2);
    for v_i in 1..coalesce(array_length(v_tier_qty, 1), 0) loop
      if v_tier_qty[v_i] <= v_n then
        v_candidate := round(v_dp[v_n - v_tier_qty[v_i]] + v_tier_price[v_i], 2);
        if v_candidate < v_best then
          v_best := v_candidate;
        end if;
      end if;
    end loop;
    v_dp[v_n] := v_best;
  end loop;

  return round(v_dp[v_qty], 2);
end;
$$;

-- ------------------------------------------------------------
-- 3) orders.alternate_phone + offer-aware create_order
-- ------------------------------------------------------------
alter table public.orders
  add column if not exists alternate_phone text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'orders_alternate_phone_check'
  ) then
    alter table public.orders
      add constraint orders_alternate_phone_check
      check (
        alternate_phone is null
        or alternate_phone ~ '^01[0125][0-9]{8}$'
      );
  end if;
end;
$$;

-- The parameter list changes, so drop the legacy 8-arg overload first.
-- The new function keeps p_alternate_phone nullable for older callers.
drop function if exists public.create_order(text, text, text, text, text, text, jsonb, text);

create or replace function public.create_order(
  p_customer_name text,
  p_phone         text,
  p_governorate   text,
  p_city          text,
  p_address       text,
  p_notes         text,
  p_items         jsonb,
  p_coupon_code   text default null,
  p_alternate_phone text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_order_id          uuid;
  v_order_number      text;
  v_subtotal          numeric(12,2) := 0;
  v_item              jsonb;
  v_items             jsonb;
  v_item_count        integer;
  v_product_id        uuid;
  v_size              text;
  v_color             text;
  v_quantity          integer;
  v_product           public.products%rowtype;
  v_size_row          public.product_sizes%rowtype;
  v_sourcing          public.product_sourcing%rowtype;
  v_image_path        text;
  v_all_free_shipping boolean := true;
  v_shipping          numeric(10,2) := 0;
  v_shipping_mode     text := 'flat';
  v_base_shipping     numeric(10,2) := 50;
  v_free_threshold    numeric(12,2) := 1000;
  v_gov_fee           numeric(10,2);
  v_discount          numeric(12,2) := 0;
  v_coupon            public.coupons%rowtype;
  v_coupon_code       text := nullif(btrim(coalesce(p_coupon_code, '')), '');
  v_alternate_phone   text := nullif(btrim(coalesce(p_alternate_phone, '')), '');
  v_total             numeric(12,2);
  v_response_items    jsonb := '[]'::jsonb;

  -- validated lines (1-based, sorted by product_id/size/color)
  v_l_pid             uuid[] := '{}';
  v_l_slug            text[] := '{}';
  v_l_name            text[] := '{}';
  v_l_size            text[] := '{}';
  v_l_color           text[] := '{}';
  v_l_qty             integer[] := '{}';
  v_l_unit            numeric(12,2)[] := '{}';
  v_l_regular         numeric(12,2)[] := '{}';
  v_l_subtotal        numeric(12,2)[] := '{}';
  v_l_image           text[] := '{}';
  v_l_cost            numeric(12,2)[] := '{}';
  v_l_platform        text[] := '{}';
  v_l_supplier_url    text[] := '{}';

  -- product states aggregated across lines (1-based, sorted by product id)
  v_s_count           integer := 0;
  v_s_pid             uuid[] := '{}';
  v_s_unit            numeric(12,2)[] := '{}';
  v_s_remaining       integer[] := '{}';
  v_s_regular         numeric(12,2)[] := '{}';
  v_s_tiers           jsonb[] := '{}';
  v_s_bundle_pid      uuid[] := '{}';
  v_s_bundle_price    numeric(12,2)[] := '{}';
  v_s_bundle_share    numeric(12,2)[] := '{}';
  v_s_charge          numeric(12,2)[] := '{}';

  v_idx               integer;
  v_i                 integer;
  v_j                 integer;
  v_k                 integer;
  v_s_idx             integer;
  v_partner_idx       integer;
  v_max_pairs         integer;
  v_best_pairs        integer;
  v_price_without     numeric(12,2);
  v_best_cost         numeric(12,2);
  v_cost_with         numeric(12,2);
  v_pair_cost         numeric(12,2);
  v_unit_sum          numeric(12,2);
  v_share_a           numeric(12,2);
  v_allocated         numeric(12,2);
  v_adjusted          numeric(12,2);
  v_is_last           boolean;
  v_line_count        integer;
  v_seen              integer;
  v_effective_unit    numeric(12,2);

  -- insertion-sort swaps
  v_swap_pid          uuid;
  v_swap_unit         numeric(12,2);
  v_swap_remaining    integer;
  v_swap_regular      numeric(12,2);
  v_swap_tiers        jsonb;
  v_swap_bundle_pid   uuid;
  v_swap_bundle_price numeric(12,2);
  v_swap_bundle_share numeric(12,2);
  v_swap_charge       numeric(12,2);
begin
  -- ---------------- input validation ----------------
  if p_customer_name is null
     or char_length(btrim(p_customer_name)) < 2
     or char_length(p_customer_name) > 80 then
    raise exception 'INVALID_NAME';
  end if;

  if p_phone is null or p_phone !~ '^01[0125][0-9]{8}$' then
    raise exception 'INVALID_PHONE';
  end if;

  if v_alternate_phone is not null
     and v_alternate_phone !~ '^01[0125][0-9]{8}$' then
    raise exception 'INVALID_ALTERNATE_PHONE';
  end if;

  if p_governorate is null
     or char_length(btrim(p_governorate)) = 0
     or char_length(p_governorate) > 60 then
    raise exception 'INVALID_GOVERNORATE';
  end if;

  if p_city is null
     or char_length(btrim(p_city)) < 2
     or char_length(p_city) > 60 then
    raise exception 'INVALID_CITY';
  end if;

  if p_address is null
     or char_length(btrim(p_address)) < 5
     or char_length(p_address) > 300 then
    raise exception 'INVALID_ADDRESS';
  end if;

  if p_notes is not null and char_length(p_notes) > 500 then
    raise exception 'INVALID_NOTES';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'INVALID_ITEMS';
  end if;

  if jsonb_array_length(p_items) < 1 then
    raise exception 'EMPTY_CART';
  end if;

  if jsonb_array_length(p_items) > 20 then
    raise exception 'TOO_MANY_ITEMS';
  end if;

  select jsonb_agg(x order by (x->>'product_id'), (x->>'size'), (x->>'color'))
  into v_items
  from jsonb_array_elements(p_items) as x
  where jsonb_typeof(x) = 'object';

  if v_items is null then
    raise exception 'INVALID_ITEMS';
  end if;

  -- ---------------- create the order shell ----------------
  v_order_number := 'BT-' || lpad(nextval('public.order_number_seq')::text, 6, '0');

  insert into public.orders (
    order_number, customer_name, phone, alternate_phone,
    governorate, city, address, notes, subtotal, total, status
  ) values (
    v_order_number,
    btrim(p_customer_name),
    btrim(p_phone),
    v_alternate_phone,
    btrim(p_governorate),
    btrim(p_city),
    btrim(p_address),
    nullif(btrim(coalesce(p_notes, '')), ''),
    0, 0, 'pending'
  )
  returning id into v_order_id;

  -- ---------------- validate + collect lines ----------------
  v_item_count := jsonb_array_length(v_items);

  for v_idx in 0..v_item_count - 1 loop
    v_item := v_items->v_idx;
    v_product_id := null;
    v_size := null;
    v_color := null;
    v_quantity := null;
    begin
      v_product_id := (v_item->>'product_id')::uuid;
      v_size := btrim(coalesce(v_item->>'size', ''));
      v_color := nullif(btrim(coalesce(v_item->>'color', '')), '');
      v_quantity := (v_item->>'quantity')::int;
    exception when others then
      raise exception 'INVALID_ITEM';
    end;

    if v_size is null or char_length(v_size) < 1 or char_length(v_size) > 10 then
      raise exception 'INVALID_ITEM';
    end if;

    if v_color is not null and char_length(v_color) > 40 then
      raise exception 'INVALID_COLOR';
    end if;

    if v_quantity is null or v_quantity < 1 or v_quantity > 10 then
      raise exception 'INVALID_QUANTITY';
    end if;

    select p.* into v_product
    from public.products p
    where p.id = v_product_id and p.is_active = true;

    if not found then
      raise exception 'PRODUCT_NOT_AVAILABLE';
    end if;

    if not coalesce(v_product.free_shipping, false) then
      v_all_free_shipping := false;
    end if;

    if v_color is not null then
      if not exists (
        select 1 from public.product_colors pc
        where pc.product_id = v_product_id
          and lower(btrim(pc.name)) = lower(v_color)
      ) then
        raise exception 'INVALID_COLOR';
      end if;
    end if;

    select s.* into v_size_row
    from public.product_sizes s
    where s.product_id = v_product_id and s.size = v_size
    for update;

    if not found then
      raise exception 'INVALID_SIZE';
    end if;

    if v_size_row.stock < v_quantity then
      raise exception 'OUT_OF_STOCK:%s|%s', v_product.name, v_size;
    end if;

    update public.product_sizes
    set stock = stock - v_quantity
    where id = v_size_row.id;

    select pi.storage_path into v_image_path
    from public.product_images pi
    where pi.product_id = v_product_id
    order by pi.sort_order asc, pi.created_at asc
    limit 1;

    select * into v_sourcing
    from public.product_sourcing ps
    where ps.product_id = v_product_id;

    v_l_pid := array_append(v_l_pid, v_product_id);
    v_l_slug := array_append(v_l_slug, v_product.slug);
    v_l_name := array_append(v_l_name, v_product.name);
    v_l_size := array_append(v_l_size, v_size);
    v_l_color := array_append(v_l_color, v_color);
    v_l_qty := array_append(v_l_qty, v_quantity);
    v_l_unit := array_append(v_l_unit, round(v_product.price, 2));
    v_l_regular := array_append(
      v_l_regular,
      round(v_product.price * v_quantity, 2)
    );
    v_l_subtotal := array_append(
      v_l_subtotal,
      round(v_product.price * v_quantity, 2)
    );
    v_l_image := array_append(v_l_image, v_image_path);
    v_l_cost := array_append(v_l_cost, coalesce(v_sourcing.cost_price, 0));
    v_l_platform := array_append(v_l_platform, v_sourcing.platform);
    v_l_supplier_url := array_append(v_l_supplier_url, v_sourcing.supplier_url);

    v_s_idx := null;
    for v_j in 1..v_s_count loop
      if v_s_pid[v_j] = v_product_id then
        v_s_idx := v_j;
        exit;
      end if;
    end loop;

    if v_s_idx is null then
      v_s_count := v_s_count + 1;
      v_s_pid := array_append(v_s_pid, v_product_id);
      v_s_unit := array_append(v_s_unit, round(v_product.price, 2));
      v_s_remaining := array_append(v_s_remaining, v_quantity);
      v_s_regular := array_append(
        v_s_regular,
        round(v_product.price * v_quantity, 2)
      );
      v_s_tiers := array_append(
        v_s_tiers,
        case
          when jsonb_typeof(v_product.quantity_tiers) = 'array'
            then v_product.quantity_tiers
          else '[]'::jsonb
        end
      );
      if v_product.bundle_product_id is not null
         and v_product.bundle_product_id <> v_product.id then
        v_s_bundle_pid := array_append(v_s_bundle_pid, v_product.bundle_product_id);
      else
        v_s_bundle_pid := array_append(v_s_bundle_pid, null::uuid);
      end if;
      if v_product.bundle_price is not null
         and v_product.bundle_price > 0 then
        v_s_bundle_price := array_append(
          v_s_bundle_price,
          round(v_product.bundle_price, 2)
        );
      else
        v_s_bundle_price := array_append(
          v_s_bundle_price,
          null::numeric(12,2)
        );
      end if;
      v_s_bundle_share := array_append(v_s_bundle_share, 0::numeric(12,2));
      v_s_charge := array_append(v_s_charge, null::numeric(12,2));
    else
      v_s_remaining[v_s_idx] := v_s_remaining[v_s_idx] + v_quantity;
      v_s_regular[v_s_idx] := round(
        v_s_regular[v_s_idx] + round(v_product.price * v_quantity, 2),
        2
      );
    end if;
  end loop;

  -- ---------------- sort states by product id (mirrors JS engine) ----------------
  for v_i in 2..v_s_count loop
    v_j := v_i;
    while v_j > 1 and v_s_pid[v_j] < v_s_pid[v_j - 1] loop
      v_swap_pid := v_s_pid[v_j - 1];
      v_s_pid[v_j - 1] := v_s_pid[v_j];
      v_s_pid[v_j] := v_swap_pid;

      v_swap_unit := v_s_unit[v_j - 1];
      v_s_unit[v_j - 1] := v_s_unit[v_j];
      v_s_unit[v_j] := v_swap_unit;

      v_swap_remaining := v_s_remaining[v_j - 1];
      v_s_remaining[v_j - 1] := v_s_remaining[v_j];
      v_s_remaining[v_j] := v_swap_remaining;

      v_swap_regular := v_s_regular[v_j - 1];
      v_s_regular[v_j - 1] := v_s_regular[v_j];
      v_s_regular[v_j] := v_swap_regular;

      v_swap_tiers := v_s_tiers[v_j - 1];
      v_s_tiers[v_j - 1] := v_s_tiers[v_j];
      v_s_tiers[v_j] := v_swap_tiers;

      v_swap_bundle_pid := v_s_bundle_pid[v_j - 1];
      v_s_bundle_pid[v_j - 1] := v_s_bundle_pid[v_j];
      v_s_bundle_pid[v_j] := v_swap_bundle_pid;

      v_swap_bundle_price := v_s_bundle_price[v_j - 1];
      v_s_bundle_price[v_j - 1] := v_s_bundle_price[v_j];
      v_s_bundle_price[v_j] := v_swap_bundle_price;

      v_swap_bundle_share := v_s_bundle_share[v_j - 1];
      v_s_bundle_share[v_j - 1] := v_s_bundle_share[v_j];
      v_s_bundle_share[v_j] := v_swap_bundle_share;

      v_swap_charge := v_s_charge[v_j - 1];
      v_s_charge[v_j - 1] := v_s_charge[v_j];
      v_s_charge[v_j] := v_swap_charge;

      v_j := v_j - 1;
    end loop;
  end loop;

  -- ---------------- apply complementary pair bundles ----------------
  for v_i in 1..v_s_count loop
    if v_s_bundle_pid[v_i] is null or v_s_bundle_price[v_i] is null then
      continue;
    end if;

    v_partner_idx := null;
    for v_j in 1..v_s_count loop
      if v_s_pid[v_j] = v_s_bundle_pid[v_i] then
        v_partner_idx := v_j;
        exit;
      end if;
    end loop;

    if v_partner_idx is null or v_partner_idx = v_i then
      continue;
    end if;

    v_max_pairs := least(v_s_remaining[v_i], v_s_remaining[v_partner_idx]);
    if v_max_pairs <= 0 then
      continue;
    end if;

    v_price_without := round(
      public.product_offer_price(
        v_s_unit[v_i], v_s_remaining[v_i], v_s_tiers[v_i]
      ) +
      public.product_offer_price(
        v_s_unit[v_partner_idx],
        v_s_remaining[v_partner_idx],
        v_s_tiers[v_partner_idx]
      ),
      2
    );
    v_best_cost := v_price_without;
    v_best_pairs := 0;

    for v_k in 1..v_max_pairs loop
      v_cost_with := round(
        public.product_offer_price(
          v_s_unit[v_i], v_s_remaining[v_i] - v_k, v_s_tiers[v_i]
        ) +
        public.product_offer_price(
          v_s_unit[v_partner_idx],
          v_s_remaining[v_partner_idx] - v_k,
          v_s_tiers[v_partner_idx]
        ) +
        round(v_k * v_s_bundle_price[v_i], 2),
        2
      );
      -- Strictly better only — ties keep fewer applied pairs (mirrors JS).
      if v_cost_with < v_best_cost then
        v_best_cost := v_cost_with;
        v_best_pairs := v_k;
      end if;
    end loop;

    if v_best_pairs > 0 then
      v_s_remaining[v_i] := v_s_remaining[v_i] - v_best_pairs;
      v_s_remaining[v_partner_idx] :=
        v_s_remaining[v_partner_idx] - v_best_pairs;

      v_pair_cost := round(v_best_pairs * v_s_bundle_price[v_i], 2);
      v_unit_sum := v_s_unit[v_i] + v_s_unit[v_partner_idx];

      if v_unit_sum > 0 then
        v_share_a := round((v_pair_cost * v_s_unit[v_i]) / v_unit_sum, 2);
      else
        v_share_a := round(v_pair_cost / 2, 2);
      end if;

      v_s_bundle_share[v_i] := round(
        v_s_bundle_share[v_i] + v_share_a,
        2
      );
      v_s_bundle_share[v_partner_idx] := round(
        v_s_bundle_share[v_partner_idx] + (v_pair_cost - v_share_a),
        2
      );
    end if;
  end loop;

  -- ---------------- final product charge ----------------
  for v_i in 1..v_s_count loop
    v_s_charge[v_i] := round(
      public.product_offer_price(
        v_s_unit[v_i], v_s_remaining[v_i], v_s_tiers[v_i]
      ) + v_s_bundle_share[v_i],
      2
    );
  end loop;

  -- ---------------- distribute product charge across its lines ----------------
  for v_i in 1..v_s_count loop
    v_line_count := 0;
    for v_idx in 1..v_item_count loop
      if v_l_pid[v_idx] = v_s_pid[v_i] then
        v_line_count := v_line_count + 1;
      end if;
    end loop;

    v_allocated := 0;
    v_seen := 0;
    for v_idx in 1..v_item_count loop
      if v_l_pid[v_idx] <> v_s_pid[v_i] then
        continue;
      end if;
      v_seen := v_seen + 1;
      v_is_last := (v_seen = v_line_count);

      if v_is_last then
        v_adjusted := round(v_s_charge[v_i] - v_allocated, 2);
      elsif v_s_regular[v_i] > 0 then
        v_adjusted := round(
          (v_s_charge[v_i] * v_l_regular[v_idx]) / v_s_regular[v_i],
          2
        );
      else
        v_adjusted := 0;
      end if;

      if v_adjusted < 0 then
        v_adjusted := 0;
      end if;
      v_allocated := round(v_allocated + v_adjusted, 2);
      v_l_subtotal[v_idx] := v_adjusted;
    end loop;
  end loop;

  -- ---------------- insert order items + accumulate subtotal ----------------
  v_subtotal := 0;
  for v_idx in 1..v_item_count loop
    v_subtotal := round(v_subtotal + v_l_subtotal[v_idx], 2);
    if v_l_qty[v_idx] > 0 then
      v_effective_unit := round(v_l_subtotal[v_idx] / v_l_qty[v_idx], 2);
    else
      v_effective_unit := v_l_unit[v_idx];
    end if;

    insert into public.order_items (
      order_id, product_id, product_name, product_slug,
      image_storage_path, size, color, quantity, unit_price, subtotal,
      cost_price, platform, supplier_url
    ) values (
      v_order_id, v_l_pid[v_idx], v_l_name[v_idx], v_l_slug[v_idx],
      v_l_image[v_idx], v_l_size[v_idx], v_l_color[v_idx],
      v_l_qty[v_idx], v_effective_unit, v_l_subtotal[v_idx],
      v_l_cost[v_idx], v_l_platform[v_idx], v_l_supplier_url[v_idx]
    );

    v_response_items := v_response_items || jsonb_build_array(
      jsonb_build_object(
        'name', v_l_name[v_idx],
        'size', v_l_size[v_idx],
        'color', v_l_color[v_idx],
        'quantity', v_l_qty[v_idx],
        'unit_price', v_effective_unit,
        'subtotal', v_l_subtotal[v_idx]
      )
    );
  end loop;

  -- ---------------- shipping fee (admin settings; mirrors src/lib/shipping.ts) ----------------
  select lower(coalesce(nullif(btrim(value #>> '{}'), ''), 'flat'))
    into v_shipping_mode
  from public.settings
  where key = 'shipping_mode'
    and jsonb_typeof(value) = 'string';

  v_shipping_mode := coalesce(v_shipping_mode, 'flat');
  if v_shipping_mode not in ('flat', 'governorates', 'free') then
    v_shipping_mode := 'flat';
  end if;

  select (value #>> '{}')::numeric
    into v_base_shipping
  from public.settings
  where key = 'shipping_fee'
    and jsonb_typeof(value) in ('number', 'string')
    and (value #>> '{}') ~ '^[0-9]{1,7}(\.[0-9]{1,2})?$';

  v_base_shipping := coalesce(v_base_shipping, 50);

  select (value #>> '{}')::numeric
    into v_free_threshold
  from public.settings
  where key = 'free_shipping_threshold'
    and jsonb_typeof(value) in ('number', 'string')
    and (value #>> '{}') ~ '^[0-9]{1,8}(\.[0-9]{1,2})?$';

  v_free_threshold := coalesce(v_free_threshold, 1000);

  if v_all_free_shipping then
    v_shipping := 0;
  elsif v_shipping_mode = 'free' then
    v_shipping := 0;
  elsif v_free_threshold > 0 and v_subtotal >= v_free_threshold then
    v_shipping := 0;
  elsif v_shipping_mode = 'governorates' then
    select (g.value #>> '{}')::numeric
      into v_gov_fee
    from public.settings s
    cross join lateral jsonb_each(
      case when jsonb_typeof(s.value) = 'object' then s.value else '{}'::jsonb end
    ) as g(key, value)
    where s.key = 'governorate_fees'
      and g.key = btrim(p_governorate)
      and jsonb_typeof(g.value) in ('number', 'string')
      and (g.value #>> '{}') ~ '^[0-9]{1,7}(\.[0-9]{1,2})?$'
    limit 1;

    v_shipping := coalesce(v_gov_fee, v_base_shipping);
  else
    v_shipping := v_base_shipping;
  end if;

  -- ---------------- coupon (locked + counted atomically) ----------------
  if v_coupon_code is not null then
    select c.* into v_coupon
    from public.coupons c
    where upper(btrim(c.code)) = upper(v_coupon_code)
      and c.is_active = true
    for update;

    if not found then
      raise exception 'COUPON_INVALID';
    end if;

    if v_coupon.expires_at is not null and v_coupon.expires_at < now() then
      raise exception 'COUPON_EXPIRED';
    end if;

    if v_coupon.max_uses is not null and v_coupon.used_count >= v_coupon.max_uses then
      raise exception 'COUPON_EXHAUSTED';
    end if;

    if v_subtotal < v_coupon.min_subtotal then
      raise exception 'COUPON_MIN_SUBTOTAL:%s', v_coupon.min_subtotal;
    end if;

    if v_coupon.type = 'fixed' then
      v_discount := least(v_coupon.value, v_subtotal);
    else
      v_discount := round(v_subtotal * v_coupon.value / 100.0, 2);
    end if;

    v_coupon_code := v_coupon.code;

    update public.coupons
    set used_count = used_count + 1
    where id = v_coupon.id;
  end if;

  -- ---------------- finalize totals ----------------
  v_total := greatest(v_subtotal + v_shipping - v_discount, 0);

  update public.orders
  set subtotal = v_subtotal,
      shipping_fee = v_shipping,
      discount = v_discount,
      coupon_code = v_coupon_code,
      total = v_total
  where id = v_order_id;

  -- ---------------- response ----------------
  return jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_order_number,
    'subtotal', v_subtotal,
    'shipping_fee', v_shipping,
    'discount', v_discount,
    'total', v_total,
    'items', v_response_items
  );
end;
$$;

revoke all on function public.create_order(text, text, text, text, text, text, jsonb, text, text) from public;
grant execute on function public.create_order(text, text, text, text, text, text, jsonb, text, text) to anon, authenticated;

revoke all on function public.product_offer_price(numeric, integer, jsonb) from public;
grant execute on function public.product_offer_price(numeric, integer, jsonb) to anon, authenticated;

-- ============================================================
-- SOURCE: 20261222140000_bitora_free_shipping_profit.sql
-- ============================================================

-- ============================================================
-- bitora — 18_free_shipping_profit.sql
--
-- Accounting fix: free shipping is a real cost, not profit.
-- 1) orders.shipping_cost : the normal courier cost snapshot. The
--    flat / governorate fee is stored even when shipping is waived
--    for the customer, so profit can subtract it.
-- 2) create_order() stores shipping_cost (paid shipping is a
--    pass-through, waived shipping is a loss).
-- 3) admin_dashboard_stats() profit = product revenue + collected
--    shipping - shipping cost - product cost.
--
-- FULLY IDEMPOTENT: safe to run repeatedly. Run AFTER sql/17.
-- ============================================================

-- ------------------------------------------------------------
-- 1) products: offer columns
-- ------------------------------------------------------------
alter table public.products
  add column if not exists quantity_tiers jsonb not null default '[]'::jsonb,
  add column if not exists bundle_product_id uuid,
  add column if not exists bundle_price numeric(12,2);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'products_quantity_tiers_array_check'
  ) then
    alter table public.products
      add constraint products_quantity_tiers_array_check
      check (jsonb_typeof(quantity_tiers) = 'array');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'products_bundle_price_check'
  ) then
    alter table public.products
      add constraint products_bundle_price_check
      check (bundle_price is null or bundle_price > 0);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'products_bundle_product_fkey'
  ) then
    alter table public.products
      add constraint products_bundle_product_fkey
      foreign key (bundle_product_id) references public.products(id)
      on delete set null;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'products_bundle_not_self_check'
  ) then
    alter table public.products
      add constraint products_bundle_not_self_check
      check (bundle_product_id is null or bundle_product_id <> id);
  end if;
end;
$$;

-- ------------------------------------------------------------
-- 2) product_offer_price — best price for N units using tiers
--    (unbounded knapsack; mirrors productOfferPrice in offers.ts)
-- ------------------------------------------------------------
create or replace function public.product_offer_price(
  p_unit_price numeric,
  p_quantity   integer,
  p_tiers      jsonb
)
returns numeric
language plpgsql
immutable
set search_path = pg_catalog, public
as $$
declare
  v_unit       numeric(12,2) := round(greatest(coalesce(p_unit_price, 0), 0), 2);
  v_qty        integer := greatest(coalesce(p_quantity, 0), 0);
  v_dp         numeric[];
  v_n          integer;
  v_i          integer;
  v_best       numeric;
  v_candidate  numeric;
  v_element    jsonb;
  v_q_raw      text;
  v_p_raw      text;
  v_q          integer;
  v_p          numeric;
  v_idx        integer;
  v_tier_qty   integer[] := '{}';
  v_tier_price numeric[] := '{}';
begin
  if v_qty = 0 or v_unit = 0 then
    return 0;
  end if;

  if p_tiers is not null and jsonb_typeof(p_tiers) = 'array' then
    for v_element in select value from jsonb_array_elements(p_tiers) loop
      if jsonb_typeof(v_element) <> 'object' then
        continue;
      end if;
      v_q_raw := btrim(coalesce(v_element->>'quantity', ''));
      v_p_raw := btrim(coalesce(v_element->>'totalPrice', v_element->>'total_price', ''));
      if v_q_raw !~ '^[0-9]+$' or v_p_raw !~ '^[0-9]+(\.[0-9]+)?$' then
        continue;
      end if;
      v_q := v_q_raw::integer;
      v_p := round(v_p_raw::numeric, 2);
      if v_q < 2 or v_q > 10 or v_p <= 0 then
        continue;
      end if;
      v_idx := array_position(v_tier_qty, v_q);
      if v_idx is null then
        v_tier_qty := array_append(v_tier_qty, v_q);
        v_tier_price := array_append(v_tier_price, v_p);
      else
        v_tier_price[v_idx] := v_p;
      end if;
    end loop;
  end if;

  v_dp := array_fill(0::numeric, array[v_qty + 1], array[0]);
  v_dp[0] := 0;
  for v_n in 1..v_qty loop
    v_best := round(v_dp[v_n - 1] + v_unit, 2);
    for v_i in 1..coalesce(array_length(v_tier_qty, 1), 0) loop
      if v_tier_qty[v_i] <= v_n then
        v_candidate := round(v_dp[v_n - v_tier_qty[v_i]] + v_tier_price[v_i], 2);
        if v_candidate < v_best then
          v_best := v_candidate;
        end if;
      end if;
    end loop;
    v_dp[v_n] := v_best;
  end loop;

  return round(v_dp[v_qty], 2);
end;
$$;

-- ------------------------------------------------------------
-- 3) orders.alternate_phone + shipping_cost + offer-aware create_order
-- ------------------------------------------------------------
alter table public.orders
  add column if not exists alternate_phone text,
  add column if not exists shipping_cost numeric(10,2) not null default 0;

-- Existing paid-shipping orders keep their old profit (shipping fee was
-- pass-through). Historical free-shipping orders cannot be recomputed
-- safely because the old settings were not snapshotted.
update public.orders
set shipping_cost = shipping_fee
where shipping_cost = 0
  and shipping_fee > 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'orders_shipping_cost_check'
  ) then
    alter table public.orders
      add constraint orders_shipping_cost_check
      check (shipping_cost >= 0);
  end if;
end;
$$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'orders_alternate_phone_check'
  ) then
    alter table public.orders
      add constraint orders_alternate_phone_check
      check (
        alternate_phone is null
        or alternate_phone ~ '^01[0125][0-9]{8}$'
      );
  end if;
end;
$$;

-- The parameter list changes, so drop the legacy 8-arg overload first.
-- The new function keeps p_alternate_phone nullable for older callers.
drop function if exists public.create_order(text, text, text, text, text, text, jsonb, text);

create or replace function public.create_order(
  p_customer_name text,
  p_phone         text,
  p_governorate   text,
  p_city          text,
  p_address       text,
  p_notes         text,
  p_items         jsonb,
  p_coupon_code   text default null,
  p_alternate_phone text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_order_id          uuid;
  v_order_number      text;
  v_subtotal          numeric(12,2) := 0;
  v_item              jsonb;
  v_items             jsonb;
  v_item_count        integer;
  v_product_id        uuid;
  v_size              text;
  v_color             text;
  v_quantity          integer;
  v_product           public.products%rowtype;
  v_size_row          public.product_sizes%rowtype;
  v_sourcing          public.product_sourcing%rowtype;
  v_image_path        text;
  v_all_free_shipping boolean := true;
  v_shipping          numeric(10,2) := 0;
  v_shipping_cost     numeric(10,2) := 0;
  v_shipping_mode     text := 'flat';
  v_base_shipping     numeric(10,2) := 50;
  v_free_threshold    numeric(12,2) := 1000;
  v_gov_fee           numeric(10,2);
  v_discount          numeric(12,2) := 0;
  v_coupon            public.coupons%rowtype;
  v_coupon_code       text := nullif(btrim(coalesce(p_coupon_code, '')), '');
  v_alternate_phone   text := nullif(btrim(coalesce(p_alternate_phone, '')), '');
  v_total             numeric(12,2);
  v_response_items    jsonb := '[]'::jsonb;

  -- validated lines (1-based, sorted by product_id/size/color)
  v_l_pid             uuid[] := '{}';
  v_l_slug            text[] := '{}';
  v_l_name            text[] := '{}';
  v_l_size            text[] := '{}';
  v_l_color           text[] := '{}';
  v_l_qty             integer[] := '{}';
  v_l_unit            numeric(12,2)[] := '{}';
  v_l_regular         numeric(12,2)[] := '{}';
  v_l_subtotal        numeric(12,2)[] := '{}';
  v_l_image           text[] := '{}';
  v_l_cost            numeric(12,2)[] := '{}';
  v_l_platform        text[] := '{}';
  v_l_supplier_url    text[] := '{}';

  -- product states aggregated across lines (1-based, sorted by product id)
  v_s_count           integer := 0;
  v_s_pid             uuid[] := '{}';
  v_s_unit            numeric(12,2)[] := '{}';
  v_s_remaining       integer[] := '{}';
  v_s_regular         numeric(12,2)[] := '{}';
  v_s_tiers           jsonb[] := '{}';
  v_s_bundle_pid      uuid[] := '{}';
  v_s_bundle_price    numeric(12,2)[] := '{}';
  v_s_bundle_share    numeric(12,2)[] := '{}';
  v_s_charge          numeric(12,2)[] := '{}';

  v_idx               integer;
  v_i                 integer;
  v_j                 integer;
  v_k                 integer;
  v_s_idx             integer;
  v_partner_idx       integer;
  v_max_pairs         integer;
  v_best_pairs        integer;
  v_price_without     numeric(12,2);
  v_best_cost         numeric(12,2);
  v_cost_with         numeric(12,2);
  v_pair_cost         numeric(12,2);
  v_unit_sum          numeric(12,2);
  v_share_a           numeric(12,2);
  v_allocated         numeric(12,2);
  v_adjusted          numeric(12,2);
  v_is_last           boolean;
  v_line_count        integer;
  v_seen              integer;
  v_effective_unit    numeric(12,2);

  -- insertion-sort swaps
  v_swap_pid          uuid;
  v_swap_unit         numeric(12,2);
  v_swap_remaining    integer;
  v_swap_regular      numeric(12,2);
  v_swap_tiers        jsonb;
  v_swap_bundle_pid   uuid;
  v_swap_bundle_price numeric(12,2);
  v_swap_bundle_share numeric(12,2);
  v_swap_charge       numeric(12,2);
begin
  -- ---------------- input validation ----------------
  if p_customer_name is null
     or char_length(btrim(p_customer_name)) < 2
     or char_length(p_customer_name) > 80 then
    raise exception 'INVALID_NAME';
  end if;

  if p_phone is null or p_phone !~ '^01[0125][0-9]{8}$' then
    raise exception 'INVALID_PHONE';
  end if;

  if v_alternate_phone is not null
     and v_alternate_phone !~ '^01[0125][0-9]{8}$' then
    raise exception 'INVALID_ALTERNATE_PHONE';
  end if;

  if p_governorate is null
     or char_length(btrim(p_governorate)) = 0
     or char_length(p_governorate) > 60 then
    raise exception 'INVALID_GOVERNORATE';
  end if;

  if p_city is null
     or char_length(btrim(p_city)) < 2
     or char_length(p_city) > 60 then
    raise exception 'INVALID_CITY';
  end if;

  if p_address is null
     or char_length(btrim(p_address)) < 5
     or char_length(p_address) > 300 then
    raise exception 'INVALID_ADDRESS';
  end if;

  if p_notes is not null and char_length(p_notes) > 500 then
    raise exception 'INVALID_NOTES';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'INVALID_ITEMS';
  end if;

  if jsonb_array_length(p_items) < 1 then
    raise exception 'EMPTY_CART';
  end if;

  if jsonb_array_length(p_items) > 20 then
    raise exception 'TOO_MANY_ITEMS';
  end if;

  select jsonb_agg(x order by (x->>'product_id'), (x->>'size'), (x->>'color'))
  into v_items
  from jsonb_array_elements(p_items) as x
  where jsonb_typeof(x) = 'object';

  if v_items is null then
    raise exception 'INVALID_ITEMS';
  end if;

  -- ---------------- create the order shell ----------------
  v_order_number := 'BT-' || lpad(nextval('public.order_number_seq')::text, 6, '0');

  insert into public.orders (
    order_number, customer_name, phone, alternate_phone,
    governorate, city, address, notes, subtotal, total, status
  ) values (
    v_order_number,
    btrim(p_customer_name),
    btrim(p_phone),
    v_alternate_phone,
    btrim(p_governorate),
    btrim(p_city),
    btrim(p_address),
    nullif(btrim(coalesce(p_notes, '')), ''),
    0, 0, 'pending'
  )
  returning id into v_order_id;

  -- ---------------- validate + collect lines ----------------
  v_item_count := jsonb_array_length(v_items);

  for v_idx in 0..v_item_count - 1 loop
    v_item := v_items->v_idx;
    v_product_id := null;
    v_size := null;
    v_color := null;
    v_quantity := null;
    begin
      v_product_id := (v_item->>'product_id')::uuid;
      v_size := btrim(coalesce(v_item->>'size', ''));
      v_color := nullif(btrim(coalesce(v_item->>'color', '')), '');
      v_quantity := (v_item->>'quantity')::int;
    exception when others then
      raise exception 'INVALID_ITEM';
    end;

    if v_size is null or char_length(v_size) < 1 or char_length(v_size) > 10 then
      raise exception 'INVALID_ITEM';
    end if;

    if v_color is not null and char_length(v_color) > 40 then
      raise exception 'INVALID_COLOR';
    end if;

    if v_quantity is null or v_quantity < 1 or v_quantity > 10 then
      raise exception 'INVALID_QUANTITY';
    end if;

    select p.* into v_product
    from public.products p
    where p.id = v_product_id and p.is_active = true;

    if not found then
      raise exception 'PRODUCT_NOT_AVAILABLE';
    end if;

    if not coalesce(v_product.free_shipping, false) then
      v_all_free_shipping := false;
    end if;

    if v_color is not null then
      if not exists (
        select 1 from public.product_colors pc
        where pc.product_id = v_product_id
          and lower(btrim(pc.name)) = lower(v_color)
      ) then
        raise exception 'INVALID_COLOR';
      end if;
    end if;

    select s.* into v_size_row
    from public.product_sizes s
    where s.product_id = v_product_id and s.size = v_size
    for update;

    if not found then
      raise exception 'INVALID_SIZE';
    end if;

    if v_size_row.stock < v_quantity then
      raise exception 'OUT_OF_STOCK:%s|%s', v_product.name, v_size;
    end if;

    update public.product_sizes
    set stock = stock - v_quantity
    where id = v_size_row.id;

    select pi.storage_path into v_image_path
    from public.product_images pi
    where pi.product_id = v_product_id
    order by pi.sort_order asc, pi.created_at asc
    limit 1;

    select * into v_sourcing
    from public.product_sourcing ps
    where ps.product_id = v_product_id;

    v_l_pid := array_append(v_l_pid, v_product_id);
    v_l_slug := array_append(v_l_slug, v_product.slug);
    v_l_name := array_append(v_l_name, v_product.name);
    v_l_size := array_append(v_l_size, v_size);
    v_l_color := array_append(v_l_color, v_color);
    v_l_qty := array_append(v_l_qty, v_quantity);
    v_l_unit := array_append(v_l_unit, round(v_product.price, 2));
    v_l_regular := array_append(
      v_l_regular,
      round(v_product.price * v_quantity, 2)
    );
    v_l_subtotal := array_append(
      v_l_subtotal,
      round(v_product.price * v_quantity, 2)
    );
    v_l_image := array_append(v_l_image, v_image_path);
    v_l_cost := array_append(v_l_cost, coalesce(v_sourcing.cost_price, 0));
    v_l_platform := array_append(v_l_platform, v_sourcing.platform);
    v_l_supplier_url := array_append(v_l_supplier_url, v_sourcing.supplier_url);

    v_s_idx := null;
    for v_j in 1..v_s_count loop
      if v_s_pid[v_j] = v_product_id then
        v_s_idx := v_j;
        exit;
      end if;
    end loop;

    if v_s_idx is null then
      v_s_count := v_s_count + 1;
      v_s_pid := array_append(v_s_pid, v_product_id);
      v_s_unit := array_append(v_s_unit, round(v_product.price, 2));
      v_s_remaining := array_append(v_s_remaining, v_quantity);
      v_s_regular := array_append(
        v_s_regular,
        round(v_product.price * v_quantity, 2)
      );
      v_s_tiers := array_append(
        v_s_tiers,
        case
          when jsonb_typeof(v_product.quantity_tiers) = 'array'
            then v_product.quantity_tiers
          else '[]'::jsonb
        end
      );
      if v_product.bundle_product_id is not null
         and v_product.bundle_product_id <> v_product.id then
        v_s_bundle_pid := array_append(v_s_bundle_pid, v_product.bundle_product_id);
      else
        v_s_bundle_pid := array_append(v_s_bundle_pid, null::uuid);
      end if;
      if v_product.bundle_price is not null
         and v_product.bundle_price > 0 then
        v_s_bundle_price := array_append(
          v_s_bundle_price,
          round(v_product.bundle_price, 2)
        );
      else
        v_s_bundle_price := array_append(
          v_s_bundle_price,
          null::numeric(12,2)
        );
      end if;
      v_s_bundle_share := array_append(v_s_bundle_share, 0::numeric(12,2));
      v_s_charge := array_append(v_s_charge, null::numeric(12,2));
    else
      v_s_remaining[v_s_idx] := v_s_remaining[v_s_idx] + v_quantity;
      v_s_regular[v_s_idx] := round(
        v_s_regular[v_s_idx] + round(v_product.price * v_quantity, 2),
        2
      );
    end if;
  end loop;

  -- ---------------- sort states by product id (mirrors JS engine) ----------------
  for v_i in 2..v_s_count loop
    v_j := v_i;
    while v_j > 1 and v_s_pid[v_j] < v_s_pid[v_j - 1] loop
      v_swap_pid := v_s_pid[v_j - 1];
      v_s_pid[v_j - 1] := v_s_pid[v_j];
      v_s_pid[v_j] := v_swap_pid;

      v_swap_unit := v_s_unit[v_j - 1];
      v_s_unit[v_j - 1] := v_s_unit[v_j];
      v_s_unit[v_j] := v_swap_unit;

      v_swap_remaining := v_s_remaining[v_j - 1];
      v_s_remaining[v_j - 1] := v_s_remaining[v_j];
      v_s_remaining[v_j] := v_swap_remaining;

      v_swap_regular := v_s_regular[v_j - 1];
      v_s_regular[v_j - 1] := v_s_regular[v_j];
      v_s_regular[v_j] := v_swap_regular;

      v_swap_tiers := v_s_tiers[v_j - 1];
      v_s_tiers[v_j - 1] := v_s_tiers[v_j];
      v_s_tiers[v_j] := v_swap_tiers;

      v_swap_bundle_pid := v_s_bundle_pid[v_j - 1];
      v_s_bundle_pid[v_j - 1] := v_s_bundle_pid[v_j];
      v_s_bundle_pid[v_j] := v_swap_bundle_pid;

      v_swap_bundle_price := v_s_bundle_price[v_j - 1];
      v_s_bundle_price[v_j - 1] := v_s_bundle_price[v_j];
      v_s_bundle_price[v_j] := v_swap_bundle_price;

      v_swap_bundle_share := v_s_bundle_share[v_j - 1];
      v_s_bundle_share[v_j - 1] := v_s_bundle_share[v_j];
      v_s_bundle_share[v_j] := v_swap_bundle_share;

      v_swap_charge := v_s_charge[v_j - 1];
      v_s_charge[v_j - 1] := v_s_charge[v_j];
      v_s_charge[v_j] := v_swap_charge;

      v_j := v_j - 1;
    end loop;
  end loop;

  -- ---------------- apply complementary pair bundles ----------------
  for v_i in 1..v_s_count loop
    if v_s_bundle_pid[v_i] is null or v_s_bundle_price[v_i] is null then
      continue;
    end if;

    v_partner_idx := null;
    for v_j in 1..v_s_count loop
      if v_s_pid[v_j] = v_s_bundle_pid[v_i] then
        v_partner_idx := v_j;
        exit;
      end if;
    end loop;

    if v_partner_idx is null or v_partner_idx = v_i then
      continue;
    end if;

    v_max_pairs := least(v_s_remaining[v_i], v_s_remaining[v_partner_idx]);
    if v_max_pairs <= 0 then
      continue;
    end if;

    v_price_without := round(
      public.product_offer_price(
        v_s_unit[v_i], v_s_remaining[v_i], v_s_tiers[v_i]
      ) +
      public.product_offer_price(
        v_s_unit[v_partner_idx],
        v_s_remaining[v_partner_idx],
        v_s_tiers[v_partner_idx]
      ),
      2
    );
    v_best_cost := v_price_without;
    v_best_pairs := 0;

    for v_k in 1..v_max_pairs loop
      v_cost_with := round(
        public.product_offer_price(
          v_s_unit[v_i], v_s_remaining[v_i] - v_k, v_s_tiers[v_i]
        ) +
        public.product_offer_price(
          v_s_unit[v_partner_idx],
          v_s_remaining[v_partner_idx] - v_k,
          v_s_tiers[v_partner_idx]
        ) +
        round(v_k * v_s_bundle_price[v_i], 2),
        2
      );
      -- Strictly better only — ties keep fewer applied pairs (mirrors JS).
      if v_cost_with < v_best_cost then
        v_best_cost := v_cost_with;
        v_best_pairs := v_k;
      end if;
    end loop;

    if v_best_pairs > 0 then
      v_s_remaining[v_i] := v_s_remaining[v_i] - v_best_pairs;
      v_s_remaining[v_partner_idx] :=
        v_s_remaining[v_partner_idx] - v_best_pairs;

      v_pair_cost := round(v_best_pairs * v_s_bundle_price[v_i], 2);
      v_unit_sum := v_s_unit[v_i] + v_s_unit[v_partner_idx];

      if v_unit_sum > 0 then
        v_share_a := round((v_pair_cost * v_s_unit[v_i]) / v_unit_sum, 2);
      else
        v_share_a := round(v_pair_cost / 2, 2);
      end if;

      v_s_bundle_share[v_i] := round(
        v_s_bundle_share[v_i] + v_share_a,
        2
      );
      v_s_bundle_share[v_partner_idx] := round(
        v_s_bundle_share[v_partner_idx] + (v_pair_cost - v_share_a),
        2
      );
    end if;
  end loop;

  -- ---------------- final product charge ----------------
  for v_i in 1..v_s_count loop
    v_s_charge[v_i] := round(
      public.product_offer_price(
        v_s_unit[v_i], v_s_remaining[v_i], v_s_tiers[v_i]
      ) + v_s_bundle_share[v_i],
      2
    );
  end loop;

  -- ---------------- distribute product charge across its lines ----------------
  for v_i in 1..v_s_count loop
    v_line_count := 0;
    for v_idx in 1..v_item_count loop
      if v_l_pid[v_idx] = v_s_pid[v_i] then
        v_line_count := v_line_count + 1;
      end if;
    end loop;

    v_allocated := 0;
    v_seen := 0;
    for v_idx in 1..v_item_count loop
      if v_l_pid[v_idx] <> v_s_pid[v_i] then
        continue;
      end if;
      v_seen := v_seen + 1;
      v_is_last := (v_seen = v_line_count);

      if v_is_last then
        v_adjusted := round(v_s_charge[v_i] - v_allocated, 2);
      elsif v_s_regular[v_i] > 0 then
        v_adjusted := round(
          (v_s_charge[v_i] * v_l_regular[v_idx]) / v_s_regular[v_i],
          2
        );
      else
        v_adjusted := 0;
      end if;

      if v_adjusted < 0 then
        v_adjusted := 0;
      end if;
      v_allocated := round(v_allocated + v_adjusted, 2);
      v_l_subtotal[v_idx] := v_adjusted;
    end loop;
  end loop;

  -- ---------------- insert order items + accumulate subtotal ----------------
  v_subtotal := 0;
  for v_idx in 1..v_item_count loop
    v_subtotal := round(v_subtotal + v_l_subtotal[v_idx], 2);
    if v_l_qty[v_idx] > 0 then
      v_effective_unit := round(v_l_subtotal[v_idx] / v_l_qty[v_idx], 2);
    else
      v_effective_unit := v_l_unit[v_idx];
    end if;

    insert into public.order_items (
      order_id, product_id, product_name, product_slug,
      image_storage_path, size, color, quantity, unit_price, subtotal,
      cost_price, platform, supplier_url
    ) values (
      v_order_id, v_l_pid[v_idx], v_l_name[v_idx], v_l_slug[v_idx],
      v_l_image[v_idx], v_l_size[v_idx], v_l_color[v_idx],
      v_l_qty[v_idx], v_effective_unit, v_l_subtotal[v_idx],
      v_l_cost[v_idx], v_l_platform[v_idx], v_l_supplier_url[v_idx]
    );

    v_response_items := v_response_items || jsonb_build_array(
      jsonb_build_object(
        'name', v_l_name[v_idx],
        'size', v_l_size[v_idx],
        'color', v_l_color[v_idx],
        'quantity', v_l_qty[v_idx],
        'unit_price', v_effective_unit,
        'subtotal', v_l_subtotal[v_idx]
      )
    );
  end loop;

  -- ---------------- shipping fee (admin settings; mirrors src/lib/shipping.ts) ----------------
  select lower(coalesce(nullif(btrim(value #>> '{}'), ''), 'flat'))
    into v_shipping_mode
  from public.settings
  where key = 'shipping_mode'
    and jsonb_typeof(value) = 'string';

  v_shipping_mode := coalesce(v_shipping_mode, 'flat');
  if v_shipping_mode not in ('flat', 'governorates', 'free') then
    v_shipping_mode := 'flat';
  end if;

  select (value #>> '{}')::numeric
    into v_base_shipping
  from public.settings
  where key = 'shipping_fee'
    and jsonb_typeof(value) in ('number', 'string')
    and (value #>> '{}') ~ '^[0-9]{1,7}(\.[0-9]{1,2})?$';

  v_base_shipping := coalesce(v_base_shipping, 50);

  select (value #>> '{}')::numeric
    into v_free_threshold
  from public.settings
  where key = 'free_shipping_threshold'
    and jsonb_typeof(value) in ('number', 'string')
    and (value #>> '{}') ~ '^[0-9]{1,8}(\.[0-9]{1,2})?$';

  v_free_threshold := coalesce(v_free_threshold, 1000);

  -- Normal courier cost before any free-shipping waiver. It is stored
  -- even when the customer pays 0, so profit can subtract the loss.
  if v_shipping_mode = 'governorates' then
    select (g.value #>> '{}')::numeric
      into v_gov_fee
    from public.settings s
    cross join lateral jsonb_each(
      case when jsonb_typeof(s.value) = 'object' then s.value else '{}'::jsonb end
    ) as g(key, value)
    where s.key = 'governorate_fees'
      and g.key = btrim(p_governorate)
      and jsonb_typeof(g.value) in ('number', 'string')
      and (g.value #>> '{}') ~ '^[0-9]{1,7}(\.[0-9]{1,2})?$'
    limit 1;

    v_shipping_cost := coalesce(v_gov_fee, v_base_shipping);
  else
    v_shipping_cost := v_base_shipping;
  end if;

  if v_all_free_shipping then
    v_shipping := 0;
  elsif v_shipping_mode = 'free' then
    v_shipping := 0;
  elsif v_free_threshold > 0 and v_subtotal >= v_free_threshold then
    v_shipping := 0;
  else
    v_shipping := v_shipping_cost;
  end if;

  -- ---------------- coupon (locked + counted atomically) ----------------
  if v_coupon_code is not null then
    select c.* into v_coupon
    from public.coupons c
    where upper(btrim(c.code)) = upper(v_coupon_code)
      and c.is_active = true
    for update;

    if not found then
      raise exception 'COUPON_INVALID';
    end if;

    if v_coupon.expires_at is not null and v_coupon.expires_at < now() then
      raise exception 'COUPON_EXPIRED';
    end if;

    if v_coupon.max_uses is not null and v_coupon.used_count >= v_coupon.max_uses then
      raise exception 'COUPON_EXHAUSTED';
    end if;

    if v_subtotal < v_coupon.min_subtotal then
      raise exception 'COUPON_MIN_SUBTOTAL:%s', v_coupon.min_subtotal;
    end if;

    if v_coupon.type = 'fixed' then
      v_discount := least(v_coupon.value, v_subtotal);
    else
      v_discount := round(v_subtotal * v_coupon.value / 100.0, 2);
    end if;

    v_coupon_code := v_coupon.code;

    update public.coupons
    set used_count = used_count + 1
    where id = v_coupon.id;
  end if;

  -- ---------------- finalize totals ----------------
  v_total := greatest(v_subtotal + v_shipping - v_discount, 0);

  update public.orders
  set subtotal = v_subtotal,
      shipping_fee = v_shipping,
      shipping_cost = v_shipping_cost,
      discount = v_discount,
      coupon_code = v_coupon_code,
      total = v_total
  where id = v_order_id;

  -- ---------------- response ----------------
  return jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_order_number,
    'subtotal', v_subtotal,
    'shipping_fee', v_shipping,
    'discount', v_discount,
    'total', v_total,
    'items', v_response_items
  );
end;
$$;

revoke all on function public.create_order(text, text, text, text, text, text, jsonb, text, text) from public;
grant execute on function public.create_order(text, text, text, text, text, text, jsonb, text, text) to anon, authenticated;

revoke all on function public.product_offer_price(numeric, integer, jsonb) from public;
grant execute on function public.product_offer_price(numeric, integer, jsonb) to anon, authenticated;

-- ------------------------------------------------------------
-- 4) admin_dashboard_stats — shipping cost reduces profit
--    Paid shipping = pass-through (collected - cost = 0).
--    Waived shipping = loss (collected 0 - cost < 0).
-- ------------------------------------------------------------
create or replace function public.admin_dashboard_stats()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_sales           numeric(12,2);
  v_product_revenue numeric(12,2);
  v_shipping_net    numeric(12,2);
  v_cost            numeric(12,2);
begin
  if coalesce(auth.role(), '') <> 'authenticated' then
    raise exception 'UNAUTHORIZED';
  end if;

  -- Total cash collected from orders (including shipping fees).
  select coalesce(sum(o.total), 0) into v_sales
  from public.orders o
  where o.status <> 'cancelled';

  -- Product revenue net of coupons + net shipping (collected - cost).
  select coalesce(sum(greatest(o.subtotal - coalesce(o.discount, 0), 0)), 0),
         coalesce(sum(coalesce(o.shipping_fee, 0) - coalesce(o.shipping_cost, 0)), 0)
    into v_product_revenue, v_shipping_net
  from public.orders o
  where o.status <> 'cancelled';

  select coalesce(sum(oi.cost_price * oi.quantity), 0) into v_cost
  from public.order_items oi
  join public.orders o on o.id = oi.order_id
  where o.status <> 'cancelled';

  return jsonb_build_object(
    'total_orders',     (select count(*) from public.orders),
    'pending_orders',   (select count(*) from public.orders where status = 'pending'),
    'confirmed_orders', (select count(*) from public.orders where status = 'confirmed'),
    'preparing_orders', (select count(*) from public.orders where status = 'preparing'),
    'shipped_orders',   (select count(*) from public.orders where status = 'shipped'),
    'delivered_orders', (select count(*) from public.orders where status = 'delivered'),
    'cancelled_orders', (select count(*) from public.orders where status = 'cancelled'),
    'total_sales',      v_sales,
    'total_cost',       v_cost,
    'total_profit',     v_product_revenue + v_shipping_net - v_cost,
    'recent_orders', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', r.id,
            'order_number', r.order_number,
            'customer_name', r.customer_name,
            'total', r.total,
            'status', r.status,
            'created_at', r.created_at
          ) order by r.created_at desc
        ),
        '[]'::jsonb
      )
      from (
        select id, order_number, customer_name, total, status, created_at
        from public.orders
        order by created_at desc
        limit 8
      ) r
    ),
    'sales_last_7_days', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object('day', s.day, 'total', s.total)
          order by s.day
        ),
        '[]'::jsonb
      )
      from (
        select gs::date as day,
               coalesce((
                 select sum(o.total)
                 from public.orders o
                 where o.created_at >= gs::date
                   and o.created_at < gs::date + interval '1 day'
                   and o.status <> 'cancelled'
               ), 0) as total
        from generate_series(
          current_date - 6,
          current_date,
          interval '1 day'
        ) gs
      ) s
    )
  );
end;
$$;

revoke all on function public.admin_dashboard_stats() from public;
grant execute on function public.admin_dashboard_stats() to authenticated;

-- ============================================================
-- SOURCE: 20261222150000_bitora_safka_order_registration_lock.sql
-- ============================================================

-- ============================================================
-- bitora — 19_safka_order_registration_lock.sql
--
-- Coordination for admins manually registering store orders on
-- Safka's website (multiple admins can work at the same time):
--
--   1) orders.safka_claim_* columns : short-lived claim lock showing
--      who is currently registering/editing the order, with expiry.
--   2) orders.safka_registered_by_email / safka_registered_at :
--      audit info for "تم التسجيل".
--   3) Atomic SECURITY DEFINER RPCs (authenticated admins only):
--      - safka_claim_order_registration()      -> lock row for me
--      - safka_heartbeat_order_registration()  -> renew my lock
--      - safka_release_order_registration()    -> release my lock
--      - safka_complete_order_registration()   -> save/clear serial
--        only while I hold an active claim; clears the lock.
--
-- The order page polls the admin-only registration state endpoint and
-- refreshes immediately, so another account sees "جاري التسجيل" /
-- "تم التسجيل" live.
--
-- FULLY IDEMPOTENT: safe to run repeatedly. Run AFTER sql/18.
-- ============================================================

alter table public.orders
  add column if not exists safka_claim_user_id uuid,
  add column if not exists safka_claim_user_email text,
  add column if not exists safka_claim_started_at timestamptz,
  add column if not exists safka_claim_expires_at timestamptz,
  add column if not exists safka_registered_by_email text,
  add column if not exists safka_registered_at timestamptz;

create index if not exists idx_orders_safka_claim_expires
  on public.orders (safka_claim_expires_at)
  where safka_claim_user_id is not null;

-- ------------------------------------------------------------
-- RPC: claim an order for manual Safka registration/editing.
-- p_allow_registered = true is used by the explicit "تعديل الربط"
-- flow; normal registration refuses an already-registered order.
-- ------------------------------------------------------------
create or replace function public.safka_claim_order_registration(
  p_order_id         uuid,
  p_allow_registered boolean default false,
  p_lease_seconds    integer default 120
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_uid     uuid := auth.uid();
  v_email   text;
  v_seconds integer := least(600, greatest(30, coalesce(p_lease_seconds, 120)));
  v_order   public.orders%rowtype;
  v_now     timestamptz := now();
  v_expires timestamptz;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'unauthorized');
  end if;

  v_email := nullif(btrim(coalesce(auth.jwt() ->> 'email', '')), '');

  select o.* into v_order
  from public.orders o
  where o.id = p_order_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  if v_order.safka_serial_number is not null
     and not coalesce(p_allow_registered, false) then
    return jsonb_build_object(
      'ok', false,
      'code', 'already_registered',
      'serial_number', v_order.safka_serial_number,
      'registered_by_email', v_order.safka_registered_by_email,
      'registered_at', v_order.safka_registered_at
    );
  end if;

  if v_order.safka_claim_user_id is not null
     and v_order.safka_claim_user_id <> v_uid
     and v_order.safka_claim_expires_at is not null
     and v_order.safka_claim_expires_at > v_now then
    return jsonb_build_object(
      'ok', false,
      'code', 'locked',
      'locked_by_email', v_order.safka_claim_user_email,
      'locked_at', v_order.safka_claim_started_at,
      'lock_expires_at', v_order.safka_claim_expires_at
    );
  end if;

  v_expires := v_now + make_interval(secs => v_seconds);

  update public.orders
  set safka_claim_user_id    = v_uid,
      safka_claim_user_email = v_email,
      safka_claim_started_at = case
        when safka_claim_user_id = v_uid
             and safka_claim_expires_at is not null
             and safka_claim_expires_at > v_now
          then coalesce(safka_claim_started_at, v_now)
        else v_now
      end,
      safka_claim_expires_at = v_expires
  where id = p_order_id;

  return jsonb_build_object(
    'ok', true,
    'code', 'claimed',
    'locked_by_email', v_email,
    'locked_at', v_now,
    'lock_expires_at', v_expires
  );
end;
$$;

revoke all on function public.safka_claim_order_registration(uuid, boolean, integer) from public;
grant execute on function public.safka_claim_order_registration(uuid, boolean, integer)
  to authenticated, service_role;

-- ------------------------------------------------------------
-- RPC: renew my active claim lease (called while the tab is open)
-- ------------------------------------------------------------
create or replace function public.safka_heartbeat_order_registration(
  p_order_id      uuid,
  p_lease_seconds integer default 120
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_uid     uuid := auth.uid();
  v_seconds integer := least(600, greatest(30, coalesce(p_lease_seconds, 120)));
  v_expires timestamptz;
  v_id      uuid;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'unauthorized');
  end if;

  v_expires := now() + make_interval(secs => v_seconds);

  update public.orders
  set safka_claim_expires_at = v_expires
  where id = p_order_id
    and safka_claim_user_id = v_uid
  returning id into v_id;

  if v_id is null then
    return jsonb_build_object('ok', false, 'code', 'not_owner');
  end if;

  return jsonb_build_object('ok', true, 'lock_expires_at', v_expires);
end;
$$;

revoke all on function public.safka_heartbeat_order_registration(uuid, integer) from public;
grant execute on function public.safka_heartbeat_order_registration(uuid, integer)
  to authenticated, service_role;

-- ------------------------------------------------------------
-- RPC: release my claim (cancel registration / cancel edit)
-- ------------------------------------------------------------
create or replace function public.safka_release_order_registration(
  p_order_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_uid uuid := auth.uid();
  v_id  uuid;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'unauthorized');
  end if;

  update public.orders
  set safka_claim_user_id    = null,
      safka_claim_user_email = null,
      safka_claim_started_at = null,
      safka_claim_expires_at = null
  where id = p_order_id
    and safka_claim_user_id = v_uid
  returning id into v_id;

  return jsonb_build_object('ok', true, 'released', v_id is not null);
end;
$$;

revoke all on function public.safka_release_order_registration(uuid) from public;
grant execute on function public.safka_release_order_registration(uuid)
  to authenticated, service_role;

-- ------------------------------------------------------------
-- RPC: save or clear the Safka serial number. Only the admin who
-- holds an active claim can complete/update the link; the update
-- clears the claim atomically and records who/when registered.
-- ------------------------------------------------------------
create or replace function public.safka_complete_order_registration(
  p_order_id uuid,
  p_serial   text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_uid    uuid := auth.uid();
  v_serial text := nullif(btrim(coalesce(p_serial, '')), '');
  v_email  text;
  v_order  public.orders%rowtype;
  v_now    timestamptz := now();
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'unauthorized');
  end if;

  if v_serial is not null and char_length(v_serial) > 80 then
    return jsonb_build_object('ok', false, 'code', 'invalid_serial');
  end if;

  v_email := nullif(btrim(coalesce(auth.jwt() ->> 'email', '')), '');

  select o.* into v_order
  from public.orders o
  where o.id = p_order_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  -- Must be an unexpired claim owned by the caller.
  if v_order.safka_claim_user_id is distinct from v_uid
     or v_order.safka_claim_expires_at is null
     or v_order.safka_claim_expires_at <= v_now then
    if v_order.safka_claim_user_id is not null
       and v_order.safka_claim_user_id <> v_uid
       and v_order.safka_claim_expires_at is not null
       and v_order.safka_claim_expires_at > v_now then
      return jsonb_build_object(
        'ok', false,
        'code', 'locked',
        'locked_by_email', v_order.safka_claim_user_email
      );
    end if;
    if v_order.safka_serial_number is not null then
      return jsonb_build_object('ok', false, 'code', 'already_registered');
    end if;
    return jsonb_build_object('ok', false, 'code', 'claim_required');
  end if;

  -- Serial number is OPTIONAL: saving an empty serial still confirms
  -- registration ("تم التسجيل"), it just records the order without a
  -- Safka serial number (which can be added later via edit mode).
  if v_serial is null then
    update public.orders
    set safka_serial_number       = null,
        safka_order_id            = null,
        safka_status              = null,
        safka_status_ar           = null,
        safka_status_updated_at   = null,
        safka_rejection_reason    = null,
        safka_registered_by_email = v_email,
        safka_registered_at       = v_now,
        safka_claim_user_id       = null,
        safka_claim_user_email    = null,
        safka_claim_started_at    = null,
        safka_claim_expires_at    = null
    where id = p_order_id;

    return jsonb_build_object(
      'ok', true,
      'code', 'registered_without_serial',
      'serial_number', null
    );
  end if;

  begin
    update public.orders
    set safka_serial_number       = v_serial,
        safka_order_id            = null,
        safka_status              = null,
        safka_status_ar           = null,
        safka_status_updated_at   = null,
        safka_rejection_reason    = null,
        safka_registered_by_email = v_email,
        safka_registered_at       = v_now,
        safka_claim_user_id       = null,
        safka_claim_user_email    = null,
        safka_claim_started_at    = null,
        safka_claim_expires_at    = null
    where id = p_order_id;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'code', 'duplicate_serial');
  end;

  return jsonb_build_object(
    'ok', true,
    'code', 'registered',
    'serial_number', v_serial
  );
end;
$$;

revoke all on function public.safka_complete_order_registration(uuid, text) from public;
grant execute on function public.safka_complete_order_registration(uuid, text)
  to authenticated, service_role;

-- ------------------------------------------------------------
-- RPC: explicitly undo registration (used by the "إلغاء الربط" action
-- while holding an active edit claim). Clears the serial + statuses.
-- ------------------------------------------------------------
create or replace function public.safka_unlink_order_registration(
  p_order_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_uid   uuid := auth.uid();
  v_order public.orders%rowtype;
  v_now   timestamptz := now();
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'code', 'unauthorized');
  end if;

  select o.* into v_order
  from public.orders o
  where o.id = p_order_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  if v_order.safka_claim_user_id is distinct from v_uid
     or v_order.safka_claim_expires_at is null
     or v_order.safka_claim_expires_at <= v_now then
    if v_order.safka_claim_user_id is not null
       and v_order.safka_claim_user_id <> v_uid
       and v_order.safka_claim_expires_at is not null
       and v_order.safka_claim_expires_at > v_now then
      return jsonb_build_object(
        'ok', false,
        'code', 'locked',
        'locked_by_email', v_order.safka_claim_user_email
      );
    end if;
    return jsonb_build_object('ok', false, 'code', 'claim_required');
  end if;

  update public.orders
  set safka_serial_number       = null,
      safka_order_id            = null,
      safka_status              = null,
      safka_status_ar           = null,
      safka_status_updated_at   = null,
      safka_rejection_reason    = null,
      safka_registered_by_email = null,
      safka_registered_at       = null,
      safka_claim_user_id       = null,
      safka_claim_user_email    = null,
      safka_claim_started_at    = null,
      safka_claim_expires_at    = null
  where id = p_order_id;

  return jsonb_build_object('ok', true, 'code', 'unlinked');
end;
$$;

revoke all on function public.safka_unlink_order_registration(uuid) from public;
grant execute on function public.safka_unlink_order_registration(uuid)
  to authenticated, service_role;

-- ============================================================
-- SOURCE: 20261222160000_bitora_shipping_excluded_from_profit.sql
-- ============================================================

-- ============================================================
-- bitora — 20_shipping_not_profit.sql
--
-- Accounting fix: shipping is completely excluded from profit.
-- Collected shipping fees are never profit, and free-shipping cost
-- is not deducted from profit either.
--
-- Profit = product revenue (subtotal - discount) - product cost.
--
-- FULLY IDEMPOTENT: safe to run repeatedly.
-- ============================================================

create or replace function public.admin_dashboard_stats()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_sales           numeric(12,2);
  v_product_revenue numeric(12,2);
  v_cost            numeric(12,2);
begin
  if coalesce(auth.role(), '') <> 'authenticated' then
    raise exception 'UNAUTHORIZED';
  end if;

  -- Total cash collected from orders (including shipping fees).
  select coalesce(sum(o.total), 0) into v_sales
  from public.orders o
  where o.status <> 'cancelled';

  -- Product revenue net of coupons. Shipping is excluded from profit.
  select coalesce(sum(greatest(o.subtotal - coalesce(o.discount, 0), 0)), 0)
    into v_product_revenue
  from public.orders o
  where o.status <> 'cancelled';

  select coalesce(sum(oi.cost_price * oi.quantity), 0) into v_cost
  from public.order_items oi
  join public.orders o on o.id = oi.order_id
  where o.status <> 'cancelled';

  return jsonb_build_object(
    'total_orders',     (select count(*) from public.orders),
    'pending_orders',   (select count(*) from public.orders where status = 'pending'),
    'confirmed_orders', (select count(*) from public.orders where status = 'confirmed'),
    'preparing_orders', (select count(*) from public.orders where status = 'preparing'),
    'shipped_orders',   (select count(*) from public.orders where status = 'shipped'),
    'delivered_orders', (select count(*) from public.orders where status = 'delivered'),
    'cancelled_orders', (select count(*) from public.orders where status = 'cancelled'),
    'total_sales',      v_sales,
    'total_cost',       v_cost,
    'total_profit',     v_product_revenue - v_cost,
    'recent_orders', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', r.id,
            'order_number', r.order_number,
            'customer_name', r.customer_name,
            'total', r.total,
            'status', r.status,
            'created_at', r.created_at
          ) order by r.created_at desc
        ),
        '[]'::jsonb
      )
      from (
        select id, order_number, customer_name, total, status, created_at
        from public.orders
        order by created_at desc
        limit 8
      ) r
    ),
    'sales_last_7_days', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object('day', s.day, 'total', s.total)
          order by s.day
        ),
        '[]'::jsonb
      )
      from (
        select gs::date as day,
               coalesce((
                 select sum(o.total)
                 from public.orders o
                 where o.created_at >= gs::date
                   and o.created_at < gs::date + interval '1 day'
                   and o.status <> 'cancelled'
               ), 0) as total
        from generate_series(
          current_date - 6,
          current_date,
          interval '1 day'
        ) gs
      ) s
    )
  );
end;
$$;

revoke all on function public.admin_dashboard_stats() from public;
grant execute on function public.admin_dashboard_stats() to authenticated;

-- ============================================================
-- SOURCE: 20261224120000_bitora_free_shipping_cost_profit.sql
-- ============================================================

-- ============================================================
-- bitora — 21_free_shipping_cost_profit.sql
--
-- Accounting fix: free/waived shipping is a customer-facing benefit only.
-- The store still pays the courier cost per governorate
-- (`orders.shipping_cost`), so that absorbed cost must reduce product profit.
--
-- Profit = (subtotal - discount) - product cost
--          - greatest(shipping_cost - shipping_fee, 0)
--
-- Paid shipping remains a pass-through (fee = cost -> zero effect), and
-- collected shipping is never counted as extra profit.
--
-- FULLY IDEMPOTENT: safe to run repeatedly.
-- ============================================================

create or replace function public.admin_dashboard_stats()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_sales           numeric(12,2);
  v_product_revenue numeric(12,2);
  v_shipping_loss   numeric(12,2);
  v_cost            numeric(12,2);
begin
  if coalesce(auth.role(), '') <> 'authenticated' then
    raise exception 'UNAUTHORIZED';
  end if;

  -- Total cash collected from orders (including shipping fees).
  select coalesce(sum(o.total), 0) into v_sales
  from public.orders o
  where o.status <> 'cancelled';

  -- Product revenue net of coupons + shipping cost absorbed on free shipping.
  select coalesce(sum(greatest(o.subtotal - coalesce(o.discount, 0), 0)), 0),
         coalesce(sum(greatest(coalesce(o.shipping_cost, 0) - coalesce(o.shipping_fee, 0), 0)), 0)
    into v_product_revenue, v_shipping_loss
  from public.orders o
  where o.status <> 'cancelled';

  select coalesce(sum(oi.cost_price * oi.quantity), 0) into v_cost
  from public.order_items oi
  join public.orders o on o.id = oi.order_id
  where o.status <> 'cancelled';

  return jsonb_build_object(
    'total_orders',     (select count(*) from public.orders),
    'pending_orders',   (select count(*) from public.orders where status = 'pending'),
    'confirmed_orders', (select count(*) from public.orders where status = 'confirmed'),
    'preparing_orders', (select count(*) from public.orders where status = 'preparing'),
    'shipped_orders',   (select count(*) from public.orders where status = 'shipped'),
    'delivered_orders', (select count(*) from public.orders where status = 'delivered'),
    'cancelled_orders', (select count(*) from public.orders where status = 'cancelled'),
    'total_sales',      v_sales,
    'total_cost',       v_cost,
    'total_profit',     v_product_revenue - v_cost - v_shipping_loss,
    'recent_orders', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', r.id,
            'order_number', r.order_number,
            'customer_name', r.customer_name,
            'total', r.total,
            'status', r.status,
            'created_at', r.created_at
          ) order by r.created_at desc
        ),
        '[]'::jsonb
      )
      from (
        select id, order_number, customer_name, total, status, created_at
        from public.orders
        order by created_at desc
        limit 8
      ) r
    ),
    'sales_last_7_days', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object('day', s.day, 'total', s.total)
          order by s.day
        ),
        '[]'::jsonb
      )
      from (
        select gs::date as day,
               coalesce((
                 select sum(o.total)
                 from public.orders o
                 where o.created_at >= gs::date
                   and o.created_at < gs::date + interval '1 day'
                   and o.status <> 'cancelled'
               ), 0) as total
        from generate_series(
          current_date - 6,
          current_date,
          interval '1 day'
        ) gs
      ) s
    )
  );
end;
$$;

revoke all on function public.admin_dashboard_stats() from public;
grant execute on function public.admin_dashboard_stats() to authenticated;


-- ============================================================
-- SOURCE: 20261224130000_bitora_checkout_drafts.sql
-- ============================================================

-- ============================================================
-- bitora - 22_checkout_drafts.sql
--
-- Saves incomplete checkout forms ("abandoned carts") so the admin
-- can follow up on customers who entered their data but did not
-- finish the order.
--
-- 1) checkout_drafts table: one row per browser draft (draft_key),
--    storing the partial customer form + cart items snapshot.
-- 2) Admin-only RLS: authenticated can read/delete, anon has no
--    direct table access at all.
-- 3) SECURITY DEFINER RPCs:
--      - save_checkout_draft()    -> anon/authenticated upsert by key
--      - convert_checkout_draft() -> mark draft as converted on order
--    Anonymous visitors can only write through these RPCs; they can
--    never read another visitor's saved data.
--
-- FULLY IDEMPOTENT: safe to run repeatedly. Run AFTER sql/21.
-- ============================================================

create extension if not exists pgcrypto;

-- ------------------------------------------------------------
-- 1) checkout_drafts
-- ------------------------------------------------------------
create table if not exists public.checkout_drafts (
  id                     uuid primary key default gen_random_uuid(),
  draft_key              uuid not null unique,
  status                 text not null default 'open'
                           check (status in ('open', 'converted')),
  full_name              text not null default ''
                           check (char_length(full_name) <= 80),
  phone                  text not null default ''
                           check (char_length(phone) <= 20),
  alternate_phone        text not null default ''
                           check (char_length(alternate_phone) <= 20),
  governorate            text not null default ''
                           check (char_length(governorate) <= 60),
  city                   text not null default ''
                           check (char_length(city) <= 60),
  address                text not null default ''
                           check (char_length(address) <= 300),
  notes                  text not null default ''
                           check (char_length(notes) <= 500),
  items                  jsonb not null default '[]'::jsonb
                           check (jsonb_typeof(items) = 'array'),
  subtotal               numeric(12,2) not null default 0
                           check (subtotal >= 0),
  converted_order_number text
                           check (converted_order_number is null
                             or char_length(converted_order_number) <= 40),
  converted_at           timestamptz,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

create index if not exists idx_checkout_drafts_status_updated
  on public.checkout_drafts (status, updated_at desc);

drop trigger if exists checkout_drafts_set_updated_at on public.checkout_drafts;
create trigger checkout_drafts_set_updated_at
  before update on public.checkout_drafts
  for each row execute function public.set_updated_at();

alter table public.checkout_drafts enable row level security;

drop policy if exists "admin_select_checkout_drafts" on public.checkout_drafts;
create policy "admin_select_checkout_drafts"
  on public.checkout_drafts for select to authenticated
  using (true);

drop policy if exists "admin_delete_checkout_drafts" on public.checkout_drafts;
create policy "admin_delete_checkout_drafts"
  on public.checkout_drafts for delete to authenticated
  using (true);

grant select, delete on table public.checkout_drafts to authenticated;
revoke all on table public.checkout_drafts from anon;
revoke all on table public.checkout_drafts from public;

-- ------------------------------------------------------------
-- 2) save_checkout_draft - anonymous upsert by random draft_key
--    (best-effort; no data is returned to the visitor).
-- ------------------------------------------------------------
create or replace function public.save_checkout_draft(
  p_draft_key       uuid,
  p_full_name       text default '',
  p_phone           text default '',
  p_alternate_phone text default '',
  p_governorate     text default '',
  p_city            text default '',
  p_address         text default '',
  p_notes           text default '',
  p_items           jsonb default '[]'::jsonb,
  p_subtotal        numeric default 0
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_items jsonb := case
    when jsonb_typeof(coalesce(p_items, '[]'::jsonb)) = 'array' then p_items
    else '[]'::jsonb
  end;
  v_has_data boolean;
begin
  if p_draft_key is null then
    return jsonb_build_object('ok', false, 'code', 'INVALID_DRAFT_KEY');
  end if;

  if jsonb_array_length(v_items) = 0 then
    return jsonb_build_object('ok', false, 'code', 'EMPTY_CART');
  end if;

  if octet_length(v_items::text) > 50000 then
    return jsonb_build_object('ok', false, 'code', 'ITEMS_TOO_LARGE');
  end if;

  v_has_data := btrim(coalesce(p_full_name, '')) <> ''
    or btrim(coalesce(p_phone, '')) <> ''
    or btrim(coalesce(p_alternate_phone, '')) <> ''
    or btrim(coalesce(p_governorate, '')) <> ''
    or btrim(coalesce(p_city, '')) <> ''
    or btrim(coalesce(p_address, '')) <> ''
    or btrim(coalesce(p_notes, '')) <> '';

  if not v_has_data then
    return jsonb_build_object('ok', false, 'code', 'NO_CUSTOMER_DATA');
  end if;

  insert into public.checkout_drafts (
    draft_key, status, full_name, phone, alternate_phone,
    governorate, city, address, notes, items, subtotal,
    converted_order_number, converted_at, updated_at
  ) values (
    p_draft_key,
    'open',
    left(btrim(coalesce(p_full_name, '')), 80),
    left(btrim(coalesce(p_phone, '')), 20),
    left(btrim(coalesce(p_alternate_phone, '')), 20),
    left(btrim(coalesce(p_governorate, '')), 60),
    left(btrim(coalesce(p_city, '')), 60),
    left(btrim(coalesce(p_address, '')), 300),
    left(btrim(coalesce(p_notes, '')), 500),
    v_items,
    least(greatest(coalesce(p_subtotal, 0), 0), 100000000),
    null,
    null,
    now()
  )
  on conflict (draft_key) do update set
    status                 = 'open',
    full_name              = excluded.full_name,
    phone                  = excluded.phone,
    alternate_phone        = excluded.alternate_phone,
    governorate            = excluded.governorate,
    city                   = excluded.city,
    address                = excluded.address,
    notes                  = excluded.notes,
    items                  = excluded.items,
    subtotal               = excluded.subtotal,
    converted_order_number = null,
    converted_at           = null,
    updated_at             = now();

  return jsonb_build_object('ok', true);
end;
$$;

-- ------------------------------------------------------------
-- 3) convert_checkout_draft - hides the draft once an order is placed
-- ------------------------------------------------------------
create or replace function public.convert_checkout_draft(
  p_draft_key    uuid,
  p_order_number text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if p_draft_key is null then
    return jsonb_build_object('ok', false, 'code', 'INVALID_DRAFT_KEY');
  end if;

  update public.checkout_drafts
     set status                 = 'converted',
         converted_order_number = nullif(
           left(btrim(coalesce(p_order_number, '')), 40), ''
         ),
         converted_at           = now(),
         updated_at             = now()
   where draft_key = p_draft_key;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.save_checkout_draft(
  uuid, text, text, text, text, text, text, text, jsonb, numeric
) from public;
grant execute on function public.save_checkout_draft(
  uuid, text, text, text, text, text, text, text, jsonb, numeric
) to anon, authenticated;

revoke all on function public.convert_checkout_draft(uuid, text) from public;
grant execute on function public.convert_checkout_draft(uuid, text)
  to anon, authenticated;

-- ============================================================
-- SOURCE: 20261224140000_bitora_ensure_shipping_cost_snapshot.sql
-- ============================================================

-- ============================================================
-- bitora - 23_ensure_shipping_cost_snapshot.sql
--
-- Repair migration: ensures the active create_order() RPC stores the
-- courier cost snapshot (`orders.shipping_cost`) even when shipping is
-- waived/free for the customer, and backfills historical orders that
-- were saved with shipping_cost = 0.
--
-- Root cause of zero shipping_cost: if the older 9-arg create_order
-- (from sql/17) is (re)applied after sql/18, orders are created with
-- shipping_cost = 0, so order details / dashboard profit subtract 0
-- for free shipping even though the store pays the governorate fee.
--
-- Existing orders:
--   - paid shipping (shipping_fee > 0): shipping_cost = shipping_fee
--   - free/waived shipping (shipping_fee = 0): estimated from the
--     current governorate fee settings (or base shipping fee)
--
-- FULLY IDEMPOTENT: safe to run repeatedly. Run AFTER sql/22.
-- ============================================================

create extension if not exists pgcrypto;

-- ------------------------------------------------------------
-- 1) Ensure schema columns/constraints exist
-- ------------------------------------------------------------
alter table public.orders
  add column if not exists alternate_phone text,
  add column if not exists shipping_cost numeric(10,2) not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'orders_shipping_cost_check'
  ) then
    alter table public.orders
      add constraint orders_shipping_cost_check
      check (shipping_cost >= 0);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'orders_alternate_phone_check'
  ) then
    alter table public.orders
      add constraint orders_alternate_phone_check
      check (
        alternate_phone is null
        or alternate_phone ~ '^01[0125][0-9]{8}$'
      );
  end if;
end;
$$;

-- ------------------------------------------------------------
-- 2) Backfill orders saved before shipping_cost existed / was stored
-- ------------------------------------------------------------
do $$
declare
  v_mode  text := 'flat';
  v_base  numeric(10,2) := 50;
  v_fees  jsonb := '{}'::jsonb;
  r       record;
  v_cost  numeric(10,2);
begin
  select lower(coalesce(nullif(btrim(value #>> '{}'), ''), 'flat'))
    into v_mode
  from public.settings
  where key = 'shipping_mode'
    and jsonb_typeof(value) = 'string';

  if v_mode is null or v_mode not in ('flat', 'governorates', 'free') then
    v_mode := 'flat';
  end if;

  select (value #>> '{}')::numeric
    into v_base
  from public.settings
  where key = 'shipping_fee'
    and jsonb_typeof(value) in ('number', 'string')
    and (value #>> '{}') ~ '^[0-9]{1,7}(\.[0-9]{1,2})?$';

  v_base := coalesce(v_base, 50);

  select value
    into v_fees
  from public.settings
  where key = 'governorate_fees'
    and jsonb_typeof(value) = 'object';

  v_fees := coalesce(v_fees, '{}'::jsonb);

  for r in
    select id, governorate, shipping_fee
    from public.orders
    where coalesce(shipping_cost, 0) = 0
  loop
    if coalesce(r.shipping_fee, 0) > 0 then
      -- Paid shipping: collected fee equals the courier cost snapshot.
      v_cost := r.shipping_fee;
    elsif v_mode = 'governorates' then
      select (g.value #>> '{}')::numeric
        into v_cost
      from jsonb_each(v_fees) g(key, value)
      where g.key = btrim(coalesce(r.governorate, ''))
        and jsonb_typeof(g.value) in ('number', 'string')
        and (g.value #>> '{}') ~ '^[0-9]{1,7}(\.[0-9]{1,2})?$'
      limit 1;
      v_cost := coalesce(v_cost, v_base);
    else
      v_cost := v_base;
    end if;

    if v_cost is not null and v_cost > 0 then
      update public.orders
         set shipping_cost = v_cost
       where id = r.id
         and coalesce(shipping_cost, 0) = 0;
    end if;
  end loop;
end;
$$;

-- ------------------------------------------------------------
-- 3) Re-apply the authoritative create_order() that stores
--    shipping_cost on every new order.
-- ------------------------------------------------------------
create or replace function public.create_order(
  p_customer_name text,
  p_phone         text,
  p_governorate   text,
  p_city          text,
  p_address       text,
  p_notes         text,
  p_items         jsonb,
  p_coupon_code   text default null,
  p_alternate_phone text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_order_id          uuid;
  v_order_number      text;
  v_subtotal          numeric(12,2) := 0;
  v_item              jsonb;
  v_items             jsonb;
  v_item_count        integer;
  v_product_id        uuid;
  v_size              text;
  v_color             text;
  v_quantity          integer;
  v_product           public.products%rowtype;
  v_size_row          public.product_sizes%rowtype;
  v_sourcing          public.product_sourcing%rowtype;
  v_image_path        text;
  v_all_free_shipping boolean := true;
  v_shipping          numeric(10,2) := 0;
  v_shipping_cost     numeric(10,2) := 0;
  v_shipping_mode     text := 'flat';
  v_base_shipping     numeric(10,2) := 50;
  v_free_threshold    numeric(12,2) := 1000;
  v_gov_fee           numeric(10,2);
  v_discount          numeric(12,2) := 0;
  v_coupon            public.coupons%rowtype;
  v_coupon_code       text := nullif(btrim(coalesce(p_coupon_code, '')), '');
  v_alternate_phone   text := nullif(btrim(coalesce(p_alternate_phone, '')), '');
  v_total             numeric(12,2);
  v_response_items    jsonb := '[]'::jsonb;

  -- validated lines (1-based, sorted by product_id/size/color)
  v_l_pid             uuid[] := '{}';
  v_l_slug            text[] := '{}';
  v_l_name            text[] := '{}';
  v_l_size            text[] := '{}';
  v_l_color           text[] := '{}';
  v_l_qty             integer[] := '{}';
  v_l_unit            numeric(12,2)[] := '{}';
  v_l_regular         numeric(12,2)[] := '{}';
  v_l_subtotal        numeric(12,2)[] := '{}';
  v_l_image           text[] := '{}';
  v_l_cost            numeric(12,2)[] := '{}';
  v_l_platform        text[] := '{}';
  v_l_supplier_url    text[] := '{}';

  -- product states aggregated across lines (1-based, sorted by product id)
  v_s_count           integer := 0;
  v_s_pid             uuid[] := '{}';
  v_s_unit            numeric(12,2)[] := '{}';
  v_s_remaining       integer[] := '{}';
  v_s_regular         numeric(12,2)[] := '{}';
  v_s_tiers           jsonb[] := '{}';
  v_s_bundle_pid      uuid[] := '{}';
  v_s_bundle_price    numeric(12,2)[] := '{}';
  v_s_bundle_share    numeric(12,2)[] := '{}';
  v_s_charge          numeric(12,2)[] := '{}';

  v_idx               integer;
  v_i                 integer;
  v_j                 integer;
  v_k                 integer;
  v_s_idx             integer;
  v_partner_idx       integer;
  v_max_pairs         integer;
  v_best_pairs        integer;
  v_price_without     numeric(12,2);
  v_best_cost         numeric(12,2);
  v_cost_with         numeric(12,2);
  v_pair_cost         numeric(12,2);
  v_unit_sum          numeric(12,2);
  v_share_a           numeric(12,2);
  v_allocated         numeric(12,2);
  v_adjusted          numeric(12,2);
  v_is_last           boolean;
  v_line_count        integer;
  v_seen              integer;
  v_effective_unit    numeric(12,2);

  -- insertion-sort swaps
  v_swap_pid          uuid;
  v_swap_unit         numeric(12,2);
  v_swap_remaining    integer;
  v_swap_regular      numeric(12,2);
  v_swap_tiers        jsonb;
  v_swap_bundle_pid   uuid;
  v_swap_bundle_price numeric(12,2);
  v_swap_bundle_share numeric(12,2);
  v_swap_charge       numeric(12,2);
begin
  -- ---------------- input validation ----------------
  if p_customer_name is null
     or char_length(btrim(p_customer_name)) < 2
     or char_length(p_customer_name) > 80 then
    raise exception 'INVALID_NAME';
  end if;

  if p_phone is null or p_phone !~ '^01[0125][0-9]{8}$' then
    raise exception 'INVALID_PHONE';
  end if;

  if v_alternate_phone is not null
     and v_alternate_phone !~ '^01[0125][0-9]{8}$' then
    raise exception 'INVALID_ALTERNATE_PHONE';
  end if;

  if p_governorate is null
     or char_length(btrim(p_governorate)) = 0
     or char_length(p_governorate) > 60 then
    raise exception 'INVALID_GOVERNORATE';
  end if;

  if p_city is null
     or char_length(btrim(p_city)) < 2
     or char_length(p_city) > 60 then
    raise exception 'INVALID_CITY';
  end if;

  if p_address is null
     or char_length(btrim(p_address)) < 5
     or char_length(p_address) > 300 then
    raise exception 'INVALID_ADDRESS';
  end if;

  if p_notes is not null and char_length(p_notes) > 500 then
    raise exception 'INVALID_NOTES';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'INVALID_ITEMS';
  end if;

  if jsonb_array_length(p_items) < 1 then
    raise exception 'EMPTY_CART';
  end if;

  if jsonb_array_length(p_items) > 20 then
    raise exception 'TOO_MANY_ITEMS';
  end if;

  select jsonb_agg(x order by (x->>'product_id'), (x->>'size'), (x->>'color'))
  into v_items
  from jsonb_array_elements(p_items) as x
  where jsonb_typeof(x) = 'object';

  if v_items is null then
    raise exception 'INVALID_ITEMS';
  end if;

  -- ---------------- create the order shell ----------------
  v_order_number := 'BT-' || lpad(nextval('public.order_number_seq')::text, 6, '0');

  insert into public.orders (
    order_number, customer_name, phone, alternate_phone,
    governorate, city, address, notes, subtotal, total, status
  ) values (
    v_order_number,
    btrim(p_customer_name),
    btrim(p_phone),
    v_alternate_phone,
    btrim(p_governorate),
    btrim(p_city),
    btrim(p_address),
    nullif(btrim(coalesce(p_notes, '')), ''),
    0, 0, 'pending'
  )
  returning id into v_order_id;

  -- ---------------- validate + collect lines ----------------
  v_item_count := jsonb_array_length(v_items);

  for v_idx in 0..v_item_count - 1 loop
    v_item := v_items->v_idx;
    v_product_id := null;
    v_size := null;
    v_color := null;
    v_quantity := null;
    begin
      v_product_id := (v_item->>'product_id')::uuid;
      v_size := btrim(coalesce(v_item->>'size', ''));
      v_color := nullif(btrim(coalesce(v_item->>'color', '')), '');
      v_quantity := (v_item->>'quantity')::int;
    exception when others then
      raise exception 'INVALID_ITEM';
    end;

    if v_size is null or char_length(v_size) < 1 or char_length(v_size) > 10 then
      raise exception 'INVALID_ITEM';
    end if;

    if v_color is not null and char_length(v_color) > 40 then
      raise exception 'INVALID_COLOR';
    end if;

    if v_quantity is null or v_quantity < 1 or v_quantity > 10 then
      raise exception 'INVALID_QUANTITY';
    end if;

    select p.* into v_product
    from public.products p
    where p.id = v_product_id and p.is_active = true;

    if not found then
      raise exception 'PRODUCT_NOT_AVAILABLE';
    end if;

    if not coalesce(v_product.free_shipping, false) then
      v_all_free_shipping := false;
    end if;

    if v_color is not null then
      if not exists (
        select 1 from public.product_colors pc
        where pc.product_id = v_product_id
          and lower(btrim(pc.name)) = lower(v_color)
      ) then
        raise exception 'INVALID_COLOR';
      end if;
    end if;

    select s.* into v_size_row
    from public.product_sizes s
    where s.product_id = v_product_id and s.size = v_size
    for update;

    if not found then
      raise exception 'INVALID_SIZE';
    end if;

    if v_size_row.stock < v_quantity then
      raise exception 'OUT_OF_STOCK:%s|%s', v_product.name, v_size;
    end if;

    update public.product_sizes
    set stock = stock - v_quantity
    where id = v_size_row.id;

    select pi.storage_path into v_image_path
    from public.product_images pi
    where pi.product_id = v_product_id
    order by pi.sort_order asc, pi.created_at asc
    limit 1;

    select * into v_sourcing
    from public.product_sourcing ps
    where ps.product_id = v_product_id;

    v_l_pid := array_append(v_l_pid, v_product_id);
    v_l_slug := array_append(v_l_slug, v_product.slug);
    v_l_name := array_append(v_l_name, v_product.name);
    v_l_size := array_append(v_l_size, v_size);
    v_l_color := array_append(v_l_color, v_color);
    v_l_qty := array_append(v_l_qty, v_quantity);
    v_l_unit := array_append(v_l_unit, round(v_product.price, 2));
    v_l_regular := array_append(
      v_l_regular,
      round(v_product.price * v_quantity, 2)
    );
    v_l_subtotal := array_append(
      v_l_subtotal,
      round(v_product.price * v_quantity, 2)
    );
    v_l_image := array_append(v_l_image, v_image_path);
    v_l_cost := array_append(v_l_cost, coalesce(v_sourcing.cost_price, 0));
    v_l_platform := array_append(v_l_platform, v_sourcing.platform);
    v_l_supplier_url := array_append(v_l_supplier_url, v_sourcing.supplier_url);

    v_s_idx := null;
    for v_j in 1..v_s_count loop
      if v_s_pid[v_j] = v_product_id then
        v_s_idx := v_j;
        exit;
      end if;
    end loop;

    if v_s_idx is null then
      v_s_count := v_s_count + 1;
      v_s_pid := array_append(v_s_pid, v_product_id);
      v_s_unit := array_append(v_s_unit, round(v_product.price, 2));
      v_s_remaining := array_append(v_s_remaining, v_quantity);
      v_s_regular := array_append(
        v_s_regular,
        round(v_product.price * v_quantity, 2)
      );
      v_s_tiers := array_append(
        v_s_tiers,
        case
          when jsonb_typeof(v_product.quantity_tiers) = 'array'
            then v_product.quantity_tiers
          else '[]'::jsonb
        end
      );
      if v_product.bundle_product_id is not null
         and v_product.bundle_product_id <> v_product.id then
        v_s_bundle_pid := array_append(v_s_bundle_pid, v_product.bundle_product_id);
      else
        v_s_bundle_pid := array_append(v_s_bundle_pid, null::uuid);
      end if;
      if v_product.bundle_price is not null
         and v_product.bundle_price > 0 then
        v_s_bundle_price := array_append(
          v_s_bundle_price,
          round(v_product.bundle_price, 2)
        );
      else
        v_s_bundle_price := array_append(
          v_s_bundle_price,
          null::numeric(12,2)
        );
      end if;
      v_s_bundle_share := array_append(v_s_bundle_share, 0::numeric(12,2));
      v_s_charge := array_append(v_s_charge, null::numeric(12,2));
    else
      v_s_remaining[v_s_idx] := v_s_remaining[v_s_idx] + v_quantity;
      v_s_regular[v_s_idx] := round(
        v_s_regular[v_s_idx] + round(v_product.price * v_quantity, 2),
        2
      );
    end if;
  end loop;

  -- ---------------- sort states by product id (mirrors JS engine) ----------------
  for v_i in 2..v_s_count loop
    v_j := v_i;
    while v_j > 1 and v_s_pid[v_j] < v_s_pid[v_j - 1] loop
      v_swap_pid := v_s_pid[v_j - 1];
      v_s_pid[v_j - 1] := v_s_pid[v_j];
      v_s_pid[v_j] := v_swap_pid;

      v_swap_unit := v_s_unit[v_j - 1];
      v_s_unit[v_j - 1] := v_s_unit[v_j];
      v_s_unit[v_j] := v_swap_unit;

      v_swap_remaining := v_s_remaining[v_j - 1];
      v_s_remaining[v_j - 1] := v_s_remaining[v_j];
      v_s_remaining[v_j] := v_swap_remaining;

      v_swap_regular := v_s_regular[v_j - 1];
      v_s_regular[v_j - 1] := v_s_regular[v_j];
      v_s_regular[v_j] := v_swap_regular;

      v_swap_tiers := v_s_tiers[v_j - 1];
      v_s_tiers[v_j - 1] := v_s_tiers[v_j];
      v_s_tiers[v_j] := v_swap_tiers;

      v_swap_bundle_pid := v_s_bundle_pid[v_j - 1];
      v_s_bundle_pid[v_j - 1] := v_s_bundle_pid[v_j];
      v_s_bundle_pid[v_j] := v_swap_bundle_pid;

      v_swap_bundle_price := v_s_bundle_price[v_j - 1];
      v_s_bundle_price[v_j - 1] := v_s_bundle_price[v_j];
      v_s_bundle_price[v_j] := v_swap_bundle_price;

      v_swap_bundle_share := v_s_bundle_share[v_j - 1];
      v_s_bundle_share[v_j - 1] := v_s_bundle_share[v_j];
      v_s_bundle_share[v_j] := v_swap_bundle_share;

      v_swap_charge := v_s_charge[v_j - 1];
      v_s_charge[v_j - 1] := v_s_charge[v_j];
      v_s_charge[v_j] := v_swap_charge;

      v_j := v_j - 1;
    end loop;
  end loop;

  -- ---------------- apply complementary pair bundles ----------------
  for v_i in 1..v_s_count loop
    if v_s_bundle_pid[v_i] is null or v_s_bundle_price[v_i] is null then
      continue;
    end if;

    v_partner_idx := null;
    for v_j in 1..v_s_count loop
      if v_s_pid[v_j] = v_s_bundle_pid[v_i] then
        v_partner_idx := v_j;
        exit;
      end if;
    end loop;

    if v_partner_idx is null or v_partner_idx = v_i then
      continue;
    end if;

    v_max_pairs := least(v_s_remaining[v_i], v_s_remaining[v_partner_idx]);
    if v_max_pairs <= 0 then
      continue;
    end if;

    v_price_without := round(
      public.product_offer_price(
        v_s_unit[v_i], v_s_remaining[v_i], v_s_tiers[v_i]
      ) +
      public.product_offer_price(
        v_s_unit[v_partner_idx],
        v_s_remaining[v_partner_idx],
        v_s_tiers[v_partner_idx]
      ),
      2
    );
    v_best_cost := v_price_without;
    v_best_pairs := 0;

    for v_k in 1..v_max_pairs loop
      v_cost_with := round(
        public.product_offer_price(
          v_s_unit[v_i], v_s_remaining[v_i] - v_k, v_s_tiers[v_i]
        ) +
        public.product_offer_price(
          v_s_unit[v_partner_idx],
          v_s_remaining[v_partner_idx] - v_k,
          v_s_tiers[v_partner_idx]
        ) +
        round(v_k * v_s_bundle_price[v_i], 2),
        2
      );
      -- Strictly better only — ties keep fewer applied pairs (mirrors JS).
      if v_cost_with < v_best_cost then
        v_best_cost := v_cost_with;
        v_best_pairs := v_k;
      end if;
    end loop;

    if v_best_pairs > 0 then
      v_s_remaining[v_i] := v_s_remaining[v_i] - v_best_pairs;
      v_s_remaining[v_partner_idx] :=
        v_s_remaining[v_partner_idx] - v_best_pairs;

      v_pair_cost := round(v_best_pairs * v_s_bundle_price[v_i], 2);
      v_unit_sum := v_s_unit[v_i] + v_s_unit[v_partner_idx];

      if v_unit_sum > 0 then
        v_share_a := round((v_pair_cost * v_s_unit[v_i]) / v_unit_sum, 2);
      else
        v_share_a := round(v_pair_cost / 2, 2);
      end if;

      v_s_bundle_share[v_i] := round(
        v_s_bundle_share[v_i] + v_share_a,
        2
      );
      v_s_bundle_share[v_partner_idx] := round(
        v_s_bundle_share[v_partner_idx] + (v_pair_cost - v_share_a),
        2
      );
    end if;
  end loop;

  -- ---------------- final product charge ----------------
  for v_i in 1..v_s_count loop
    v_s_charge[v_i] := round(
      public.product_offer_price(
        v_s_unit[v_i], v_s_remaining[v_i], v_s_tiers[v_i]
      ) + v_s_bundle_share[v_i],
      2
    );
  end loop;

  -- ---------------- distribute product charge across its lines ----------------
  for v_i in 1..v_s_count loop
    v_line_count := 0;
    for v_idx in 1..v_item_count loop
      if v_l_pid[v_idx] = v_s_pid[v_i] then
        v_line_count := v_line_count + 1;
      end if;
    end loop;

    v_allocated := 0;
    v_seen := 0;
    for v_idx in 1..v_item_count loop
      if v_l_pid[v_idx] <> v_s_pid[v_i] then
        continue;
      end if;
      v_seen := v_seen + 1;
      v_is_last := (v_seen = v_line_count);

      if v_is_last then
        v_adjusted := round(v_s_charge[v_i] - v_allocated, 2);
      elsif v_s_regular[v_i] > 0 then
        v_adjusted := round(
          (v_s_charge[v_i] * v_l_regular[v_idx]) / v_s_regular[v_i],
          2
        );
      else
        v_adjusted := 0;
      end if;

      if v_adjusted < 0 then
        v_adjusted := 0;
      end if;
      v_allocated := round(v_allocated + v_adjusted, 2);
      v_l_subtotal[v_idx] := v_adjusted;
    end loop;
  end loop;

  -- ---------------- insert order items + accumulate subtotal ----------------
  v_subtotal := 0;
  for v_idx in 1..v_item_count loop
    v_subtotal := round(v_subtotal + v_l_subtotal[v_idx], 2);
    if v_l_qty[v_idx] > 0 then
      v_effective_unit := round(v_l_subtotal[v_idx] / v_l_qty[v_idx], 2);
    else
      v_effective_unit := v_l_unit[v_idx];
    end if;

    insert into public.order_items (
      order_id, product_id, product_name, product_slug,
      image_storage_path, size, color, quantity, unit_price, subtotal,
      cost_price, platform, supplier_url
    ) values (
      v_order_id, v_l_pid[v_idx], v_l_name[v_idx], v_l_slug[v_idx],
      v_l_image[v_idx], v_l_size[v_idx], v_l_color[v_idx],
      v_l_qty[v_idx], v_effective_unit, v_l_subtotal[v_idx],
      v_l_cost[v_idx], v_l_platform[v_idx], v_l_supplier_url[v_idx]
    );

    v_response_items := v_response_items || jsonb_build_array(
      jsonb_build_object(
        'name', v_l_name[v_idx],
        'size', v_l_size[v_idx],
        'color', v_l_color[v_idx],
        'quantity', v_l_qty[v_idx],
        'unit_price', v_effective_unit,
        'subtotal', v_l_subtotal[v_idx]
      )
    );
  end loop;

  -- ---------------- shipping fee (admin settings; mirrors src/lib/shipping.ts) ----------------
  select lower(coalesce(nullif(btrim(value #>> '{}'), ''), 'flat'))
    into v_shipping_mode
  from public.settings
  where key = 'shipping_mode'
    and jsonb_typeof(value) = 'string';

  v_shipping_mode := coalesce(v_shipping_mode, 'flat');
  if v_shipping_mode not in ('flat', 'governorates', 'free') then
    v_shipping_mode := 'flat';
  end if;

  select (value #>> '{}')::numeric
    into v_base_shipping
  from public.settings
  where key = 'shipping_fee'
    and jsonb_typeof(value) in ('number', 'string')
    and (value #>> '{}') ~ '^[0-9]{1,7}(\.[0-9]{1,2})?$';

  v_base_shipping := coalesce(v_base_shipping, 50);

  select (value #>> '{}')::numeric
    into v_free_threshold
  from public.settings
  where key = 'free_shipping_threshold'
    and jsonb_typeof(value) in ('number', 'string')
    and (value #>> '{}') ~ '^[0-9]{1,8}(\.[0-9]{1,2})?$';

  v_free_threshold := coalesce(v_free_threshold, 1000);

  -- Normal courier cost before any free-shipping waiver. It is stored
  -- even when the customer pays 0, so profit can subtract the loss.
  if v_shipping_mode = 'governorates' then
    select (g.value #>> '{}')::numeric
      into v_gov_fee
    from public.settings s
    cross join lateral jsonb_each(
      case when jsonb_typeof(s.value) = 'object' then s.value else '{}'::jsonb end
    ) as g(key, value)
    where s.key = 'governorate_fees'
      and g.key = btrim(p_governorate)
      and jsonb_typeof(g.value) in ('number', 'string')
      and (g.value #>> '{}') ~ '^[0-9]{1,7}(\.[0-9]{1,2})?$'
    limit 1;

    v_shipping_cost := coalesce(v_gov_fee, v_base_shipping);
  else
    v_shipping_cost := v_base_shipping;
  end if;

  if v_all_free_shipping then
    v_shipping := 0;
  elsif v_shipping_mode = 'free' then
    v_shipping := 0;
  elsif v_free_threshold > 0 and v_subtotal >= v_free_threshold then
    v_shipping := 0;
  else
    v_shipping := v_shipping_cost;
  end if;

  -- ---------------- coupon (locked + counted atomically) ----------------
  if v_coupon_code is not null then
    select c.* into v_coupon
    from public.coupons c
    where upper(btrim(c.code)) = upper(v_coupon_code)
      and c.is_active = true
    for update;

    if not found then
      raise exception 'COUPON_INVALID';
    end if;

    if v_coupon.expires_at is not null and v_coupon.expires_at < now() then
      raise exception 'COUPON_EXPIRED';
    end if;

    if v_coupon.max_uses is not null and v_coupon.used_count >= v_coupon.max_uses then
      raise exception 'COUPON_EXHAUSTED';
    end if;

    if v_subtotal < v_coupon.min_subtotal then
      raise exception 'COUPON_MIN_SUBTOTAL:%s', v_coupon.min_subtotal;
    end if;

    if v_coupon.type = 'fixed' then
      v_discount := least(v_coupon.value, v_subtotal);
    else
      v_discount := round(v_subtotal * v_coupon.value / 100.0, 2);
    end if;

    v_coupon_code := v_coupon.code;

    update public.coupons
    set used_count = used_count + 1
    where id = v_coupon.id;
  end if;

  -- ---------------- finalize totals ----------------
  v_total := greatest(v_subtotal + v_shipping - v_discount, 0);

  update public.orders
  set subtotal = v_subtotal,
      shipping_fee = v_shipping,
      shipping_cost = v_shipping_cost,
      discount = v_discount,
      coupon_code = v_coupon_code,
      total = v_total
  where id = v_order_id;

  -- ---------------- response ----------------
  return jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_order_number,
    'subtotal', v_subtotal,
    'shipping_fee', v_shipping,
    'discount', v_discount,
    'total', v_total,
    'items', v_response_items
  );
end;
$$;

revoke all on function public.create_order(text, text, text, text, text, text, jsonb, text, text) from public;
grant execute on function public.create_order(text, text, text, text, text, text, jsonb, text, text) to anon, authenticated;
