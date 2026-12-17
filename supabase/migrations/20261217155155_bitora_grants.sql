-- ============================================================
-- bitora — bitora_grants.sql
--
-- Explicit privileges for the `anon` / `authenticated` API roles.
-- The hosted project does not inherit Supabase's legacy default
-- privileges for tables created in `public`, so without these
-- grants PostgREST fails with "permission denied for table ...".
--
-- RLS remains the authority for row access; these grants only let
-- the API roles reach the tables/functions under RLS.
-- ============================================================

grant usage on schema public to anon, authenticated, service_role;

-- Admin dashboard: full table access as the authenticated role,
-- scoped by the existing RLS policies (public signups are disabled).
grant all on all tables in schema public to authenticated, service_role;
grant all on all sequences in schema public to authenticated, service_role;

-- Storefront (anonymous visitor) — only the tables the storefront
-- reads and the two intentional public write paths.
grant select on table
  public.categories,
  public.products,
  public.product_sizes,
  public.product_colors,
  public.product_images,
  public.settings,
  public.product_reviews
to anon;

grant insert on table public.product_reviews to anon;
grant insert, update on table public.site_visits to anon;

-- RPCs used by the storefront / checkout / tracking (each function
-- enforces its own checks and runs with definer rights).
grant execute on all functions in schema public to anon, authenticated, service_role;
