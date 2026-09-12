-- ============================================================
-- بالطو واسكراب / BALTO & SCRUB — 04_seed.sql (OPTIONAL)
-- Demo categories + medical clothing products so you can test the
-- store before uploading real photography through the admin
-- dashboard.
--
-- Products are created WITHOUT images — cards show the branded
-- placeholder until you upload images in /admin/products/[id]/edit.
--
-- NOTE: if your project still contains demo products from the
-- earlier (winter clothing) schema, delete them from the admin
-- dashboard (Products -> حذف) or run this once before seeding:
--
--   delete from public.products where slug in (
--     'classic-wool-coat', 'cream-double-breasted-coat',
--     'padded-waterproof-jacket', 'knitted-wool-cardigan'
--   );
--   (product_images / product_sizes cascade automatically)
-- ============================================================

-- ------------------------------------------------------------
-- Categories
-- ------------------------------------------------------------
insert into public.categories (name, slug, description, sort_order)
values
  ('البالطو الطبي',  'balto',   'بالطو أطباء بخامات فاخرة وقَصّات كلاسيكية وعصرية', 1),
  ('الاسكراب الطبي', 'scrubs',  'أطقم اسكراب مريحة بألوان متنوعة تناسب يوم العمل الطويل', 2),
  ('الملابس الطبية', 'uniforms', 'يونيفورمات وطقم عمل كاملة للفرق الطبية والتمريض', 3)
on conflict (slug) do nothing;

-- ------------------------------------------------------------
-- Products
-- ------------------------------------------------------------
insert into public.products (
  name, slug, description, category_id, material, gender, fit, usage_note,
  price, old_price, is_active, featured
)
select
  v.name, v.slug, v.description, c.id, v.material, v.gender, v.fit, v.usage_note,
  v.price, v.old_price, true, v.featured
from (values
  (
    'بالطو طبي كلاسيك',
    'classic-medical-coat',
    'بالطو أطباء كلاسيكي بقَصّة مستقيمة وثلاثة جيوب أمامية، من خامة قطن/بوليستر سهلة الكي ومقاومة للتجاعيد. مثالي للعمل اليومي في المستشفيات والعيادات.',
    'balto', 'قطن / بوليستر', 'يونيسكس', 'Regular', 'مستشفيات',
    850.00, 950.00, true
  ),
  (
    'بالطو طبي نسائي بقَصّة أنيقة',
    'womens-medical-coat',
    'بالطو نسائي بخصر محدد وقَصّة عصرية تمنح إطلالة احترافية مريحة. جيبان أماميان وجيب صدر، مع أزرار عالية الجودة.',
    'balto', 'قطن / بوليستر', 'نسائي', 'Slim', 'عيادات',
    890.00, null::numeric, true
  ),
  (
    'اسكراب طبي رجالي',
    'mens-medical-scrub',
    'طقم اسكراب رجالي (توب + بنطال) من خامة خفيفة تسمح بالتهوية وحركة مريحة طول اليوم. بنطال بحزام مطاطي وجيوب عملية.',
    'scrubs', 'خامة ميديكال كومفورت', 'رجالي', 'Regular', 'مستشفيات',
    750.00, 850.00, true
  ),
  (
    'اسكراب طبي نسائي',
    'womens-medical-scrub',
    'طقم اسكراب نسائي بألوان متنوعة وقَصّة مريحة تمنح مظهرًا عمليًا وأنيقًا. توب بجيبين أماميين وبنطال بحزام مطاطي.',
    'scrubs', 'خامة ميديكال كومفورت', 'نسائي', 'Regular', 'مستشفيات',
    720.00, null::numeric, true
  ),
  (
    'طقم اسكراب كامل — توب وبنطال',
    'full-scrub-set',
    'طقم اسكراب كامل بخامة مضادة للسوائل وخفيفة الوزن، متوفر بألوان متعددة لتناسب أقسام المستشفى المختلفة.',
    'scrubs', 'بوليستر', 'يونيسكس', 'Relaxed', 'مستشفيات',
    980.00, 1150.00, true
  ),
  (
    'يونيفورم طبي عملي',
    'medical-work-uniform',
    'يونيفورم عمل متكامل للفرق الطبية والتمريض — قميص وبنطال بخامة متينة تتحمل الغسيل المتكرر مع الحفاظ على الشكل واللون.',
    'uniforms', 'قطن / بوليستر', 'يونيسكس', 'Regular', 'مستشفيات',
    1100.00, null::numeric, false
  )
) as v(name, slug, description, category_slug, material, gender, fit, usage_note, price, old_price, featured)
join public.categories c on c.slug = v.category_slug
on conflict (slug) do nothing;

