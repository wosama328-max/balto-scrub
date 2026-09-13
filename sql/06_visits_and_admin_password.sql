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
