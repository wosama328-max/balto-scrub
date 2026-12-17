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


-- ===== 04_seed.sql =====
-- ============================================================
-- bitora — 04_seed.sql (OPTIONAL)
-- Demo dropshipping categories + products (Tajer / Safqa) so you
-- can test the store before adding your own products.
--
-- Products are created WITHOUT images — cards show the branded
-- placeholder until you upload images in /admin/products/[id]/edit.
-- (Run 05_seed_real_images.sql afterwards for demo photos.)
--
-- NOTE: if your project still contains the old medical-clothing
-- demo products, delete them from the admin dashboard assistant
-- or run this once before seeding:
--
--   delete from public.products where slug in (
--     'classic-medical-coat', 'womens-medical-coat',
--     'mens-medical-scrub', 'womens-medical-scrub',
--     'full-scrub-set', 'medical-work-uniform'
--   );
--   (product_images / product_sizes / product_sourcing cascade)
-- ============================================================

-- ------------------------------------------------------------
-- Categories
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
-- Products
-- ------------------------------------------------------------
insert into public.products (
  name, slug, description, category_id, material, gender, fit, usage_note,
  price, old_price, is_active, featured
)
select
  v.name, v.slug, v.description, c.id, v.material, v.gender, v.fit, v.usage_note,
  v.price, v.old_price, true, v.featured
from (values
  (
    'سماعة بلوتوث لاسلكية برو',
    'wireless-bluetooth-headphones-pro',
    'سماعة لاسلكية بتقنية بلوتوث 5.3 وعزل إلغاء الضوضاء، بطارية تدوم حتى 30 ساعة مع علبة الشحن، مناسبة للمكالمات والموسيقى والرياضة.',
    'electronics', 'بلاستيك ABS', 'للجميع', 'Over-ear', 'مكالمات / موسيقى / رياضة',
    650.00, 850.00, true
  ),
  (
    'ساعة ذكية رياضي',
    'smart-sports-watch',
    'ساعة ذكية بشاشة AMOLED ومتابعة النبض والأكسجين والخطوات، مقاومة للماء وبطارية تدوم أيام، متوافقة مع أندرويد و iOS.',
    'electronics', 'سيليكون / ألومنيوم', 'للجميع', 'رياضي', 'لياقة / متابعة صحية',
    780.00, 990.00, true
  ),
  (
    'منظم مطبخ متعدد الاستخدامات',
    'multifunction-kitchen-organizer',
    'منظم مطبخ عملي بعدة أدراج وأقسام لترتيب الأدوات والبهارات، خامة متينة سهلة التنظيف بتصميم يوفر مساحة الرخامة.',
    'home-kitchen', 'بلاستيك عالي الجودة', 'منزلي', 'عصري', 'تنظيم المطبخ',
    320.00, null::numeric, false
  ),
  (
    'حقيبة ظهر عصرية مقاومة للماء',
    'waterproof-laptop-backpack',
    'شنطة ظهر أنيقة بخامة مقاومة للماء وجيب مبطن للابتوب حتى 15.6 بوصة ومنفذ USB، مناسبة للعمل والسفر والجامعة.',
    'fashion', 'بوليستر مقاوم للماء', 'للجميع', 'Regular', 'عمل / سفر / جامعة',
    520.00, 650.00, true
  ),
  (
    'طقم عناية بالبشرة 4 قطع',
    'skincare-routine-set',
    'طقم عناية يومي يشمل غسول وترطيب وسيروم وحماية شمسية بمكونات لطيفة تناسب أغلب أنواع البشرة.',
    'beauty', 'مكونات طبيعية', 'للجميع', 'طقم عناية', 'بشرة / ترطيب / حماية',
    430.00, 550.00, false
  ),
  (
    'دمبل رياضي قابل للتعديل',
    'adjustable-dumbbell-set',
    'دمبل قابل لتعديل الوزن مناسب للتمرين المنزلي وتقوية عضلات الذراع والكتف، بقبضة مانعة للانزلاق.',
    'sports', 'معدن / مطاط', 'للجميع', 'رياضي', 'تمارين منزلية',
    690.00, 820.00, false
  ),
  (
    'لعبة تركيب تعليمية للأطفال',
    'kids-building-blocks-set',
    'مجموعة مكعبات بناء ملونة لتنمية المهارات الحركية والذكاء لدى الأطفال، قطع آمنة وخالية من الحواف الحادة.',
    'kids', 'بلاستيك آمن', 'أطفال', 'تعليمي', 'ألعاب / تنمية مهارات',
    280.00, 350.00, true
  ),
  (
    'حامل موبايل للسيارة مغناطيسي',
    'magnetic-car-phone-holder',
    'حامل موبايل مغناطيسي قوي يثبت على فتحة التكييف أو التابلوه، سهل التركيب ويدعم الشحن اللاسلكي.',
    'misc', 'ألومنيوم / مغناطيس', 'للجميع', 'عملي', 'سيارة / يومي',
    210.00, 280.00, false
  )
) as v(name, slug, description, category_slug, material, gender, fit, usage_note, price, old_price, featured)
join public.categories c on c.slug = v.category_slug
on conflict (slug) do nothing;

