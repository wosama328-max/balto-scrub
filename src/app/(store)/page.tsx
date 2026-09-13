import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft, Feather, Ruler, Scissors, ShieldCheck } from "lucide-react";
import { ProductGrid } from "@/components/products/product-card";
import { ProductGridSkeleton } from "@/components/ui/skeleton";
import { getBestSellers, getNewArrivals } from "@/lib/db/products";
import { getCategories } from "@/lib/db/categories";
import { getStoreSettings } from "@/lib/db/settings";
import type { HomeCategoriesCount, HomeSectionId } from "@/lib/db/settings";
import { SITE } from "@/lib/constants";
import { getSiteUrl } from "@/lib/env";
import type { CategoryInfo, ProductSummary } from "@/lib/db/types";

export const dynamic = "force-dynamic";

/** Props every home section receives (most ignore them). */
type SectionProps = {
  heroImage: string | null;
  homeCategoriesCount: HomeCategoriesCount;
  offersEnabled: boolean;
  offersImage: string | null;
};

const WHY_CARDS = [
  {
    icon: Feather,
    title: "خامات مريحة",
    description: "أقمشة تسمح بالتهوية والحركة الطبيعية طول يوم العمل.",
  },
  {
    icon: Ruler,
    title: "مقاسات متنوعة",
    description: "من XS إلى XXL بقَصّات تناسب الجميع.",
  },
  {
    icon: Scissors,
    title: "تصميم عملي",
    description: "جيوب مدروسة وتفاصيل تناسب بيئة العمل الطبي.",
  },
  {
    icon: ShieldCheck,
    title: "جودة تناسب يوم العمل",
    description: "خامات تتحمل الغسيل المتكرر مع الحفاظ على الشكل واللون.",
  },
];

/* ------------------------------------------------------------
   Sections — each resilient (a DB hiccup degrades gracefully)
   ------------------------------------------------------------ */

function HeroSection({ heroImage }: SectionProps) {
  return (
    <section className="border-b border-line">
      <div className="container-page grid items-center gap-10 py-12 sm:py-16 lg:grid-cols-2 lg:gap-16 lg:py-20">
        {/* Copy */}
        <div>
          <h1 className="text-4xl font-bold leading-tight sm:text-5xl">
            بالطو واسكراب
          </h1>
          <p className="mt-5 max-w-md text-base leading-8 text-muted sm:text-lg">
            ملابس طبية تجمع بين الراحة والمظهر الاحترافي — بالطو أطباء
            واسكراب ويونيفورمات بخامات مريحة تناسب يوم عملك.
          </p>

          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/products"
              className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-brand px-8 text-base font-bold text-ink transition-colors hover:bg-brand-strong active:translate-y-px"
            >
              تسوق الآن
              <ArrowLeft className="size-4.5" aria-hidden />
            </Link>
            <Link
              href="#categories"
              className="inline-flex h-12 items-center justify-center rounded-lg border border-line bg-white px-8 text-base font-semibold text-ink transition-colors hover:border-brand-line hover:text-brand-ink"
            >
              استكشف المنتجات
            </Link>
          </div>

          <p className="mt-8 text-xs leading-6 text-muted">
            دفع عند الاستلام · شحن لكل محافظات مصر · استبدال خلال 14 يومًا
          </p>
        </div>

        {/* Visual — hidden on phones, shown from tablet up */}
        <div className="hidden md:block">
          <Suspense
            fallback={
              <div className="mx-auto aspect-[4/3] w-full max-w-md animate-pulse rounded-2xl bg-surface lg:max-w-none" />
            }
          >
            <HeroVisual heroImage={heroImage} />
          </Suspense>
        </div>
      </div>
    </section>
  );
}

async function HeroVisual({ heroImage }: { heroImage: string | null }) {
  // Priority: the image chosen in settings → best-seller product → logo.
  let hero: ProductSummary | null = null;
  if (!heroImage) {
    try {
      const products = await getBestSellers(1);
      hero = products[0] ?? null;
    } catch {
      hero = null;
    }
  }

  const imageSrc = heroImage ?? hero?.imageUrl ?? "/logo-official.jpg";

  return (
    <div className="relative mx-auto w-full max-w-md lg:max-w-none">
      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        <Image
          src={imageSrc}
          alt={hero?.name ?? SITE.name}
          width={900}
          height={1125}
          priority
          sizes="(max-width: 1024px) 90vw, 45vw"
          className="h-auto w-full object-cover"
        />
      </div>
    </div>
  );
}

