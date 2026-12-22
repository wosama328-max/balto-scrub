import { cache } from "react";
import { getActiveProducts } from "@/lib/db/products";
import { getCategories } from "@/lib/db/categories";
import type { CategoryInfo, ProductSummary } from "@/lib/db/types";

/**
 * Home-page data loaders.
 *
 * Every loader is fail-open (returns an empty list when the database is
 * unreachable) and memoised per request with React `cache()`. All product
 * sections derive their lists from the single catalog query so the homepage
 * only hits Supabase for the catalog + categories instead of issuing a
 * separate products query per section.
 */

export const loadCatalog = cache(async (): Promise<ProductSummary[]> => {
  try {
    return await getActiveProducts();
  } catch {
    return [];
  }
});

export const loadCategories = cache(async (): Promise<CategoryInfo[]> => {
  try {
    return await getCategories();
  } catch {
    return [];
  }
});

function byNewest(products: ProductSummary[]): ProductSummary[] {
  return products
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export const loadBestSellers = cache(async (): Promise<ProductSummary[]> => {
  const catalog = await loadCatalog();
  const featured = catalog.filter((product) => product.featured).slice(0, 15);
  if (featured.length > 0) return featured;

  // No featured products yet — fall back to the latest ones.
  return byNewest(catalog).slice(0, 15);
});

export const loadNewArrivals = cache(async (): Promise<ProductSummary[]> => {
  const catalog = await loadCatalog();
  return byNewest(catalog).slice(0, 10);
});

/** Discounted products, strongest discount first. */
export async function loadTopDeals(limit = 7): Promise<ProductSummary[]> {
  const catalog = await loadCatalog();
  return catalog
    .filter((product) => product.hasDiscount && product.oldPrice !== null)
    .slice()
    .sort((a, b) => b.discountPercent - a.discountPercent)
    .slice(0, limit);
}