-- ------------------------------------------------------------
-- Sourcing (dropshipping platform + real cost price + supplier link)
-- Replace the demo URLs with the real product links from Tajer/Safqa.
-- ------------------------------------------------------------
insert into public.product_sourcing (product_id, platform, cost_price, supplier_url, supplier_note)
select p.id, s.platform, s.cost_price, s.supplier_url, s.supplier_note
from public.products p
join (values
  ('wireless-bluetooth-headphones-pro', 'tajer', 420.00, 'https://tajer.com/example/headphones-pro', 'شحن من مستودع القاهرة'),
  ('smart-sports-watch',               'safqa', 510.00, 'https://safqa.com/example/smart-watch',    'متاح بعدة ألوان'),
  ('multifunction-kitchen-organizer',  'tajer', 210.00, 'https://tajer.com/example/kitchen-org',   'توصيل 2-4 أيام'),
  ('waterproof-laptop-backpack',       'safqa', 335.00, 'https://safqa.com/example/backpack',      null),
  ('skincare-routine-set',             'tajer', 275.00, 'https://tajer.com/example/skincare-set',  'تأكد من تاريخ الصلاحية'),
  ('adjustable-dumbbell-set',          'safqa', 470.00, 'https://safqa.com/example/dumbbell',      null),
  ('kids-building-blocks-set',         'tajer', 165.00, 'https://tajer.com/example/kids-blocks',   null),
  ('magnetic-car-phone-holder',        'safqa', 120.00, 'https://safqa.com/example/car-holder',    null)
) as s(slug, platform, cost_price, supplier_url, supplier_note) on s.slug = p.slug
on conflict (product_id) do nothing;

-- ------------------------------------------------------------
-- Sizes / options + stock (default "قياسي" for single-option items)
-- ------------------------------------------------------------
insert into public.product_sizes (product_id, size, stock)
select p.id, s.size, s.stock
from public.products p
join (values
  ('wireless-bluetooth-headphones-pro', 'قياسي', 100),
  ('smart-sports-watch',                'قياسي', 100),
  ('multifunction-kitchen-organizer',   'قياسي', 100),
  ('waterproof-laptop-backpack',        'قياسي', 100),
  ('skincare-routine-set',              'قياسي', 100),
  ('adjustable-dumbbell-set',           'قياسي', 100),
  ('kids-building-blocks-set',          'قياسي', 100),
  ('magnetic-car-phone-holder',         'قياسي', 100)
) as s(slug, size, stock) on s.slug = p.slug
on conflict (product_id, size) do nothing;

