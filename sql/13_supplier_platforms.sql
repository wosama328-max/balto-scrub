-- ============================================================
-- bitora — 13_supplier_platforms.sql
--
-- Admin-managed supplier platforms:
--   platforms are stored in settings.product_platforms (defaults:
--   tajer / safqa) and can be extended from /admin/settings.
--
-- Removes the hard-coded `platform in ('tajer', 'safqa')` check on
-- product_sourcing and replaces it with a generic non-empty length
-- check. order_items.platform is already plain text.
--
-- FULLY IDEMPOTENT: safe to run repeatedly. Run AFTER sql/08.
-- ============================================================

do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = to_regclass('public.product_sourcing')
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%platform%'
  loop
    execute format(
      'alter table public.product_sourcing drop constraint %I',
      c.conname
    );
  end loop;
end $$;

alter table public.product_sourcing
  add constraint product_sourcing_platform_check
  check (char_length(btrim(platform)) between 1 and 40);
