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
  platform      text not null check (char_length(btrim(platform)) between 1 and 40),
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