-- ------------------------------------------------------------
-- Colors (optional — examples for a couple of products)
-- ------------------------------------------------------------
insert into public.product_colors (product_id, name, hex)
select p.id, col.name, col.hex
from public.products p
join (values
  ('wireless-bluetooth-headphones-pro', 'أسود', '#1A1A1A'),
  ('wireless-bluetooth-headphones-pro', 'أبيض', '#FFFFFF'),
  ('smart-sports-watch',                'أسود', '#1A1A1A'),
  ('smart-sports-watch',                'وردي', '#E8A0B4'),
  ('waterproof-laptop-backpack',        'أسود', '#1A1A1A'),
  ('waterproof-laptop-backpack',        'رمادي', '#9CA3AF')
) as col(slug, name, hex) on col.slug = p.slug
on conflict (product_id, name) do nothing;


-- ===== 05_seed_real_images.sql =====
-- ============================================================
-- bitora — 05_seed_real_images.sql (OPTIONAL)
-- Adds REAL product photography (from Unsplash) to the demo
-- products so you can see the store with real images.
--
-- How it works:
--   product_images.storage_path normally holds Supabase Storage
--   paths, but it also accepts full external URLs (https://...).
--   The app detects http(s) URLs and uses them directly.
--
-- Requires sql/04_seed.sql to have been run (the products must
-- exist). Fully re-runnable: existing images of the demo products
-- are replaced.
-- ============================================================

delete from public.product_images
where product_id in (select id from public.products where slug in (
  'wireless-bluetooth-headphones-pro',
  'smart-sports-watch',
  'multifunction-kitchen-organizer',
  'waterproof-laptop-backpack',
  'skincare-routine-set',
  'adjustable-dumbbell-set',
  'kids-building-blocks-set',
  'magnetic-car-phone-holder'
));

insert into public.product_images (product_id, storage_path, alt, sort_order)
select p.id, u.url, u.alt, u.sort_order
from public.products p
join (values
  ('wireless-bluetooth-headphones-pro', 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?q=80&w=900&h=1125&auto=format&fit=crop', 'سماعة بلوتوث لاسلكية', 0),
  ('smart-sports-watch', 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?q=80&w=900&h=1125&auto=format&fit=crop', 'ساعة ذكية رياضية', 0),
  ('multifunction-kitchen-organizer', 'https://images.unsplash.com/photo-1556911220-bff31c812dba?q=80&w=900&h=1125&auto=format&fit=crop', 'منظم مطبخ', 0),
  ('waterproof-laptop-backpack', 'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?q=80&w=900&h=1125&auto=format&fit=crop', 'حقيبة ظهر عصرية', 0),
  ('skincare-routine-set', 'https://images.unsplash.com/photo-1556228578-8c89e6adf883?q=80&w=900&h=1125&auto=format&fit=crop', 'طقم عناية بالبشرة', 0),
  ('adjustable-dumbbell-set', 'https://images.unsplash.com/photo-1517836357463-d25dfeac3438?q=80&w=900&h=1125&auto=format&fit=crop', 'دمبل رياضي', 0),
  ('kids-building-blocks-set', 'https://images.unsplash.com/photo-1594736797933-d0401ba2fe65?q=80&w=900&h=1125&auto=format&fit=crop', 'لعبة مكعبات أطفال', 0),
  ('magnetic-car-phone-holder', 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?q=80&w=900&h=1125&auto=format&fit=crop', 'حامل موبايل للسيارة', 0)
) as u(slug, url, alt, sort_order) on u.slug = p.slug;

update public.products set sort_order = 0 where slug = 'wireless-bluetooth-headphones-pro';
update public.products set sort_order = 1 where slug = 'smart-sports-watch';
update public.products set sort_order = 2 where slug = 'multifunction-kitchen-organizer';
update public.products set sort_order = 3 where slug = 'waterproof-laptop-backpack';
update public.products set sort_order = 4 where slug = 'skincare-routine-set';
update public.products set sort_order = 5 where slug = 'adjustable-dumbbell-set';
update public.products set sort_order = 6 where slug = 'kids-building-blocks-set';
update public.products set sort_order = 7 where slug = 'magnetic-car-phone-holder';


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
