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
