-- ============================================================
-- bitora — analytics & Meta tracking
--
-- 1) Extend site_visits with attribution + device metadata.
-- 2) analytics_pageviews : per-page dwell time + scroll depth.
-- 3) analytics_events    : funnel / behaviour events (CART, search,
--                          checkout, purchase...).
-- 4) SECURITY DEFINER tracking RPCs (anonymous visitors never get
--    direct table access).
-- 5) Admin-only RPCs for the /admin/analytics dashboard.
--
-- Idempotent: safe to re-run via `supabase db push` / SQL editor.
-- ============================================================

create extension if not exists pgcrypto;

-- ------------------------------------------------------------
-- 1) site_visits — attribution & device columns
-- ------------------------------------------------------------
alter table public.site_visits
  add column if not exists source        text,
  add column if not exists medium        text,
  add column if not exists campaign      text,
  add column if not exists content       text,
  add column if not exists term          text,
  add column if not exists fbclid        text,
  add column if not exists gclid         text,
  add column if not exists device_type   text,
  add column if not exists browser       text,
  add column if not exists os            text,
  add column if not exists screen        text,
  add column if not exists language      text,
  add column if not exists timezone      text,
  add column if not exists referrer_host text;

create index if not exists site_visits_fbclid_idx
  on public.site_visits (fbclid)
  where fbclid is not null;
create index if not exists site_visits_source_idx
  on public.site_visits (source);

-- ------------------------------------------------------------
-- 2) analytics_pageviews — one row per page view
-- ------------------------------------------------------------
create table if not exists public.analytics_pageviews (
  id               uuid primary key,
  visit_id         text not null check (char_length(visit_id) between 8 and 64),
  visitor_id       text not null check (char_length(visitor_id) between 8 and 64),
  path             text not null check (char_length(path) between 1 and 300),
  title            text check (title is null or char_length(title) <= 200),
  referrer         text check (referrer is null or char_length(referrer) <= 500),
  product_id       uuid references public.products(id) on delete set null,
  product_slug     text check (product_slug is null or char_length(product_slug) <= 120),
  duration_seconds integer not null default 0 check (duration_seconds between 0 and 86400),
  max_scroll       integer not null default 0 check (max_scroll between 0 and 100),
  entered_at       timestamptz not null default now(),
  last_seen_at     timestamptz not null default now()
);

create index if not exists analytics_pageviews_entered_idx
  on public.analytics_pageviews (entered_at desc);
create index if not exists analytics_pageviews_visit_idx
  on public.analytics_pageviews (visit_id);
create index if not exists analytics_pageviews_visitor_idx
  on public.analytics_pageviews (visitor_id);
create index if not exists analytics_pageviews_product_idx
  on public.analytics_pageviews (product_id, entered_at desc);
create index if not exists analytics_pageviews_path_idx
  on public.analytics_pageviews (path);

alter table public.analytics_pageviews enable row level security;
-- (deliberately no policies: only SECURITY DEFINER RPCs touch this table)

-- ------------------------------------------------------------
-- 3) analytics_events — funnel & behaviour events
-- ------------------------------------------------------------
create table if not exists public.analytics_events (
  id             uuid primary key,
  visit_id       text check (visit_id is null or char_length(visit_id) between 8 and 64),
  visitor_id     text check (visitor_id is null or char_length(visitor_id) between 8 and 64),
  event_type     text not null check (event_type in (
                   'view_content', 'add_to_cart', 'remove_from_cart',
                   'add_to_wishlist', 'remove_from_wishlist', 'search',
                   'initiate_checkout', 'purchase', 'submit_review'
                 )),
  product_id     uuid references public.products(id) on delete set null,
  product_slug   text check (product_slug is null or char_length(product_slug) <= 120),
  path           text check (path is null or char_length(path) <= 300),
  value          numeric(12,2) check (value is null or value >= 0),
  currency       text not null default 'EGP' check (char_length(currency) = 3),
  metadata       jsonb not null default '{}'::jsonb,
  meta_event_id  text,
  created_at     timestamptz not null default now()
);

create index if not exists analytics_events_created_idx
  on public.analytics_events (created_at desc);
create index if not exists analytics_events_type_idx
  on public.analytics_events (event_type, created_at desc);
create index if not exists analytics_events_visit_idx
  on public.analytics_events (visit_id);
create index if not exists analytics_events_visitor_idx
  on public.analytics_events (visitor_id);
