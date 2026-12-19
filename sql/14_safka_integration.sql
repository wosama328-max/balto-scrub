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
