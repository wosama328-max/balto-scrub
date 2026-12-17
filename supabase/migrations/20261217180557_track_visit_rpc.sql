-- ============================================================
-- bitora — track_visit_rpc.sql
--
-- Anonymous visit tracking via a SECURITY DEFINER RPC.
--
-- `anon` intentionally has no SELECT policy on site_visits, so a
-- direct PostgREST UPDATE cannot read the columns referenced in
-- its WHERE clause ("permission denied for table site_visits").
-- This RPC performs the insert (start) / monotonic duration update
-- (beat) server-side without exposing visitor rows to the anon role.
-- ============================================================

create or replace function public.track_visit(
  p_event text,
  p_visit_id text,
  p_visitor_id text,
  p_duration_seconds integer,
  p_landing_path text default null,
  p_referrer text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_visit_id is null or char_length(p_visit_id) not between 8 and 64 then
    raise exception 'invalid visit_id' using errcode = '22023';
  end if;
  if p_visitor_id is null or char_length(p_visitor_id) not between 8 and 64 then
    raise exception 'invalid visitor_id' using errcode = '22023';
  end if;

  if p_event = 'start' then
    insert into public.site_visits (
      visit_id,
      visitor_id,
      landing_path,
      referrer,
      duration_seconds,
      entered_at,
      last_seen_at
    )
    values (
      p_visit_id,
      p_visitor_id,
      left(p_landing_path, 200),
      left(p_referrer, 500),
      0,
      now(),
      now()
    )
    on conflict (visit_id) do nothing;

  elsif p_event = 'beat' then
    if p_duration_seconds is null
       or p_duration_seconds < 0
       or p_duration_seconds > 86400 then
      raise exception 'invalid duration_seconds' using errcode = '22023';
    end if;

    -- Only ever moves duration forward (client retries / clock skew
    -- must not shrink a stored duration).
    update public.site_visits
    set duration_seconds = p_duration_seconds,
        last_seen_at = now()
    where visit_id = p_visit_id
      and visitor_id = p_visitor_id
      and duration_seconds < p_duration_seconds;

  else
    raise exception 'invalid visit event' using errcode = '22023';
  end if;
end;
$$;

revoke all on function public.track_visit(text, text, text, integer, text, text) from public;
grant execute on function public.track_visit(text, text, text, integer, text, text)
  to anon, authenticated, service_role;
