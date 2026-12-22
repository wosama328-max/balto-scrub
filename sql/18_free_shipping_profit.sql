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