create index if not exists analytics_events_product_idx
  on public.analytics_events (product_id, created_at desc);

alter table public.analytics_events enable row level security;
-- (deliberately no policies: only SECURITY DEFINER RPCs touch this table)

-- Explicit API role grants (new tables do not inherit legacy defaults).
grant select on table public.analytics_pageviews to authenticated, service_role;
grant select on table public.analytics_events    to authenticated, service_role;

-- ------------------------------------------------------------
-- 4) Tracking RPCs
-- ------------------------------------------------------------

-- track_visit_start(): idempotent session start + attribution metadata.
create or replace function public.track_visit_start(
  p_visit_id text,
  p_visitor_id text,
  p_landing_path text default null,
  p_referrer text default null,
  p_source text default null,
  p_medium text default null,
  p_campaign text default null,
  p_content text default null,
  p_term text default null,
  p_fbclid text default null,
  p_gclid text default null,
  p_device_type text default null,
  p_browser text default null,
  p_os text default null,
  p_screen text default null,
  p_language text default null,
  p_timezone text default null,
  p_referrer_host text default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if p_visit_id is null or char_length(p_visit_id) not between 8 and 64 then
    raise exception 'invalid visit_id' using errcode = '22023';
  end if;
  if p_visitor_id is null or char_length(p_visitor_id) not between 8 and 64 then
    raise exception 'invalid visitor_id' using errcode = '22023';
  end if;

  insert into public.site_visits (
    visit_id, visitor_id, landing_path, referrer, source, medium, campaign,
    content, term, fbclid, gclid, device_type, browser, os, screen, language,
    timezone, referrer_host, duration_seconds, entered_at, last_seen_at
  )
  values (
    p_visit_id,
    p_visitor_id,
    left(p_landing_path, 200),
    left(p_referrer, 500),
    left(nullif(btrim(p_source), ''), 100),
    left(nullif(btrim(p_medium), ''), 100),
    left(nullif(btrim(p_campaign), ''), 150),
    left(nullif(btrim(p_content), ''), 150),
    left(nullif(btrim(p_term), ''), 150),
    left(nullif(btrim(p_fbclid), ''), 300),
    left(nullif(btrim(p_gclid), ''), 300),
    left(nullif(btrim(p_device_type), ''), 20),
    left(nullif(btrim(p_browser), ''), 40),
    left(nullif(btrim(p_os), ''), 40),
    left(nullif(btrim(p_screen), ''), 20),
    left(nullif(btrim(p_language), ''), 20),
    left(nullif(btrim(p_timezone), ''), 60),
    left(nullif(btrim(p_referrer_host), ''), 120),
    0,
    now(),
    now()
  )
  on conflict (visit_id) do update
  set landing_path  = coalesce(public.site_visits.landing_path, excluded.landing_path),
      referrer      = coalesce(public.site_visits.referrer, excluded.referrer),
      source        = coalesce(public.site_visits.source, excluded.source),
      medium        = coalesce(public.site_visits.medium, excluded.medium),
      campaign      = coalesce(public.site_visits.campaign, excluded.campaign),
      content       = coalesce(public.site_visits.content, excluded.content),
      term          = coalesce(public.site_visits.term, excluded.term),
      fbclid        = coalesce(public.site_visits.fbclid, excluded.fbclid),
      gclid         = coalesce(public.site_visits.gclid, excluded.gclid),
      device_type   = coalesce(public.site_visits.device_type, excluded.device_type),
      browser       = coalesce(public.site_visits.browser, excluded.browser),
      os            = coalesce(public.site_visits.os, excluded.os),
      screen        = coalesce(public.site_visits.screen, excluded.screen),
      language      = coalesce(public.site_visits.language, excluded.language),
      timezone      = coalesce(public.site_visits.timezone, excluded.timezone),
      referrer_host = coalesce(public.site_visits.referrer_host, excluded.referrer_host),
      last_seen_at  = now();
end;
$$;

-- track_visit_beat(): monotonic session duration heartbeat.
create or replace function public.track_visit_beat(
  p_visit_id text,
  p_visitor_id text,
  p_duration_seconds integer
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if p_visit_id is null or char_length(p_visit_id) not between 8 and 64 then
    raise exception 'invalid visit_id' using errcode = '22023';
  end if;
  if p_visitor_id is null or char_length(p_visitor_id) not between 8 and 64 then
    raise exception 'invalid visitor_id' using errcode = '22023';
  end if;
  if p_duration_seconds is null
     or p_duration_seconds < 0
     or p_duration_seconds > 86400 then
    raise exception 'invalid duration_seconds' using errcode = '22023';
  end if;

  update public.site_visits
  set duration_seconds = greatest(duration_seconds, p_duration_seconds),
      last_seen_at = now()
  where visit_id = p_visit_id
    and visitor_id = p_visitor_id;
end;
$$;

-- track_pageview(): 'start' inserts, 'update' moves dwell time/scroll monotonically.
create or replace function public.track_pageview(
  p_event text,
  p_pageview_id uuid,
  p_visit_id text,
  p_visitor_id text,
  p_path text default null,
  p_title text default null,
  p_referrer text default null,
  p_product_id uuid default null,
  p_product_slug text default null,
  p_duration_seconds integer default 0,
  p_max_scroll integer default 0
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_product_id uuid;
  v_path       text;
  v_slug       text;
begin
  if p_pageview_id is null then
    raise exception 'invalid pageview_id' using errcode = '22023';
  end if;
  if p_visit_id is null or char_length(p_visit_id) not between 8 and 64 then
    raise exception 'invalid visit_id' using errcode = '22023';
  end if;
  if p_visitor_id is null or char_length(p_visitor_id) not between 8 and 64 then
    raise exception 'invalid visitor_id' using errcode = '22023';
  end if;

  if p_event = 'start' then
    v_path := btrim(coalesce(p_path, ''));
    if char_length(v_path) = 0 then
      raise exception 'invalid path' using errcode = '22023';
    end if;
    v_slug := nullif(left(btrim(coalesce(p_product_slug, '')), 120), '');

    if p_product_id is not null then
      select p.id into v_product_id
      from public.products p
      where p.id = p_product_id;
    end if;
    if v_product_id is null and v_slug is not null then
      select p.id into v_product_id
      from public.products p
      where p.slug = v_slug
      limit 1;
    end if;

    insert into public.analytics_pageviews (
      id, visit_id, visitor_id, path, title, referrer, product_id, product_slug,
      duration_seconds, max_scroll, entered_at, last_seen_at
    )
    values (
      p_pageview_id,
      p_visit_id,
      p_visitor_id,
      left(v_path, 300),
      nullif(left(btrim(coalesce(p_title, '')), 200), ''),
      nullif(left(btrim(coalesce(p_referrer, '')), 500), ''),
      v_product_id,
      v_slug,
      0,
      0,
      now(),
      now()
    )
    on conflict (id) do nothing;

  elsif p_event = 'update' then
    if p_duration_seconds is null
       or p_duration_seconds < 0
       or p_duration_seconds > 86400 then
      raise exception 'invalid duration_seconds' using errcode = '22023';
    end if;
    if p_max_scroll is null or p_max_scroll < 0 or p_max_scroll > 100 then
      raise exception 'invalid max_scroll' using errcode = '22023';
    end if;

    update public.analytics_pageviews
    set duration_seconds = greatest(duration_seconds, p_duration_seconds),
        max_scroll = greatest(max_scroll, p_max_scroll),
        last_seen_at = now()
    where id = p_pageview_id
      and visit_id = p_visit_id
      and visitor_id = p_visitor_id;

  else
    raise exception 'invalid pageview event' using errcode = '22023';
  end if;
end;
$$;

-- track_analytics_event(): insert once per client-generated event id.
create or replace function public.track_analytics_event(
  p_event_id uuid,
  p_visit_id text,
  p_visitor_id text,
  p_event_type text,
  p_product_id uuid default null,
  p_product_slug text default null,
  p_path text default null,
  p_value numeric default null,
  p_currency text default 'EGP',
  p_metadata jsonb default '{}'::jsonb,
  p_meta_event_id text default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_product_id uuid;
  v_slug       text;
  v_metadata   jsonb := coalesce(p_metadata, '{}'::jsonb);
  v_currency   text;
begin
  if p_event_id is null then
    raise exception 'invalid event_id' using errcode = '22023';
  end if;

  if coalesce(p_event_type, '') not in (
    'view_content', 'add_to_cart', 'remove_from_cart',
    'add_to_wishlist', 'remove_from_wishlist', 'search',
    'initiate_checkout', 'purchase', 'submit_review'
  ) then
    raise exception 'invalid event_type' using errcode = '22023';
  end if;

  if p_visit_id is not null
     and char_length(btrim(p_visit_id)) > 0
     and char_length(btrim(p_visit_id)) not between 8 and 64 then
    raise exception 'invalid visit_id' using errcode = '22023';
  end if;
  if p_visitor_id is not null
     and char_length(btrim(p_visitor_id)) > 0
     and char_length(btrim(p_visitor_id)) not between 8 and 64 then
    raise exception 'invalid visitor_id' using errcode = '22023';
  end if;
  if p_value is not null and (p_value < 0 or p_value > 10000000) then
    raise exception 'invalid value' using errcode = '22023';
  end if;

  if jsonb_typeof(v_metadata) <> 'object' or pg_column_size(v_metadata) > 8192 then
    v_metadata := '{}'::jsonb;
  end if;

  v_slug := nullif(left(btrim(coalesce(p_product_slug, '')), 120), '');
  if p_product_id is not null then
    select p.id into v_product_id
    from public.products p
    where p.id = p_product_id;
  end if;
  if v_product_id is null and v_slug is not null then
    select p.id into v_product_id
    from public.products p
    where p.slug = v_slug
    limit 1;
  end if;

  v_currency := case
    when char_length(btrim(coalesce(p_currency, ''))) = 3
      then upper(btrim(p_currency))
    else 'EGP'
  end;

  insert into public.analytics_events (
    id, visit_id, visitor_id, event_type, product_id, product_slug, path,
    value, currency, metadata, meta_event_id, created_at
  )
  values (
    p_event_id,
    nullif(left(btrim(coalesce(p_visit_id, '')), 64), ''),
    nullif(left(btrim(coalesce(p_visitor_id, '')), 64), ''),
    p_event_type,
    v_product_id,
    v_slug,
    nullif(left(btrim(coalesce(p_path, '')), 300), ''),
    p_value,
    v_currency,
    v_metadata,
    left(nullif(btrim(coalesce(p_meta_event_id, '')), ''), 100),
    now()
  )
  on conflict (id) do nothing;
end;
$$;

revoke all on function public.track_visit_start(text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text) from public;
grant execute on function public.track_visit_start(text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text)
  to anon, authenticated, service_role;

revoke all on function public.track_visit_beat(text, text, integer) from public;
grant execute on function public.track_visit_beat(text, text, integer)
  to anon, authenticated, service_role;

revoke all on function public.track_pageview(text, uuid, text, text, text, text, text, uuid, text, integer, integer) from public;
grant execute on function public.track_pageview(text, uuid, text, text, text, text, text, uuid, text, integer, integer)
  to anon, authenticated, service_role;

revoke all on function public.track_analytics_event(uuid, text, text, text, uuid, text, text, numeric, text, jsonb, text) from public;
grant execute on function public.track_analytics_event(uuid, text, text, text, uuid, text, text, numeric, text, jsonb, text)
  to anon, authenticated, service_role;

-- ------------------------------------------------------------
-- 5) Admin-only analytics RPCs (authenticated dashboard only)
-- ------------------------------------------------------------

create or replace function public.admin_analytics_overview(p_days integer default 7)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_days   integer := greatest(1, least(coalesce(p_days, 7), 90));
  v_start  timestamptz := date_trunc('day', now()) - make_interval(days => v_days - 1);
begin
  if coalesce(auth.role(), '') <> 'authenticated' then
    raise exception 'UNAUTHORIZED';
  end if;

  return (
    with
    visits as (
      select sv.* from public.site_visits sv where sv.entered_at >= v_start
    ),
    pageviews as (
      select pv.* from public.analytics_pageviews pv where pv.entered_at >= v_start
    ),
    events as (
      select ev.* from public.analytics_events ev where ev.created_at >= v_start
    ),
    visits_per_pv as (
      select sv.visit_id, count(pv.id)::int as page_count
      from visits sv
      left join pageviews pv on pv.visit_id = sv.visit_id
      group by sv.visit_id
    ),
    pv_by_visit as (
      select pv.visit_id, count(*)::int as pageviews
      from pageviews pv
      group by pv.visit_id
    ),
    ev_by_visit as (
      select ev.visit_id,
             count(*) filter (where ev.event_type = 'purchase')::int as purchases,
             coalesce(sum(case when ev.event_type = 'purchase' then ev.value else 0 end), 0) as purchase_value
      from events ev
      where ev.visit_id is not null
      group by ev.visit_id
    ),
    kpi as (
      select
        (select count(distinct visitor_id)::int from visits) as visitors,
        (select count(*)::int from visits) as visits,
        (select count(*)::int from pageviews) as pageviews,
        (select coalesce(round(avg(duration_seconds)), 0)::int from visits) as avg_visit_duration_seconds,
        (select coalesce(round(avg(duration_seconds)), 0)::int from pageviews) as avg_page_duration_seconds,
        (select coalesce(round(avg(max_scroll)), 0)::int from pageviews) as avg_scroll,
        coalesce(round((select count(*)::numeric from pageviews) / nullif((select count(*) from visits), 0), 1), 0) as pages_per_visit,
        (select coalesce(round(100.0 * count(*) filter (where page_count <= 1) / nullif(count(*), 0), 1), 0) from visits_per_pv) as bounce_rate,
        (select count(*)::int from pageviews where product_id is not null) as product_views,
        (select count(distinct visitor_id)::int from pageviews where product_id is not null) as product_viewers,
        (select count(*)::int from events where event_type = 'add_to_cart') as add_to_cart,
        (select count(*)::int from events where event_type = 'add_to_wishlist') as add_to_wishlist,
        (select count(*)::int from events where event_type = 'initiate_checkout') as initiate_checkout,
        (select count(*)::int from events where event_type = 'purchase') as purchases,
        (select coalesce(sum(value), 0) from events where event_type = 'purchase') as purchase_value,
        (select count(*)::int from events) as events_total,
        (select count(*)::int from visits where fbclid is not null or lower(coalesce(source, '')) = 'meta') as meta_visits,
        coalesce(round(100.0 * (select count(*) from events where event_type = 'purchase') / nullif((select count(*) from visits), 0), 1), 0) as conversion_rate
    ),
    daily_visits as (
      select entered_at::date as day, count(*)::int as visits, count(distinct visitor_id)::int as visitors
      from visits group by 1
    ),
    daily_pv as (
      select entered_at::date as day, count(*)::int as pageviews
      from pageviews group by 1
    ),
    daily_purchases as (
      select created_at::date as day, count(*)::int as purchases, coalesce(sum(value), 0) as purchase_value
      from events where event_type = 'purchase' group by 1
    ),
    daily as (
      select coalesce(jsonb_agg(jsonb_build_object(
        'day', to_char(d.day, 'YYYY-MM-DD'),
        'visitors', coalesce(dv.visitors, 0),
        'visits', coalesce(dv.visits, 0),
        'pageviews', coalesce(dp.pageviews, 0),
        'purchases', coalesce(dpu.purchases, 0),
        'purchase_value', coalesce(dpu.purchase_value, 0)
      ) order by d.day), '[]'::jsonb) as data
      from (
        select generate_series(v_start::date, current_date, interval '1 day')::date as day
      ) d
      left join daily_visits dv on dv.day = d.day
      left join daily_pv dp on dp.day = d.day
      left join daily_purchases dpu on dpu.day = d.day
    ),
    funnel as (
      select jsonb_build_object(
        'product_views', k.product_views,
        'product_viewers', k.product_viewers,
        'add_to_cart', k.add_to_cart,
        'add_to_cart_visitors', (select count(distinct visitor_id)::int from events where event_type = 'add_to_cart' and visitor_id is not null),
        'initiate_checkout', k.initiate_checkout,
        'initiate_checkout_visitors', (select count(distinct visitor_id)::int from events where event_type = 'initiate_checkout' and visitor_id is not null),
        'purchases', k.purchases,
        'purchase_visitors', (select count(distinct visitor_id)::int from events where event_type = 'purchase' and visitor_id is not null),
        'purchase_value', k.purchase_value
      ) as data
      from kpi k
    ),
    top_products as (
      select coalesce(jsonb_agg(jsonb_build_object(
        'product_id', t.product_id,
        'slug', t.slug,
        'name', t.name,
        'views', t.views,
        'unique_visitors', t.unique_visitors,
        'avg_duration_seconds', t.avg_duration_seconds,
        'total_duration_seconds', t.total_duration_seconds,
        'avg_scroll', t.avg_scroll,
        'add_to_cart', t.add_to_cart,
        'wishlist_adds', t.wishlist_adds
      ) order by t.views desc), '[]'::jsonb) as data
      from (
        select pv.product_id,
               p.slug,
               p.name,
               count(*)::int as views,
               count(distinct pv.visitor_id)::int as unique_visitors,
               coalesce(round(avg(pv.duration_seconds)), 0)::int as avg_duration_seconds,
               coalesce(sum(pv.duration_seconds), 0)::int as total_duration_seconds,
               coalesce(round(avg(pv.max_scroll)), 0)::int as avg_scroll,
               (select count(*)::int from events e where e.product_id = pv.product_id and e.event_type = 'add_to_cart') as add_to_cart,
               (select count(*)::int from events e where e.product_id = pv.product_id and e.event_type = 'add_to_wishlist') as wishlist_adds
        from pageviews pv
        join public.products p on p.id = pv.product_id
        where pv.product_id is not null
        group by pv.product_id, p.slug, p.name
        order by count(*) desc
        limit 20
      ) t
    ),
    sources as (
      select coalesce(jsonb_agg(jsonb_build_object(
        'source', s.source,
        'medium', s.medium,
        'campaign', s.campaign,
        'visits', s.visits,
        'visitors', s.visitors,
        'pageviews', s.pageviews,
        'meta_visits', s.meta_visits,
        'purchases', s.purchases,
        'purchase_value', s.purchase_value
      ) order by s.visits desc), '[]'::jsonb) as data
      from (
        select coalesce(nullif(btrim(v.source), ''), 'direct') as source,
               nullif(btrim(v.medium), '') as medium,
               nullif(btrim(v.campaign), '') as campaign,
               count(*)::int as visits,
               count(distinct v.visitor_id)::int as visitors,
               coalesce(sum(coalesce(pb.pageviews, 0)), 0)::int as pageviews,
               count(*) filter (where nullif(btrim(v.fbclid), '') is not null)::int as meta_visits,
               coalesce(sum(coalesce(eb.purchases, 0)), 0)::int as purchases,
               coalesce(sum(coalesce(eb.purchase_value, 0)), 0) as purchase_value
        from visits v
        left join pv_by_visit pb on pb.visit_id = v.visit_id
        left join ev_by_visit eb on eb.visit_id = v.visit_id
        group by 1, 2, 3
        order by count(*) desc
        limit 20
      ) s
    ),
    device_types as (
      select coalesce(jsonb_agg(jsonb_build_object(
        'label', d.device_type, 'visits', d.visits, 'visitors', d.visitors
      ) order by d.visits desc), '[]'::jsonb) as data
      from (
        select coalesce(nullif(btrim(v.device_type), ''), 'unknown') as device_type,
               count(*)::int as visits,
               count(distinct v.visitor_id)::int as visitors
        from visits v group by 1
      ) d
    ),
    browsers as (
      select coalesce(jsonb_agg(jsonb_build_object(
        'label', b.browser, 'visits', b.visits, 'visitors', b.visitors
      ) order by b.visits desc), '[]'::jsonb) as data
      from (
        select coalesce(nullif(btrim(v.browser), ''), 'unknown') as browser,
               count(*)::int as visits,
               count(distinct v.visitor_id)::int as visitors
        from visits v group by 1
      ) b
    ),
    os_list as (
      select coalesce(jsonb_agg(jsonb_build_object(
        'label', o.os, 'visits', o.visits, 'visitors', o.visitors
      ) order by o.visits desc), '[]'::jsonb) as data
      from (
        select coalesce(nullif(btrim(v.os), ''), 'unknown') as os,
               count(*)::int as visits,
               count(distinct v.visitor_id)::int as visitors
        from visits v group by 1
      ) o
    ),
    pages as (
      select coalesce(jsonb_agg(jsonb_build_object(
        'path', pg.path,
        'views', pg.views,
        'unique_visitors', pg.unique_visitors,
        'avg_duration_seconds', pg.avg_duration_seconds,
        'avg_scroll', pg.avg_scroll
      ) order by pg.views desc), '[]'::jsonb) as data
      from (
        select pv.path,
               count(*)::int as views,
               count(distinct pv.visitor_id)::int as unique_visitors,
               coalesce(round(avg(pv.duration_seconds)), 0)::int as avg_duration_seconds,
               coalesce(round(avg(pv.max_scroll)), 0)::int as avg_scroll
        from pageviews pv
        group by pv.path
        order by count(*) desc
        limit 20
      ) pg
    ),
    events_summary as (
      select coalesce(jsonb_agg(jsonb_build_object(
        'event_type', e.event_type,
        'count', e.cnt,
        'unique_visitors', e.unique_visitors,
        'purchase_value', e.purchase_value
      ) order by e.cnt desc), '[]'::jsonb) as data
      from (
        select ev.event_type,
               count(*)::int as cnt,
               count(distinct ev.visitor_id)::int as unique_visitors,
               coalesce(sum(case when ev.event_type = 'purchase' then ev.value else 0 end), 0) as purchase_value
        from events ev
        group by ev.event_type
        order by count(*) desc
      ) e
    )
    select jsonb_build_object(
      'days', v_days,
      'range_start', to_char(v_start, 'YYYY-MM-DD'),
      'range_end', to_char(current_date, 'YYYY-MM-DD'),
      'kpis', (select to_jsonb(k) from kpi k),
      'daily', (select data from daily),
      'funnel', (select data from funnel),
      'top_products', (select data from top_products),
      'sources', (select data from sources),
      'devices', (select data from device_types),
      'browsers', (select data from browsers),
      'operating_systems', (select data from os_list),
      'pages', (select data from pages),
      'events', (select data from events_summary)
    )
  );
end;
$$;

create or replace function public.admin_analytics_sessions(p_limit integer default 50)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 50), 200));
begin
  if coalesce(auth.role(), '') <> 'authenticated' then
    raise exception 'UNAUTHORIZED';
  end if;

  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'visit_id', s.visit_id,
      'visitor_id', s.visitor_id,
      'entered_at', s.entered_at,
      'last_seen_at', s.last_seen_at,
      'duration_seconds', s.duration_seconds,
      'landing_path', s.landing_path,
      'referrer', s.referrer,
      'referrer_host', s.referrer_host,
      'source', s.source,
      'medium', s.medium,
      'campaign', s.campaign,
      'content', s.content,
      'term', s.term,
      'fbclid', s.fbclid,
      'gclid', s.gclid,
      'device_type', s.device_type,
      'browser', s.browser,
      'os', s.os,
      'screen', s.screen,
      'language', s.language,
      'timezone', s.timezone,
      'page_count', (select count(*)::int from public.analytics_pageviews pv where pv.visit_id = s.visit_id),
      'event_count', (select count(*)::int from public.analytics_events ev where ev.visit_id = s.visit_id),
      'purchase_value', (select coalesce(sum(ev.value), 0) from public.analytics_events ev where ev.visit_id = s.visit_id and ev.event_type = 'purchase'),
      'pages', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', pg.id,
          'path', pg.path,
          'title', pg.title,
          'product_id', pg.product_id,
          'product_slug', pg.product_slug,
          'product_name', pg.product_name,
          'duration_seconds', pg.duration_seconds,
          'max_scroll', pg.max_scroll,
          'entered_at', pg.entered_at
        ) order by pg.entered_at asc), '[]'::jsonb)
        from (
          select pv.id, pv.path, pv.title, pv.product_id, pv.product_slug,
                 p.name as product_name, pv.duration_seconds, pv.max_scroll, pv.entered_at
          from public.analytics_pageviews pv
          left join public.products p on p.id = pv.product_id
          where pv.visit_id = s.visit_id
          order by pv.entered_at asc
          limit 100
        ) pg
      ),
      'events', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', ev.id,
          'event_type', ev.event_type,
          'product_id', ev.product_id,
          'product_slug', ev.product_slug,
          'path', ev.path,
          'value', ev.value,
          'currency', ev.currency,
          'metadata', ev.metadata,
          'created_at', ev.created_at
        ) order by ev.created_at asc), '[]'::jsonb)
        from (
          select e.*
          from public.analytics_events e
          where e.visit_id = s.visit_id
          order by e.created_at asc
          limit 100
        ) ev
      )
    ) order by s.entered_at desc), '[]'::jsonb)
    from (
      select sv.*
      from public.site_visits sv
      order by sv.entered_at desc
      limit v_limit
    ) s
  );
end;
$$;

revoke all on function public.admin_analytics_overview(integer) from public;
grant execute on function public.admin_analytics_overview(integer) to authenticated;

revoke all on function public.admin_analytics_sessions(integer) from public;
grant execute on function public.admin_analytics_sessions(integer) to authenticated;
