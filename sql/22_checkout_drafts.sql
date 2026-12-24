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
