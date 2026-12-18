-- ============================================================
-- bitora — 12_product_image_color.sql
--
-- Optional per-color product images:
--   product_images.color = the product_colors.name this image
--   belongs to (null = generic image shown for every color).
--
-- FULLY IDEMPOTENT: safe to run repeatedly. Run AFTER sql/01_schema.sql.
-- ============================================================

alter table public.product_images
  add column if not exists color text;

create index if not exists idx_product_images_product_color
  on public.product_images(product_id, color);
