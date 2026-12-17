-- ============================================================
-- bitora — fix_kids_blocks_image.sql
--
-- The demo photo used for "kids-building-blocks-set" was removed
-- from Unsplash (404), which made next/image log upstream failures.
-- Replace it with a working kids building-blocks photo.
-- ============================================================

update public.product_images
set storage_path = 'https://images.unsplash.com/photo-1587654780291-39c9404d746b?q=80&w=900&h=1125&auto=format&fit=crop'
where product_id in (
  select id from public.products where slug = 'kids-building-blocks-set'
);
