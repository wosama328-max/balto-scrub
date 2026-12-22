import type { Metadata } from "next";
import { ProductsBrowser } from "@/components/products/products-browser";
import { JsonLd } from "@/components/seo/json-ld";
import { getActiveProducts } from "@/lib/db/products";
import { getCategories } from "@/lib/db/categories";
import { resolveProductFilters } from "@/lib/product-filters";
import { SITE } from "@/lib/constants";
import { productsPageSchema } from "@/lib/structured-data";
import { buildOpenGraph, buildRobots, buildTwitter } from "@/lib/seo";

export const dynamic = "force-dynamic";

const PRODUCTS_DESCRIPTION = `تصفح تشكيلة ${SITE.name} من الإلكترونيات والمنزل والموضة والجمال والمزيد — دفع عند الاستلام وشحن لكل محافظات مصر.`;

type PageProps = {
  searchParams: Promise<{ category?: string; discount?: string; q?: string }>;
};

export async function generateMetadata({
  searchParams,
}: PageProps): Promise<Metadata> {
  const { q, discount } = await searchParams;
  const query = q?.trim() ?? "";

  if (query.length > 0) {
    const title = `نتائج البحث: ${query.slice(0, 40)}`;
    return {
      title,
      robots: { index: false, follow: true },
      openGraph: buildOpenGraph({
        title: `${title} | ${SITE.name}`,
        description: PRODUCTS_DESCRIPTION,
        url: "/products",
      }),
      twitter: buildTwitter({
        title: `${title} | ${SITE.name}`,
        description: PRODUCTS_DESCRIPTION,
      }),
    };
  }

  const title = discount === "1" ? "العروض والتخفيضات" : "المنتجات";
  const titleWithSite = `${title} | ${SITE.name}`;

  return {
    title,
    description: PRODUCTS_DESCRIPTION,
    alternates: { canonical: "/products" },
    robots: buildRobots(),
    openGraph: buildOpenGraph({
      title: titleWithSite,
      description: PRODUCTS_DESCRIPTION,
      url: "/products",
    }),
    twitter: buildTwitter({
      title: titleWithSite,
      description: PRODUCTS_DESCRIPTION,
    }),
  };
}

export default async function ProductsPage({ searchParams }: PageProps) {
  const { category, discount, q } = await searchParams;
  const filters = resolveProductFilters({ category, discount, q });

  // Load the catalog once and filter categories/offers/search on the client
  // so chip switching is instant instead of a fresh server roundtrip.
  const [categories, products] = await Promise.all([
    getCategories(),
    getActiveProducts(),
  ]);

  return (
    <>
      <JsonLd data={productsPageSchema(products)} />
      <ProductsBrowser
        key={`${filters.categorySlug ?? "all"}|${filters.discountOnly ? "discount" : "none"}|${filters.query}`}
        categories={categories}
        products={products}
        initialFilters={filters}
      />
    </>
  );
}
