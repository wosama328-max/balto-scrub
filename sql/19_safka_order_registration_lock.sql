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
