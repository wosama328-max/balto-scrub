-- ============================================================
-- bitora — 04_seed.sql (OPTIONAL)
-- Demo dropshipping categories + products (Tajer / Safqa) so you
-- can test the store before adding your own products.
--
-- Products are created WITHOUT images — cards show the branded
-- placeholder until you upload images in /admin/products/[id]/edit.
-- (Run 05_seed_real_images.sql afterwards for demo photos.)
--
-- NOTE: if your project still contains the old medical-clothing
-- demo products, delete them from the admin dashboard assistant
-- or run this once before seeding:
--
--   delete from public.products where slug in (
--     'classic-medical-coat', 'womens-medical-coat',
--     'mens-medical-scrub', 'womens-medical-scrub',
--     'full-scrub-set', 'medical-work-uniform'
--   );
--   (product_images / product_sizes / product_sourcing cascade)
-- ============================================================

-- ------------------------------------------------------------
-- Categories
-- ------------------------------------------------------------
insert into public.categories (name, slug, description, sort_order)
values
  ('الإلكترونيات',      'electronics',   'سماعات، ساعات ذكية، إكسسوارات موبايل وأجهزة مميزة', 1),
  ('المنزل والمطبخ',    'home-kitchen',  'أدوات منزلية ومطبخ عملية بتصميمات عصرية', 2),
  ('الموضة',            'fashion',       'ملابس، أحذية، شنط وإكسسوارات لكل الأذواق', 3),
  ('الجمال والعناية',   'beauty',        'منتجات عناية بالبشرة والشعر ومستحضرات تجميل', 4),
  ('الرياضة',           'sports',        'مستلزمات رياضية ولياقة بدنية', 5),
  ('مستلزمات الأطفال',  'kids',          'ألعاب ومستلزمات الأطفال والعناية بهم', 6),
  ('أدوات ومتفرقات',    'misc',          'منتجات عملية متنوعة للسيارة والعمل والاستخدام اليومي', 7)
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
    'سماعة بلوتوث لاسلكية برو',
    'wireless-bluetooth-headphones-pro',
    'سماعة لاسلكية بتقنية بلوتوث 5.3 وعزل إلغاء الضوضاء، بطارية تدوم حتى 30 ساعة مع علبة الشحن، مناسبة للمكالمات والموسيقى والرياضة.',
    'electronics', 'بلاستيك ABS', 'للجميع', 'Over-ear', 'مكالمات / موسيقى / رياضة',
    650.00, 850.00, true
  ),
  (
    'ساعة ذكية رياضي',
    'smart-sports-watch',
    'ساعة ذكية بشاشة AMOLED ومتابعة النبض والأكسجين والخطوات، مقاومة للماء وبطارية تدوم أيام، متوافقة مع أندرويد و iOS.',
    'electronics', 'سيليكون / ألومنيوم', 'للجميع', 'رياضي', 'لياقة / متابعة صحية',
    780.00, 990.00, true
  ),
  (
    'منظم مطبخ متعدد الاستخدامات',
    'multifunction-kitchen-organizer',
    'منظم مطبخ عملي بعدة أدراج وأقسام لترتيب الأدوات والبهارات، خامة متينة سهلة التنظيف بتصميم يوفر مساحة الرخامة.',
    'home-kitchen', 'بلاستيك عالي الجودة', 'منزلي', 'عصري', 'تنظيم المطبخ',
    320.00, null::numeric, false
  ),
  (
    'حقيبة ظهر عصرية مقاومة للماء',
    'waterproof-laptop-backpack',
    'شنطة ظهر أنيقة بخامة مقاومة للماء وجيب مبطن للابتوب حتى 15.6 بوصة ومنفذ USB، مناسبة للعمل والسفر والجامعة.',
    'fashion', 'بوليستر مقاوم للماء', 'للجميع', 'Regular', 'عمل / سفر / جامعة',
    520.00, 650.00, true
  ),
  (
    'طقم عناية بالبشرة 4 قطع',
    'skincare-routine-set',
    'طقم عناية يومي يشمل غسول وترطيب وسيروم وحماية شمسية بمكونات لطيفة تناسب أغلب أنواع البشرة.',
    'beauty', 'مكونات طبيعية', 'للجميع', 'طقم عناية', 'بشرة / ترطيب / حماية',
    430.00, 550.00, false
  ),
  (
    'دمبل رياضي قابل للتعديل',
    'adjustable-dumbbell-set',
    'دمبل قابل لتعديل الوزن مناسب للتمرين المنزلي وتقوية عضلات الذراع والكتف، بقبضة مانعة للانزلاق.',
    'sports', 'معدن / مطاط', 'للجميع', 'رياضي', 'تمارين منزلية',
    690.00, 820.00, false
  ),
  (
    'لعبة تركيب تعليمية للأطفال',
    'kids-building-blocks-set',
    'مجموعة مكعبات بناء ملونة لتنمية المهارات الحركية والذكاء لدى الأطفال، قطع آمنة وخالية من الحواف الحادة.',
    'kids', 'بلاستيك آمن', 'أطفال', 'تعليمي', 'ألعاب / تنمية مهارات',
    280.00, 350.00, true
  ),
  (
    'حامل موبايل للسيارة مغناطيسي',
    'magnetic-car-phone-holder',
    'حامل موبايل مغناطيسي قوي يثبت على فتحة التكييف أو التابلوه، سهل التركيب ويدعم الشحن اللاسلكي.',
    'misc', 'ألومنيوم / مغناطيس', 'للجميع', 'عملي', 'سيارة / يومي',
    210.00, 280.00, false
  )
) as v(name, slug, description, category_slug, material, gender, fit, usage_note, price, old_price, featured)
join public.categories c on c.slug = v.category_slug
on conflict (slug) do nothing;

