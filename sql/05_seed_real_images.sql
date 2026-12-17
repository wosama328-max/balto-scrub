-- ============================================================
-- bitora — 05_seed_real_images.sql (OPTIONAL)
-- Adds REAL product photography (from Unsplash) to the demo
-- products so you can see the store with real images.
--
-- How it works:
--   product_images.storage_path normally holds Supabase Storage
--   paths, but it also accepts full external URLs (https://...).
--   The app detects http(s) URLs and uses them directly.
--
-- Requires sql/04_seed.sql to have been run (the products must
-- exist). Fully re-runnable: existing images of the demo products
-- are replaced.
-- ============================================================

delete from public.product_images
where product_id in (select id from public.products where slug in (
  'wireless-bluetooth-headphones-pro',
  'smart-sports-watch',
  'multifunction-kitchen-organizer',
  'waterproof-laptop-backpack',
  'skincare-routine-set',
  'adjustable-dumbbell-set',
  'kids-building-blocks-set',
  'magnetic-car-phone-holder'
));

insert into public.product_images (product_id, storage_path, alt, sort_order)
select p.id, u.url, u.alt, u.sort_order
from public.products p
join (values
  ('wireless-bluetooth-headphones-pro', 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?q=80&w=900&h=1125&auto=format&fit=crop', 'سماعة بلوتوث لاسلكية', 0),
  ('smart-sports-watch', 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?q=80&w=900&h=1125&auto=format&fit=crop', 'ساعة ذكية رياضية', 0),
  ('multifunction-kitchen-organizer', 'https://images.unsplash.com/photo-1556911220-bff31c812dba?q=80&w=900&h=1125&auto=format&fit=crop', 'منظم مطبخ', 0),
  ('waterproof-laptop-backpack', 'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?q=80&w=900&h=1125&auto=format&fit=crop', 'حقيبة ظهر عصرية', 0),
  ('skincare-routine-set', 'https://images.unsplash.com/photo-1556228578-8c89e6adf883?q=80&w=900&h=1125&auto=format&fit=crop', 'طقم عناية بالبشرة', 0),
  ('adjustable-dumbbell-set', 'https://images.unsplash.com/photo-1517836357463-d25dfeac3438?q=80&w=900&h=1125&auto=format&fit=crop', 'دمبل رياضي', 0),
  ('kids-building-blocks-set', 'https://images.unsplash.com/photo-1587654780291-39c9404d746b?q=80&w=900&h=1125&auto=format&fit=crop', 'لعبة مكعبات أطفال', 0),
  ('magnetic-car-phone-holder', 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?q=80&w=900&h=1125&auto=format&fit=crop', 'حامل موبايل للسيارة', 0)
) as u(slug, url, alt, sort_order) on u.slug = p.slug;

update public.products set sort_order = 0 where slug = 'wireless-bluetooth-headphones-pro';
update public.products set sort_order = 1 where slug = 'smart-sports-watch';
update public.products set sort_order = 2 where slug = 'multifunction-kitchen-organizer';
update public.products set sort_order = 3 where slug = 'waterproof-laptop-backpack';
update public.products set sort_order = 4 where slug = 'skincare-routine-set';
update public.products set sort_order = 5 where slug = 'adjustable-dumbbell-set';
update public.products set sort_order = 6 where slug = 'kids-building-blocks-set';
update public.products set sort_order = 7 where slug = 'magnetic-car-phone-holder';
