import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, Flame } from "lucide-react";
import { SectionHeading } from "@/components/home/section-heading";
import { loadTopDeals } from "@/components/home/loaders";
import { ProductGrid } from "@/components/products/product-card";
import { formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ProductSummary } from "@/lib/db/types";

/** Deals section: one big spotlight deal + a grid of discounted products. */
export function DealsSectionView({ products }: { products: ProductSummary[] }) {
  if (products.length === 0) return null;

  const spotlight = products[0];
  if (!spotlight) return null;
  const rest = products.slice(1, 7);
  const spotlightHref = `/products/${spotlight.slug}`;
  const oldPrice = spotlight.oldPrice;
  const hasSavings = oldPrice !== null && oldPrice > spotlight.price;

  return (
    <section className="border-y border-line bg-surface/70">
      <div className="container-page py-14 sm:py-16">
        <SectionHeading
          kicker="وفّر أكتر"
          title="عروض وخصومات"
          description="أقوى الخصومات على منتجات مختارة تستاهل تجربتها."
          href="/products?discount=1"
          linkLabel="كل العروض"
        />

        <div
          className={cn(
            "mt-8 grid gap-4",
            rest.length > 0 &&
              "lg:grid-cols-[minmax(0,360px)_1fr] xl:grid-cols-[minmax(0,380px)_1fr]"
          )}
        >
          {/* Spotlight deal — horizontal card on tablets, vertical sidebar on desktop */}
          <article className="group relative grid h-full grid-cols-1 gap-4 overflow-hidden rounded-2xl bg-ink p-5 text-white shadow-card-hover sm:grid-cols-[minmax(0,260px)_1fr] sm:grid-rows-[auto_1fr_auto] sm:p-6 lg:flex lg:flex-col">
            <div
              aria-hidden
              className="pointer-events-none absolute -top-24 -end-24 size-64 rounded-full bg-brand/25 blur-3xl"
            />
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(rgba(255,255,255,0.08)_1px,transparent_1px)] [background-size:20px_20px]"
            />

            <div className="relative flex items-center justify-between gap-3 sm:col-start-2 sm:row-start-1">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand px-3 py-1 text-[11px] font-bold text-ink">
                <Flame className="size-3.5" aria-hidden />
                أعلى خصم
              </span>
              <span className="rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] font-bold text-white">
                خصم {spotlight.discountPercent}%
              </span>
            </div>

            <Link
              href={spotlightHref}
              aria-label={spotlight.name}
              className="relative block min-h-56 overflow-hidden rounded-xl bg-white sm:col-start-1 sm:row-span-3 sm:row-start-1 sm:min-h-64 lg:row-span-1 lg:min-h-56 lg:flex-1"
            >
              {spotlight.imageUrl ? (
                <Image
                  src={spotlight.imageUrl}
                  alt={spotlight.name}
                  fill
                  sizes="(max-width: 640px) 100vw, (max-width: 1024px) 260px, 380px"
                  className="object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                />
              ) : (
                <span className="absolute inset-0 grid place-items-center">
                  <Image
                    src="/bitora-logo.png"
                    alt={spotlight.name}
                    width={110}
                    height={110}
                    className="h-auto w-24 rounded-md object-contain opacity-80"
                  />
                </span>
              )}
            </Link>

            <div className="relative sm:col-start-2 sm:row-start-2 sm:self-center lg:self-auto">
              {spotlight.category ? (
                <p className="text-xs font-bold text-brand">
                  {spotlight.category.name}
                </p>
              ) : null}
              <h3 className="mt-1 line-clamp-2 text-lg font-bold leading-8 sm:text-xl">
                <Link
                  href={spotlightHref}
                  className="transition-colors hover:text-brand"
                >
                  {spotlight.name}
                </Link>
              </h3>
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <span className="text-2xl font-bold text-brand tabular-nums">
                  {formatPrice(spotlight.price)}
                </span>
                {hasSavings && oldPrice !== null ? (
                  <>
                    <s className="text-sm text-white/45 tabular-nums">
                      {formatPrice(oldPrice)}
                    </s>
                    <span className="rounded-md bg-white/10 px-2 py-0.5 text-[11px] font-bold text-white/85">
                      وفّر {formatPrice(oldPrice - spotlight.price)}
                    </span>
                  </>
                ) : null}
              </div>
            </div>

            <Link
              href={spotlightHref}
              className="relative inline-flex h-11 w-full items-center justify-center gap-2 self-end rounded-lg bg-brand text-sm font-bold text-ink transition-colors hover:bg-brand-strong sm:col-start-2 sm:row-start-3 lg:mt-5"
            >
              اطلب العرض
              <ArrowLeft className="size-4.5" aria-hidden />
            </Link>
          </article>

          {rest.length > 0 ? (
            <ProductGrid
              products={rest}
              columnsClassName="grid-cols-2 sm:grid-cols-3"
            />
          ) : null}
        </div>
      </div>
    </section>
  );
}

export async function DealsSection() {
  const products = await loadTopDeals(7);
  return <DealsSectionView products={products} />;
}
