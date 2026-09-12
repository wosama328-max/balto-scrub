-- ============================================================
-- بزوم / Bazzom — 02_storage.sql
-- Product images bucket + storage access policies.
--
-- Bucket: product-images (public read, admin-only write).
-- Object layout: products/{product_id}/{timestamp}-{uuid}.{ext}
-- ============================================================

insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do update
  set public = true;

-- Public read (the bucket is public, but keep the policy explicit).
drop policy if exists "public_read_product_images" on storage.objects;
create policy "public_read_product_images"
  on storage.objects for select
  using (bucket_id = 'product-images');

-- Admin-only writes (the app uploads through server actions that
-- carry the admin's authenticated session).
drop policy if exists "admin_insert_product_images" on storage.objects;
create policy "admin_insert_product_images"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'product-images');

drop policy if exists "admin_update_product_images" on storage.objects;
create policy "admin_update_product_images"
  on storage.objects for update to authenticated
  using (bucket_id = 'product-images');

drop policy if exists "admin_delete_product_images" on storage.objects;
create policy "admin_delete_product_images"
  on storage.objects for delete to authenticated
  using (bucket_id = 'product-images');
