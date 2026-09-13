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
