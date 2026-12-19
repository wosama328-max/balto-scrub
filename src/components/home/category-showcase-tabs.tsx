"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { SectionHeading } from "@/components/home/section-heading";
import { ProductGrid } from "@/components/products/product-card";
import { cn } from "@/lib/utils";
import type { ProductSummary } from "@/lib/db/types";

export type CategoryShowcaseGroup = {
  slug: string;
  name: string;
  products: ProductSummary[];
};

/** Tabbed product browsing by category (data preloaded on the server). */
export function CategoryShowcaseTabs({
  groups,
}: {
  groups: CategoryShowcaseGroup[];
}) {
  const [activeSlug, setActiveSlug] = useState(groups[0]?.slug ?? "");
  const active = groups.find((g) => g.slug === activeSlug) ?? groups[0];

  if (!active) return null;

  return (
    <section
      id="shop-by-category"
      className="border-y border-line bg-surface/60"
    >
      <div className="container-page py-14 sm:py-16">
        <SectionHeading
          kicker="استكشف الأقسام"
          title="تسوق حسب القسم"
          description="اختار القسم وشوف أحدث المنتجات فيه على طول."
          href="/products"
          linkLabel="كل المنتجات"
        />

        <div
          role="tablist"
          aria-label="الأقسام"
          className="mt-8 flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {groups.map((group) => {
            const isActive = group.slug === active.slug;
            return (
              <button
                key={group.slug}
                type="button"
                role="tab"
                id={`category-tab-${group.slug}`}
                aria-selected={isActive}
                aria-controls="category-showcase-panel"
                onClick={() => setActiveSlug(group.slug)}
                className={cn(
                  "shrink-0 cursor-pointer rounded-full border px-4 py-2 text-sm font-semibold transition-colors",
                  isActive
                    ? "border-brand-ink bg-brand text-ink shadow-card"
                    : "border-line bg-white text-ink/70 hover:border-brand-line hover:text-brand-ink"
                )}
              >
                {group.name}
              </button>
            );
          })}
        </div>

        <div
          id="category-showcase-panel"
          role="tabpanel"
          aria-labelledby={`category-tab-${active.slug}`}
          className="mt-6"
        >
          <ProductGrid products={active.products} />

          <div className="mt-7 flex justify-center">
            <Link
              href={`/products?category=${active.slug}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-5 py-2.5 text-sm font-bold text-ink transition-colors hover:border-brand-line hover:text-brand-ink"
            >
              عرض كل منتجات {active.name}
              <ArrowLeft className="size-4" aria-hidden />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