-- ------------------------------------------------------------
-- Sourcing (dropshipping platform + real cost price + supplier link)
-- Replace the demo URLs with the real product links from Tajer/Safqa.
-- ------------------------------------------------------------
insert into public.product_sourcing (product_id, platform, cost_price, supplier_url, supplier_note)
select p.id, s.platform, s.cost_price, s.supplier_url, s.supplier_note
from public.products p
join (values
  ('wireless-bluetooth-headphones-pro', 'tajer', 420.00, 'https://tajer.com/example/headphones-pro', 'شحن من مستودع القاهرة'),
  ('smart-sports-watch',               'safqa', 510.00, 'https://safqa.com/example/smart-watch',    'متاح بعدة ألوان'),
  ('multifunction-kitchen-organizer',  'tajer', 210.00, 'https://tajer.com/example/kitchen-org',   'توصيل 2-4 أيام'),
  ('waterproof-laptop-backpack',       'safqa', 335.00, 'https://safqa.com/example/backpack',      null),
  ('skincare-routine-set',             'tajer', 275.00, 'https://tajer.com/example/skincare-set',  'تأكد من تاريخ الصلاحية'),
  ('adjustable-dumbbell-set',          'safqa', 470.00, 'https://safqa.com/example/dumbbell',      null),
  ('kids-building-blocks-set',         'tajer', 165.00, 'https://tajer.com/example/kids-blocks',   null),
  ('magnetic-car-phone-holder',        'safqa', 120.00, 'https://safqa.com/example/car-holder',    null)
) as s(slug, platform, cost_price, supplier_url, supplier_note) on s.slug = p.slug
on conflict (product_id) do nothing;

-- ------------------------------------------------------------
-- Sizes / options + stock (default "قياسي" for single-option items)
-- ------------------------------------------------------------
insert into public.product_sizes (product_id, size, stock)
select p.id, s.size, s.stock
from public.products p
join (values
  ('wireless-bluetooth-headphones-pro', 'قياسي', 100),
  ('smart-sports-watch',                'قياسي', 100),
  ('multifunction-kitchen-organizer',   'قياسي', 100),
  ('waterproof-laptop-backpack',        'قياسي', 100),
  ('skincare-routine-set',              'قياسي', 100),
  ('adjustable-dumbbell-set',           'قياسي', 100),
  ('kids-building-blocks-set',          'قياسي', 100),
  ('magnetic-car-phone-holder',         'قياسي', 100)
) as s(slug, size, stock) on s.slug = p.slug
on conflict (product_id, size) do nothing;

-- ------------------------------------------------------------
-- Colors (optional — examples for a couple of products)
-- ------------------------------------------------------------
insert into public.product_colors (product_id, name, hex)
select p.id, col.name, col.hex
from public.products p
join (values
  ('wireless-bluetooth-headphones-pro', 'أسود', '#1A1A1A'),
  ('wireless-bluetooth-headphones-pro', 'أبيض', '#FFFFFF'),
  ('smart-sports-watch',                'أسود', '#1A1A1A'),
  ('smart-sports-watch',                'وردي', '#E8A0B4'),
  ('waterproof-laptop-backpack',        'أسود', '#1A1A1A'),
  ('waterproof-laptop-backpack',        'رمادي', '#9CA3AF')
) as col(slug, name, hex) on col.slug = p.slug
on conflict (product_id, name) do nothing;