async function CategoriesGrid({
  count,
  offersEnabled,
  offersImage,
}: {
  count: HomeCategoriesCount;
  offersEnabled: boolean;
  offersImage: string | null;
}) {
  let categories: CategoryInfo[] = [];
  let products: ProductSummary[] = [];
  try {
    [categories, products] = await Promise.all([
      getCategories(),
      getNewArrivals(60),
    ]);
  } catch {
    // degrade gracefully
  }

  // Settings cap: "all" keeps every active category.
  if (count !== "all") {
    categories = categories.slice(0, count);
  }

  const cards: {
    id: string;
    name: string;
    slug: string;
    description: string;
    isOffers: boolean;
    imageUrl: string | null;
  }[] = categories.map((c) => ({
    id: c.id,
    name: c.name,
    slug: c.slug,
    description: c.description ?? "",
    isOffers: false,
    imageUrl: c.imageUrl,
  }));

  if (offersEnabled) {
    cards.push({
      id: "offers",
      name: "العروض",
      slug: "__offers",
      description: "خصومات على منتجات مختارة",
      isOffers: true,
      imageUrl: offersImage,
    });
  }

  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {cards.map((card, index) => {
        const productImage = card.isOffers
          ? products.find((p) => p.hasDiscount)?.imageUrl ?? null
          : products.find((p) => p.category?.slug === card.slug)?.imageUrl ??
            null;
        // Admin-chosen image (category/offers card) wins over the
        // automatic product image fallback.
        const image = card.imageUrl ?? productImage;
        const href = card.isOffers
          ? "/products?discount=1"
          : `/products?category=${card.slug}`;
        return (
          <Link
            key={card.id}
            href={href}
            className="group overflow-hidden rounded-xl border border-line bg-white transition-colors hover:border-brand-line"
          >
            <div className="relative aspect-[16/10] bg-surface">
              {image ? (
                <Image
                  src={image}
                  alt={card.name}
                  fill
                  priority={index < 2}
                  sizes="(max-width: 1024px) 50vw, 25vw"
                  className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                />
              ) : (
                <div className="absolute inset-0 grid place-items-center">
                  <span className="rounded-lg bg-brand-soft px-4 py-2 text-sm font-bold text-brand-ink">
                    {card.name}
                  </span>
                </div>
              )}
            </div>
            <div className="p-4">
              <h3 className="font-bold">{card.name}</h3>
              {card.description ? (
                <p className="mt-1 line-clamp-2 text-xs leading-6 text-muted">
                  {card.description}
                </p>
              ) : null}
            </div>
          </Link>
        );
      })}
    </div>
  );
}

function CategoriesSection({
  homeCategoriesCount,
  offersEnabled,
  offersImage,
}: SectionProps) {
  return (
    <section className="container-page py-14 sm:py-16">
      <div id="categories" className="mb-8 flex items-end justify-between gap-4">
        <div>
          <p className="section-kicker">تسوق حسب النوع</p>
          <h2 className="mt-1.5 text-2xl font-bold sm:text-3xl">التصنيفات</h2>
        </div>
      </div>
      <CategoriesGrid
        count={homeCategoriesCount}
        offersEnabled={offersEnabled}
        offersImage={offersImage}
      />
    </section>
  );
}

async function BestSellersGrid() {
  let products: ProductSummary[] = [];
  try {
    products = await getBestSellers(8);
  } catch {
    // degrade gracefully
  }

  if (products.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-line bg-surface/60 px-6 py-14 text-center">
        <p className="font-bold">المتجر قيد التجهيز</p>
        <p className="mt-2 text-sm leading-7 text-muted">
          منتجاتنا قادمة قريبًا — تابعنا.
        </p>
      </div>
    );
  }

  return <ProductGrid products={products} />;
}

function BestSellersSection() {
  return (
    <section className="border-y border-line bg-surface/60">
      <div className="container-page py-14 sm:py-16">
        <div className="mb-8 flex items-end justify-between gap-4">
          <div>
            <p className="section-kicker">الأكثر طلبًا</p>
            <h2 className="mt-1.5 text-2xl font-bold sm:text-3xl">
              الأكثر مبيعًا
            </h2>
          </div>
          <Link
            href="/products"
            className="inline-flex shrink-0 items-center gap-1.5 text-sm font-bold text-brand-ink transition-opacity hover:opacity-75"
          >
            عرض الكل
            <ArrowLeft className="size-4" aria-hidden />
          </Link>
        </div>
        <Suspense fallback={<ProductGridSkeleton />}>
          <BestSellersGrid />
        </Suspense>
      </div>
    </section>
  );
}

