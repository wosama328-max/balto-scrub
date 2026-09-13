"use server";

import { getProductsByIds } from "@/lib/db/products";

/**
 * Product details for the wishlist page. Takes ids from the client's
 * localStorage wishlist and returns the active products (ordered by
 * the wishlist insertion order).
 */
export async function getWishlistProductsAction(
  ids: string[]
): Promise<ProductSummaryDTO[]> {
  const products = await getProductsByIds(
    (Array.isArray(ids) ? ids : []).slice(0, 100).map(String)
  );

  return products.map((p) => ({
    id: p.id,
    slug: p.slug,
    name: p.name,
    imageUrl: p.imageUrl,
    price: p.price,
    oldPrice: p.oldPrice,
    hasDiscount: p.hasDiscount,
    inStock: p.inStock,
    totalStock: p.totalStock,
  }));
}

type ProductSummaryDTO = {
  id: string;
  slug: string;
  name: string;
  imageUrl: string | null;
  price: number;
  oldPrice: number | null;
  hasDiscount: boolean;
  inStock: boolean;
  totalStock: number;
};
