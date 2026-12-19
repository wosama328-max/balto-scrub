import { cache } from "react";
import { getActiveProducts, getBestSellers, getNewArrivals } from "@/lib/db/products";
import { getCategories } from "@/lib/db/categories";
import type { CategoryInfo, ProductSummary } from "@/lib/db/types";

/**
 * Home-page data loaders.
 *
 * Every loader is fail-open (returns an empty list when the database is
 * unreachable) and memoised per request with React `cache()` so several
 * homepage sections can read the same catalog without extra queries.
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

export const loadBestSellers = cache(async (): Promise<ProductSummary[]> => {
  try {
    return await getBestSellers(15);
  } catch {
    return [];
  }
});

export const loadNewArrivals = cache(async (): Promise<ProductSummary[]> => {
  try {
    return await getNewArrivals(10);
  } catch {
    return [];
  }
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