async function NewArrivalsGrid() {
  let products: ProductSummary[] = [];
  try {
    products = await getNewArrivals(4);
  } catch {
    // degrade gracefully
  }

  if (products.length === 0) return null;
  return <ProductGrid products={products} />;
}

function NewArrivalsSection() {
  return (
    <section className="container-page py-14 sm:py-16">
      <div className="mb-8 flex items-end justify-between gap-4">
        <div>
          <p className="section-kicker">جديدنا</p>
          <h2 className="mt-1.5 text-2xl font-bold sm:text-3xl">وصل حديثًا</h2>
        </div>
        <Link
          href="/products"
          className="inline-flex shrink-0 items-center gap-1.5 text-sm font-bold text-brand-ink transition-opacity hover:opacity-75"
        >
          عرض الكل
          <ArrowLeft className="size-4" aria-hidden />
        </Link>
      </div>
      <Suspense fallback={<ProductGridSkeleton count={4} />}>
        <NewArrivalsGrid />
      </Suspense>
    </section>
  );
}

function WhySection() {
  return (
    <section className="border-y border-line bg-surface/60">
      <div className="container-page py-14 sm:py-16">
        <div className="mx-auto max-w-xl text-center">
          <p className="section-kicker">وعدنا لك</p>
          <h2 className="mt-1.5 text-2xl font-bold sm:text-3xl">
            لماذا بالطو واسكراب؟
          </h2>
        </div>

        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {WHY_CARDS.map((card) => (
            <div
              key={card.title}
              className="rounded-xl border border-line bg-white p-6"
            >
              <card.icon
                className="size-6 text-brand-ink"
                aria-hidden
                strokeWidth={1.75}
              />
              <h3 className="mt-4 font-bold">{card.title}</h3>
              <p className="mt-2 text-sm leading-7 text-muted">
                {card.description}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function CtaSection() {
  return (
    <section className="container-page py-14 sm:py-16">
      <div className="rounded-2xl border border-brand-line bg-brand-soft p-8 text-center sm:p-12">
        <h2 className="text-2xl font-bold sm:text-3xl">
          جهز إطلالتك الطبية الكاملة
        </h2>
        <p className="mx-auto mt-3 max-w-md text-sm leading-7 text-muted sm:text-base">
          بالطو واسكراب ويونيفورم بجودة تناسب يوم عملك — اطلب الآن وادفع عند
          الاستلام.
        </p>
        <Link
          href="/products"
          className="mt-7 inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-brand px-8 text-base font-bold text-ink transition-colors hover:bg-brand-strong"
        >
          تسوق الآن
          <ArrowLeft className="size-4.5" aria-hidden />
        </Link>
      </div>
    </section>
  );
}

const SECTION_COMPONENTS: Record<
  HomeSectionId,
  (props: SectionProps) => React.ReactElement
> = {
  hero: HeroSection,
  categories: CategoriesSection,
  best_sellers: BestSellersSection,
  new_arrivals: NewArrivalsSection,
  why_us: WhySection,
  cta: CtaSection,
};

/* ------------------------------------------------------------
   Home page — sections (order + visibility) come from settings
   ------------------------------------------------------------ */

export default async function HomePage() {
  const settings = await getStoreSettings();

  const organizationJsonLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: SITE.name,
    alternateName: SITE.nameLatin,
    url: getSiteUrl(),
    logo: `${getSiteUrl()}/logo-official.jpg`,
    description: SITE.description,
    areaServed: "EG",
  };

  const sections = settings.homeSections.filter((s) => s.enabled);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(organizationJsonLd),
        }}
      />

      {sections.map((section) => {
        const Section = SECTION_COMPONENTS[section.id];
        return Section ? (
          <Section
            key={section.id}
            heroImage={settings.heroImage}
            homeCategoriesCount={settings.homeCategoriesCount}
            offersEnabled={settings.offersEnabled}
            offersImage={settings.offersImage}
          />
        ) : null;
      })}
    </>
  );
}
