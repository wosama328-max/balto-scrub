-- ============================================================
-- بالطو واسكراب / BALTO & SCRUB — 05_seed_real_images.sql (OPTIONAL)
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
--
-- When you upload your OWN photography via the admin dashboard,
-- those images are stored in Supabase Storage instead.
-- ============================================================

-- Replace any existing images for the demo products.
delete from public.product_images
where product_id in (select id from public.products where slug in (
  'classic-medical-coat',
  'womens-medical-coat',
  'mens-medical-scrub',
  'womens-medical-scrub',
  'full-scrub-set',
  'medical-work-uniform'
));

insert into public.product_images (product_id, storage_path, alt, sort_order)
select p.id, u.url, u.alt, u.sort_order
from public.products p
join (values
  -- بالطو طبي كلاسيك
  ('classic-medical-coat', 'https://images.unsplash.com/photo-1631217868264-e5b90bb7e133?q=80&w=900&h=1125&auto=format&fit=crop', 'طبيب يرتدي بالطو طبي أبيض', 0),
  ('classic-medical-coat', 'https://images.unsplash.com/photo-1582750433449-648ed127bb54?q=80&w=900&h=1125&auto=format&fit=crop', 'بالطو طبي كلاسيك مع سماعة طبية', 1),
  -- بالطو طبي نسائي
  ('womens-medical-coat', 'https://images.unsplash.com/photo-1559839734-2b71ea197ec2?q=80&w=900&h=1125&auto=format&fit=crop', 'طبيبة ترتدي بالطو طبي أبيض', 0),
  ('womens-medical-coat', 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?q=80&w=900&h=1125&auto=format&fit=crop', 'بالطو طبي نسائي بقَصّة أنيقة', 1),
  -- اسكراب طبي رجالي
  ('mens-medical-scrub', 'https://images.unsplash.com/photo-1538108149393-fbbd81895907?q=80&w=900&h=1125&auto=format&fit=crop', 'اسكراب طبي رجالي', 0),
  ('mens-medical-scrub', 'https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?q=80&w=900&h=1125&auto=format&fit=crop', 'طقم اسكراب رجالي عملي', 1),
  -- اسكراب طبي نسائي
  ('womens-medical-scrub', 'https://images.unsplash.com/photo-1579684385127-1ef15d508118?q=80&w=900&h=1125&auto=format&fit=crop', 'اسكراب طبي نسائي', 0),
  ('womens-medical-scrub', 'https://images.unsplash.com/photo-1603398938378-e54eab446dde?q=80&w=900&h=1125&auto=format&fit=crop', 'طقم اسكراب نسائي مريح', 1),
  -- طقم اسكراب كامل
  ('full-scrub-set', 'https://images.unsplash.com/photo-1516574187841-cb9cc2ca948b?q=80&w=900&h=1125&auto=format&fit=crop', 'فريق طبي يرتدي أطقم اسكراب', 0),
  ('full-scrub-set', 'https://images.unsplash.com/photo-1551601651-2a8555f1a136?q=80&w=900&h=1125&auto=format&fit=crop', 'طقم اسكراب كامل — توب وبنطال', 1),
  -- يونيفورم طبي عملي
  ('medical-work-uniform', 'https://images.unsplash.com/photo-1581594693702-fbdc51b2763b?q=80&w=900&h=1125&auto=format&fit=crop', 'يونيفورم طبي للفرق الطبية', 0),
  ('medical-work-uniform', 'https://images.unsplash.com/photo-1584982751601-97dcc096659c?q=80&w=900&h=1125&auto=format&fit=crop', 'زي طبي عملي لبيئة المستشفى', 1)
) as u(slug, url, alt, sort_order) on u.slug = p.slug;

-- Give the demo products a sensible display order (balto first).
update public.products set sort_order = 0 where slug = 'classic-medical-coat';
update public.products set sort_order = 1 where slug = 'womens-medical-coat';
update public.products set sort_order = 2 where slug = 'mens-medical-scrub';
update public.products set sort_order = 3 where slug = 'womens-medical-scrub';
update public.products set sort_order = 4 where slug = 'full-scrub-set';
update public.products set sort_order = 5 where slug = 'medical-work-uniform';
