"use client";

import { useEffect, useMemo, useState, type MouseEvent } from "react";
import Link from "next/link";
import { ProductGrid } from "@/components/products/product-card";
import { SearchTracker } from "@/components/analytics/search-tracker";
import { EmptyState } from "@/components/ui/empty-state";
import {
  filterProducts,
  resolveProductFilters,
  type ResolvedProductFilters,
} from "@/lib/product-filters";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { CategoryInfo, ProductSummary } from "@/lib/db/types";

type ProductsBrowserProps = {
  categories: CategoryInfo[];
  /** Full active catalog, already ordered by the server query. */
  products: ProductSummary[];
  initialFilters: ResolvedProductFilters;
};

function filtersFromSearch(search: string): ResolvedProductFilters {
  const params = new URLSearchParams(search);
  return resolveProductFilters({
    category: params.get("category"),
    discount: params.get("discount"),
    q: params.get("q"),
  });
}

/**
 * Products listing with instant client-side category switching.
 *
 * The catalog is fetched once on the server; chip clicks filter locally and
 * sync the URL via the native History API, so switching sections never waits
 * on another server roundtrip and never shows a delayed loading skeleton.
 */
export function ProductsBrowser({
  categories,
  products,
  initialFilters,
}: ProductsBrowserProps) {
  const [filters, setFilters] = useState(initialFilters);

  useEffect(() => {
    function handlePopState() {
      setFilters(filtersFromSearch(window.location.search));
    }
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const activeCategory =
    categories.find((c) => c.slug === filters.categorySlug) ?? null;
  const heading = filters.query
    ? `نتائج البحث عن: ${filters.query}`
    : filters.discountOnly
      ? "العروض"
      : (activeCategory?.name ?? "كل المنتجات");

  const visibleProducts = useMemo(
    () =>
      filterProducts(products, {
        categorySlug: filters.categorySlug,
        discountOnly: filters.discountOnly,
        q: filters.query,
      }),
    [
      products,
      filters.categorySlug,
      filters.discountOnly,
      filters.query,
    ]
  );

  function updateFilters(
    event: MouseEvent<HTMLAnchorElement>,
    href: string,
    next: ResolvedProductFilters
  ) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();

    const current = `${window.location.pathname}${window.location.search}`;
    if (current !== href) {
      window.history.pushState(null, "", href);
    }
    setFilters(next);
  }

  const chips: {
    href: string;
    label: string;
    active: boolean;
    next: ResolvedProductFilters;
  }[] = [
    {
      href: "/products",
      label: "الكل",
      active: !filters.categorySlug && !filters.discountOnly,
      next: { categorySlug: null, discountOnly: false, query: "" },
    },
    ...categories.map((c) => ({
      href: `/products?category=${encodeURIComponent(c.slug)}`,
      label: c.name,
      active: filters.categorySlug === c.slug,
      next: { categorySlug: c.slug, discountOnly: false, query: "" },
    })),
    {
      href: "/products?discount=1",
      label: "العروض",
      active: filters.discountOnly,
      next: { categorySlug: null, discountOnly: true, query: "" },
    },
  ];

  const allProductsFilters: ResolvedProductFilters = {
    categorySlug: null,
    discountOnly: false,
    query: "",
  };

  return (
    <div className="container-page py-10 sm:py-12">
      <header className="mb-6">
        <h1 className="text-2xl font-bold sm:text-3xl">{heading}</h1>
        <p className="mt-2 text-sm text-muted">
          تشكيلة مختارة بعناية من المنتجات المميزة
        </p>
      </header>

      {filters.query ? <SearchTracker query={filters.query} /> : null}

      {/* Category filter chips */}
      <nav
        className="mb-8 flex flex-wrap gap-2"
        aria-label="تصفية حسب التصنيف"
      >
        {chips.map((chip) => (
          <Link
            key={chip.href}
            href={chip.href}
            prefetch={false}
            onClick={(event) => updateFilters(event, chip.href, chip.next)}
            className={cn(
              "rounded-lg border px-4 py-2 text-sm font-semibold transition-colors",
              chip.active
                ? "border-brand-ink bg-brand-soft text-brand-ink"
                : "border-line bg-white text-ink/70 hover:border-brand-line hover:text-brand-ink"
            )}
            aria-current={chip.active ? "page" : undefined}
          >
            {chip.label}
          </Link>
        ))}
      </nav>

      {visibleProducts.length === 0 ? (
        <EmptyState
          title={
            filters.query
              ? `لا توجد نتائج تطابق «${filters.query}»`
              : "لا توجد منتجات في هذا التصنيف حاليًا"
          }
          description="جرّب كلمة بحث مختلفة أو تصفح كل المنتجات."
          action={
            <Link
              href="/products"
              prefetch={false}
              onClick={(event) =>
                updateFilters(event, "/products", allProductsFilters)
              }
              className="inline-flex h-11 items-center justify-center rounded-lg bg-brand px-6 text-sm font-bold text-ink transition-colors hover:bg-brand-strong"
            >
              كل المنتجات
            </Link>
          }
        />
      ) : (
        <div className="space-y-6">
          <p className="text-sm text-muted">
            {formatNumber(visibleProducts.length)} منتجًا متاحًا
          </p>
          {/* First row is above the fold on mobile — eager-load it. */}
          <ProductGrid products={visibleProducts} eagerCount={2} />
        </div>
      )}
    </div>
  );
}
