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
