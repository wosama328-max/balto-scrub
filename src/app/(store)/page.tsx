import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import {
  ArrowLeft,
  BadgeCheck,
  Banknote,
  ShieldCheck,
  Truck,
} from "lucide-react";
import { HeroBanner } from "@/components/home/hero-banner";
import { ProductGrid } from "@/components/products/product-card";
import { ProductGridSkeleton } from "@/components/ui/skeleton";
import { getBestSellers, getNewArrivals } from "@/lib/db/products";
import { getCategories } from "@/lib/db/categories";
import { getStoreSettings } from "@/lib/db/settings";
import type { HomeCategoriesCount, HomeSectionId } from "@/lib/db/settings";
import type { BannerSlide } from "@/lib/settings-shared";
import { SITE } from "@/lib/constants";
import { getSiteUrl } from "@/lib/env";
import type { CategoryInfo, ProductSummary } from "@/lib/db/types";

export const dynamic = "force-dynamic";

/** Props every home section receives (most ignore them). */
type SectionProps = {
  bannerImages: BannerSlide[];
  homeCategoriesCount: HomeCategoriesCount;
  offersEnabled: boolean;
  offersImage: string | null;
};

const WHY_CARDS = [
  {
    icon: BadgeCheck,
    title: "منتجات مختارة بعناية",
    description: "نختار لك منتجات عملية ومميزة بجودة تستحق سعرها.",
  },
  {
    icon: Banknote,
    title: "ادفع عند الاستلام",
    description: "استلم طلبك أولًا وتأكد منه قبل الدفع نقدًا.",
  },
  {
    icon: Truck,
    title: "شحن لكل مصر",
    description: "توصيل سريع لكل المحافظات خلال 2-5 أيام عمل.",
  },
  {
    icon: ShieldCheck,
    title: "تسوق مطمئن",
    description: "إمكانية الاستبدال أو الاسترجاع خلال 14 يومًا.",
  },
];

/* ------------------------------------------------------------
   Sections — each resilient (a DB hiccup degrades gracefully)
   ------------------------------------------------------------ */

function HeroBannerSection({ bannerImages }: SectionProps) {
  if (bannerImages.length === 0) return null;

  return (
    <section className="pt-4 pb-8 sm:pt-6 sm:pb-10">
      <div className="container-page">
        <HeroBanner slides={bannerImages} />
      </div>
    </section>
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
    products = await getBestSellers(10);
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
        <Suspense fallback={<ProductGridSkeleton count={10} />}>
          <BestSellersGrid />
        </Suspense>
      </div>
    </section>
  );
}

async function NewArrivalsGrid() {
  let products: ProductSummary[] = [];
  try {
    products = await getNewArrivals(5);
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
      <Suspense fallback={<ProductGridSkeleton count={5} />}>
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
            لماذا {SITE.name}؟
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
          تسوّق بثقة من {SITE.name}
        </h2>
        <p className="mx-auto mt-3 max-w-md text-sm leading-7 text-muted sm:text-base">
          منتجات مختارة بعناية وتوصيل لكل محافظات مصر — اطلب الآن وادفع عند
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
  (props: SectionProps) => React.ReactElement | null
> = {
  hero: HeroBannerSection,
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
    logo: `${getSiteUrl()}/bitora-logo.png`,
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
            bannerImages={settings.bannerImages}
            homeCategoriesCount={settings.homeCategoriesCount}
            offersEnabled={settings.offersEnabled}
            offersImage={settings.offersImage}
          />
        ) : null;
      })}
    </>
  );
}
