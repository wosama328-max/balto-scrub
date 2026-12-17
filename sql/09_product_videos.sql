-- ============================================================
-- bitora — product_videos
--
-- Admin-managed product videos. Files live in the existing
-- `product-images` Storage bucket under `videos/{product_id}/...`
-- (the bucket is public-read with admin-only writes, so no new
-- Storage policies are required).
-- ============================================================

create table if not exists public.product_videos (
  id           uuid primary key default gen_random_uuid(),
  product_id   uuid not null references public.products(id) on delete cascade,
  storage_path text not null,
  title        text,
  sort_order   integer not null default 0,
  created_at   timestamptz not null default now()
);

create index if not exists idx_product_videos_product
  on public.product_videos(product_id, sort_order);

alter table public.product_videos enable row level security;

-- ---------- public catalog reads ----------
drop policy if exists "public_select_product_videos" on public.product_videos;
create policy "public_select_product_videos"
  on public.product_videos for select
  using (true);

-- ---------- admin writes ----------
drop policy if exists "admin_insert_product_videos" on public.product_videos;
create policy "admin_insert_product_videos"
  on public.product_videos for insert to authenticated
  with check (true);

drop policy if exists "admin_update_product_videos" on public.product_videos;
create policy "admin_update_product_videos"
  on public.product_videos for update to authenticated
  using (true) with check (true);

drop policy if exists "admin_delete_product_videos" on public.product_videos;
create policy "admin_delete_product_videos"
  on public.product_videos for delete to authenticated
  using (true);

-- Explicit API role grants: new tables do not inherit the legacy
-- default privileges on the hosted project.
grant select on table public.product_videos to anon;
grant select, insert, update, delete
  on table public.product_videos
  to authenticated, service_role;
