import type { ProductSummary } from "@/lib/db/types";

export type ProductFilters = {
  categorySlug?: string | null;
  discountOnly?: boolean;
  /** Free-text search over product names. */
  q?: string | null;
};

export type ResolvedProductFilters = {
  categorySlug: string | null;
  discountOnly: boolean;
  query: string;
};

/** Strips characters that would break a PostgREST `ilike` filter. */
export function sanitizeProductSearch(q: string): string {
  return q.replace(/[,()%\\]/g, "").trim();
}

/** Normalises the `/products` URL query params used by server and client. */
export function resolveProductFilters(input: {
  category?: string | null;
  discount?: string | null;
  q?: string | null;
}): ResolvedProductFilters {
  const categorySlug =
    typeof input.category === "string" && input.category.length > 0
      ? input.category
      : null;
  const discountOnly = input.discount === "1";
  const query =
    typeof input.q === "string" ? input.q.trim().slice(0, 60) : "";

  return { categorySlug, discountOnly, query };
}

/**
 * In-memory equivalent of the storefront product filters, so the products
 * page can switch categories instantly without another server roundtrip.
 */
export function filterProducts(
  products: ProductSummary[],
  filters: ProductFilters = {}
): ProductSummary[] {
  const categorySlug = filters.categorySlug || null;
  const discountOnly = Boolean(filters.discountOnly);
  const query = filters.q ? sanitizeProductSearch(filters.q).toLowerCase() : "";

  if (!categorySlug && !discountOnly && query.length === 0) {
    return products;
  }

  return products.filter((product) => {
    if (categorySlug && product.category?.slug !== categorySlug) {
      return false;
    }
    if (
      discountOnly &&
      (product.oldPrice === null || product.oldPrice <= 0)
    ) {
      return false;
    }
    if (query.length > 0 && !product.name.toLowerCase().includes(query)) {
      return false;
    }
    return true;
  });
}
