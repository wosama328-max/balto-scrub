import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ProductGrid } from "@/components/products/product-card";
import { SearchTracker } from "@/components/analytics/search-tracker";
import { ProductGridSkeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { getActiveProducts } from "@/lib/db/products";
import { getCategories } from "@/lib/db/categories";
import { formatNumber } from "@/lib/format";
import { SITE } from "@/lib/constants";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

type PageProps = {
  searchParams: Promise<{ category?: string; discount?: string; q?: string }>;
};

export async function generateMetadata({
  searchParams,
}: PageProps): Promise<Metadata> {
  const { q } = await searchParams;
  if (q && q.trim().length > 0) {
    return {
      title: `نتائج البحث: ${q.trim().slice(0, 40)}`,
      robots: { index: false, follow: true },
    };
  }
  return {
    title: "المنتجات",
    description: `تصفح تشكيلة ${SITE.name} من الإلكترونيات والمنزل والموضة والجمال والمزيد.`,
    alternates: { canonical: "/products" },
  };
}

export default async function ProductsPage({ searchParams }: PageProps) {
  const { category, discount, q } = await searchParams;
  const discountOnly = discount === "1";
  const query = typeof q === "string" ? q.trim().slice(0, 60) : "";

  const categories = await getCategories();
  const activeCategory = categories.find((c) => c.slug === category) ?? null;
  const heading = query
    ? `نتائج البحث عن: ${query}`
    : discountOnly
      ? "العروض"
      : (activeCategory?.name ?? "كل المنتجات");

  const chips = [
    { href: "/products", label: "الكل", active: !category && !discountOnly },
    ...categories.map((c) => ({
      href: `/products?category=${c.slug}`,
      label: c.name,
      active: category === c.slug,
    })),
    {
      href: "/products?discount=1",
      label: "العروض",
      active: discountOnly,
    },
  ];

  return (
    <div className="container-page py-10 sm:py-12">
      <header className="mb-6">
        <h1 className="text-2xl font-bold sm:text-3xl">{heading}</h1>
        <p className="mt-2 text-sm text-muted">
          تشكيلة مختارة بعناية من المنتجات المميزة
        </p>
      </header>

      {query ? <SearchTracker query={query} /> : null}

      {/* Category filter chips */}
      <nav
        className="mb-8 flex flex-wrap gap-2"
        aria-label="تصفية حسب التصنيف"
      >
        {chips.map((chip) => (
          <Link
            key={chip.href}
            href={chip.href}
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

      {/* Keyed by the active filter so switching chips re-shows the
          skeleton instead of freezing the old grid while loading. */}
      <Suspense
        key={`${category ?? "all"}|${discountOnly ? "discount" : "none"}`}
        fallback={<ProductGridSkeleton />}
      >
        <ProductsResult
          categorySlug={category ?? null}
          discountOnly={discountOnly}
          query={query}
        />
      </Suspense>
    </div>
  );
}

async function ProductsResult({
  categorySlug,
  discountOnly,
  query,
}: {
  categorySlug: string | null;
  discountOnly: boolean;
  query: string;
}) {
  const products = await getActiveProducts({
    categorySlug,
    discountOnly,
    q: query || null,
  });

  if (products.length === 0) {
    return (
      <EmptyState
        title={query ? `لا توجد نتائج تطابق «${query}»` : "لا توجد منتجات في هذا التصنيف حاليًا"}
        description="جرّب كلمة بحث مختلفة أو تصفح كل المنتجات."
        action={
          <Link
            href="/products"
            className="inline-flex h-11 items-center justify-center rounded-lg bg-brand px-6 text-sm font-bold text-ink transition-colors hover:bg-brand-strong"
          >
            كل المنتجات
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted">
        {formatNumber(products.length)} منتجًا متاحًا
      </p>
      {/* First row is above the fold on mobile — eager-load it. */}
      <ProductGrid products={products} eagerCount={2} />
    </div>
  );
}
