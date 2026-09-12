import type { Metadata } from "next";
import Link from "next/link";
import { ProductGrid } from "@/components/products/product-card";
import { EmptyState } from "@/components/ui/empty-state";
import { getActiveProducts } from "@/lib/db/products";
import { getCategories } from "@/lib/db/categories";
import { formatNumber } from "@/lib/format";
import { SITE } from "@/lib/constants";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "المنتجات",
  description: `تصفح تشكيلة ${SITE.name} من البالطو الطبي والاسكراب والملابس الطبية.`,
  alternates: { canonical: "/products" },
};

type PageProps = {
  searchParams: Promise<{ category?: string; discount?: string }>;
};

export default async function ProductsPage({ searchParams }: PageProps) {
  const { category, discount } = await searchParams;
  const discountOnly = discount === "1";

  const [products, categories] = await Promise.all([
    getActiveProducts({
      categorySlug: category ?? null,
      discountOnly,
    }),
    getCategories(),
  ]);

  const activeCategory = categories.find((c) => c.slug === category) ?? null;
  const heading = discountOnly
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
          {products.length > 0
            ? `${formatNumber(products.length)} منتجًا متاحًا`
            : "تشكيلة مختارة بعناية من الملابس الطبية"}
        </p>
      </header>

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

      {products.length > 0 ? (
        <ProductGrid products={products} />
      ) : (
        <EmptyState
          title="لا توجد منتجات في هذا التصنيف حاليًا"
          description="جرّب تصنيفًا آخر أو تصفح كل المنتجات."
          action={
            <Link
              href="/products"
              className="inline-flex h-11 items-center justify-center rounded-lg bg-brand px-6 text-sm font-bold text-ink transition-colors hover:bg-brand-strong"
            >
              كل المنتجات
            </Link>
          }
        />
      )}
    </div>
  );
}