-- ------------------------------------------------------------
-- Sizes + stock
-- ------------------------------------------------------------
insert into public.product_sizes (product_id, size, stock)
select p.id, s.size, s.stock
from public.products p
join (values
  ('classic-medical-coat',    'XS', 3),
  ('classic-medical-coat',    'S', 6),
  ('classic-medical-coat',    'M', 10),
  ('classic-medical-coat',    'L', 8),
  ('classic-medical-coat',    'XL', 5),
  ('classic-medical-coat',    'XXL', 2),
  ('womens-medical-coat',     'S', 4),
  ('womens-medical-coat',     'M', 7),
  ('womens-medical-coat',     'L', 5),
  ('womens-medical-coat',     'XL', 3),
  ('mens-medical-scrub',      'S', 5),
  ('mens-medical-scrub',      'M', 9),
  ('mens-medical-scrub',      'L', 7),
  ('mens-medical-scrub',      'XL', 4),
  ('mens-medical-scrub',      'XXL', 2),
  ('womens-medical-scrub',    'XS', 2),
  ('womens-medical-scrub',    'S', 6),
  ('womens-medical-scrub',    'M', 8),
  ('womens-medical-scrub',    'L', 6),
  ('womens-medical-scrub',    'XL', 3),
  ('full-scrub-set',          'S', 4),
  ('full-scrub-set',          'M', 8),
  ('full-scrub-set',          'L', 6),
  ('full-scrub-set',          'XL', 5),
  ('full-scrub-set',          'XXL', 2),
  ('medical-work-uniform',    'S', 3),
  ('medical-work-uniform',    'M', 6),
  ('medical-work-uniform',    'L', 6),
  ('medical-work-uniform',    'XL', 4)
) as s(slug, size, stock) on s.slug = p.slug
on conflict (product_id, size) do nothing;

-- ------------------------------------------------------------
-- Colors
-- ------------------------------------------------------------
insert into public.product_colors (product_id, name, hex)
select p.id, col.name, col.hex
from public.products p
join (values
  ('classic-medical-coat',    'أبيض',  '#FFFFFF'),
  ('womens-medical-coat',     'أبيض',  '#FFFFFF'),
  ('mens-medical-scrub',      'كحلي',  '#1F3A5F'),
  ('mens-medical-scrub',      'أخضر',  '#2F9E77'),
  ('mens-medical-scrub',      'أسود',  '#1A1A1A'),
  ('womens-medical-scrub',    'وردي',  '#E8A0B4'),
  ('womens-medical-scrub',    'بنفسجي', '#8B7BC7'),
  ('womens-medical-scrub',    'كحلي',  '#1F3A5F'),
  ('full-scrub-set',          'كحلي',  '#1F3A5F'),
  ('full-scrub-set',          'أخضر',  '#2F9E77'),
  ('full-scrub-set',          'سماوي', '#7FB3D5'),
  ('medical-work-uniform',    'أبيض',  '#FFFFFF'),
  ('medical-work-uniform',    'كحلي',  '#1F3A5F')
) as col(slug, name, hex) on col.slug = p.slug
on conflict (product_id, name) do nothing;
