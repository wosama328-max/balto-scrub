import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, BadgePercent, Shapes } from "lucide-react";
import { SectionHeading } from "@/components/home/section-heading";
import { loadCatalog, loadCategories } from "@/components/home/loaders";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { HomeCategoriesCount } from "@/lib/settings-shared";

export type CategoryCard = {
  id: string;
  name: string;
  slug: string;
  description: string;
  imageUrl: string | null;
  count: number;
  isOffers: boolean;
};

export function CategoriesGrid({ cards }: { cards: CategoryCard[] }) {
  if (cards.length === 0) return null;

  return (
    <div className="mt-8 grid grid-cols-2 items-start gap-3 sm:gap-4 lg:grid-cols-4">
      {cards.map((card) => {
        const hasImage = Boolean(card.imageUrl);
        const href = card.isOffers
          ? "/products?discount=1"
          : `/products?category=${card.slug}`;

        return (
          <Link
            key={card.id}
            href={href}
            className="group relative flex flex-col justify-end overflow-hidden rounded-2xl border border-line bg-surface transition-all duration-300 hover:border-brand-line hover:shadow-card-hover"
          >
            {hasImage && card.imageUrl ? (
              <>
                <Image
                  src={card.imageUrl}
                  alt={card.name}
                  width={800}
                  height={600}
                  sizes="(max-width: 640px) 50vw, (max-width: 1024px) 50vw, 25vw"
                  className="block h-auto w-full object-contain transition-transform duration-500 group-hover:scale-[1.05]"
                />
                <span
                  aria-hidden
                  className="absolute inset-0 bg-gradient-to-t from-ink/85 via-ink/30 to-transparent"
                />
              </>
            ) : (
              <>
                <span
                  aria-hidden
                  className="block aspect-[4/3] w-full bg-gradient-to-br from-brand-soft via-white to-surface"
                />
                {card.isOffers ? (
                  <BadgePercent
                    aria-hidden
                    strokeWidth={1.2}
                    className="absolute -bottom-4 -end-4 size-28 text-brand-line/60"
                  />
                ) : (
                  <Shapes
                    aria-hidden
                    strokeWidth={1.2}
                    className="absolute -bottom-4 -end-4 size-28 text-brand-line/60"
                  />
                )}
              </>
            )}

            <span
              className={cn(
                "absolute top-3 start-3 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold",
                hasImage
                  ? "bg-white/90 text-ink backdrop-blur"
                  : "border border-line bg-white text-muted"
              )}
            >
              {card.isOffers ? (
                <BadgePercent className="size-3.5 text-brand-ink" aria-hidden />
              ) : null}
              {card.count > 0
                ? `${formatNumber(card.count)} منتج`
                : "قريبًا"}
            </span>

            <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-4 sm:p-5">
              <div className="min-w-0">
                <h3
                  className={cn(
                    "text-base font-bold sm:text-lg",
                    hasImage ? "text-white" : "text-ink"
                  )}
                >
                  {card.name}
                </h3>
                {card.description ? (
                  <p
                    className={cn(
                      "mt-1 line-clamp-1 text-[11px] sm:text-xs",
                      hasImage ? "text-white/80" : "text-muted"
                    )}
                  >
                    {card.description}
                  </p>
                ) : null}
              </div>
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand text-ink transition-transform duration-300 group-hover:-translate-x-0.5">
                <ArrowLeft className="size-4" aria-hidden />
              </span>
            </div>
          </Link>
        );
      })}
    </div>
  );
}

export async function CategoriesSection({
  count,
  offersEnabled,
  offersImage,
}: {
  count: HomeCategoriesCount;
  offersEnabled: boolean;
  offersImage: string | null;
}) {
  const [categories, catalog] = await Promise.all([
    loadCategories(),
    loadCatalog(),
  ]);

  // Build every category card first so we can hide empty categories
  // (no active products yet) instead of showing them with "قريبًا".
  // Filtering happens BEFORE applying the display count, so the section
  // still fills up with non-empty categories.
  const allCards: CategoryCard[] = categories.map((category) => {
    const categoryProducts = catalog.filter(
      (product) => product.category?.slug === category.slug
    );
    return {
      id: category.id,
      name: category.name,
      slug: category.slug,
      description: category.description ?? "",
      imageUrl: category.imageUrl ?? categoryProducts[0]?.imageUrl ?? null,
      count: categoryProducts.length,
      isOffers: false,
    };
  });

  const nonEmptyCards = allCards.filter((card) => card.count > 0);
  const visibleCards =
    count === "all" ? nonEmptyCards : nonEmptyCards.slice(0, count);

  const cards: CategoryCard[] = [...visibleCards];

  if (offersEnabled) {
    const discounted = catalog.filter((product) => product.hasDiscount);
    if (discounted.length > 0) {
      cards.push({
        id: "offers",
        name: "العروض",
        slug: "__offers",
        description: "خصومات على منتجات مختارة",
        imageUrl: offersImage ?? discounted[0]?.imageUrl ?? null,
        count: discounted.length,
        isOffers: true,
      });
    }
  }

  if (cards.length === 0) return null;

  return (
    <section id="categories">
      <div className="container-page py-12 sm:py-14">
        <SectionHeading
          kicker="تسوق حسب النوع"
          title="الأقسام"
          href="/products"
          linkLabel="كل المنتجات"
        />
        <CategoriesGrid cards={cards} />
      </div>
    </section>
  );
}
