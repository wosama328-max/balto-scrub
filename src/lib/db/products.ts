import { cache } from "react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabasePublicConfig } from "@/lib/env";
import { STORAGE_BUCKET } from "@/lib/constants";
import { normalizeQuantityTiers } from "@/lib/offers";
import {
  sanitizeProductSearch,
  type ProductFilters,
} from "@/lib/product-filters";
import type {
  ProductColorInfo,
  ProductColorRow,
  ProductDetails,
  ProductImageInfo,
  ProductVideoInfo,
  ProductSizeInfo,
  ProductSummary,
  ProductImageRow,
  ProductVideoRow,
  ProductSizeRow,
  ProductRow,
  ProductSourcingRow,
  ProductSourcingInfo,
  CategoryRow,
  CategoryInfo,
} from "@/lib/db/types";

/* ---------------- helpers ---------------- */

const SIZE_ORDER = [
  "XXS",
  "XS",
  "S",
  "M",
  "L",
  "XL",
  "XXL",
  "3XL",
  "4XL",
  "5XL",
];

export function sizeCompare(a: string, b: string): number {
  const ia = SIZE_ORDER.indexOf(a.toUpperCase());
  const ib = SIZE_ORDER.indexOf(b.toUpperCase());
  if (ia === -1 && ib === -1) return a.localeCompare(b, "ar");
  if (ia === -1) return 1;
  if (ib === -1) return -1;
  return ia - ib;
}

function toNumber(value: number | string | null | undefined): number {
  if (value === null || value === undefined) return 0;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Resolves a product image reference to a URL.
 * - Supabase Storage path (e.g. `products/{id}/x.jpg`) -> public URL
 * - Full external URL (https://...) -> used as-is (demo seed photos)
 */
export function getProductImageUrl(
  storagePath: string | null | undefined
): string | null {
  if (!storagePath) return null;
  if (/^https?:\/\//i.test(storagePath)) return storagePath;
  const { supabaseUrl } = getSupabasePublicConfig();
  return `${supabaseUrl}/storage/v1/object/public/${STORAGE_BUCKET}/${storagePath}`;
}

/* ---------------- raw shapes ---------------- */

const SUMMARY_PRODUCT_SELECT =
  "id, name, slug, created_at, price, old_price, is_active, featured, free_shipping, quantity_tiers, bundle_product_id, bundle_price, material, gender, fit, usage_note, categories(id, name, slug, description, sort_order, is_active, created_at), product_images(id, product_id, storage_path, alt, color, sort_order, created_at), product_sizes(id, product_id, size, stock), product_colors(id, product_id, name, hex)";

const PRODUCT_SELECT = `${SUMMARY_PRODUCT_SELECT}, description, updated_at, product_videos(id, product_id, storage_path, title, sort_order, created_at)`;

/**
 * Admin-only select: joins the sourcing table (platform + real cost).
 * NEVER use this in storefront queries — anon has no read policy on
 * product_sourcing, so the join would fail / leak nothing.
 */
const ADMIN_PRODUCT_SELECT = `${PRODUCT_SELECT}, product_sourcing(product_id, platform, cost_price, supplier_url, supplier_note)`;

type RawProduct = Omit<ProductRow, "category_id"> & {
  category_id?: string | null;
  categories?: CategoryRow | CategoryRow[] | null;
  product_images?: ProductImageRow[];
  product_videos?: ProductVideoRow[];
  product_sizes?: ProductSizeRow[];
  product_colors?: ProductColorRow[];
  product_sourcing?: ProductSourcingRow | ProductSourcingRow[] | null;
};

function toRawProduct(row: unknown): RawProduct {
  return row as RawProduct;
}

function mapImages(rows: ProductImageRow[] | undefined): ProductImageInfo[] {
  return (rows ?? [])
    .slice()
    .sort(
      (a, b) =>
        a.sort_order - b.sort_order ||
        a.created_at.localeCompare(b.created_at)
    )
    .map((img) => ({
      id: img.id,
      url: getProductImageUrl(img.storage_path) ?? "",
      storagePath: img.storage_path,
      alt: img.alt,
      color: typeof img.color === "string" && img.color.trim() ? img.color.trim() : null,
      sortOrder: img.sort_order,
    }))
    .filter((img) => img.url.length > 0);
}

function mapVideos(rows: ProductVideoRow[] | undefined): ProductVideoInfo[] {
  return (rows ?? [])
    .slice()
    .sort(
      (a, b) =>
        a.sort_order - b.sort_order ||
        a.created_at.localeCompare(b.created_at)
    )
    .map((video) => ({
      id: video.id,
      url: getProductImageUrl(video.storage_path) ?? "",
      storagePath: video.storage_path,
      title: video.title,
      sortOrder: video.sort_order,
    }))
    .filter((video) => video.url.length > 0);
}

function mapSizes(rows: ProductSizeRow[] | undefined): ProductSizeInfo[] {
  return (rows ?? [])
    .slice()
    .sort((a, b) => sizeCompare(a.size, b.size))
    .map((s) => ({ id: s.id, size: s.size, stock: s.stock }));
}

function mapColors(rows: ProductColorRow[] | undefined): ProductColorInfo[] {
  return (rows ?? []).map((c) => ({ id: c.id, name: c.name, hex: c.hex }));
}

function mapSourcing(
  row: ProductSourcingRow | ProductSourcingRow[] | null | undefined
): ProductSourcingInfo | null {
  if (!row) return null;
  const single = Array.isArray(row) ? row[0] : row;
  if (!single) return null;
  return {
    platform: single.platform,
    costPrice: toNumber(single.cost_price),
    supplierUrl: single.supplier_url ?? null,
    supplierNote: single.supplier_note ?? null,
  };
}

function mapCategory(
  row: CategoryRow | CategoryRow[] | null | undefined
): CategoryInfo | null {
  if (!row) return null;
  // PostgREST returns many-to-one embeds as objects; be defensive
  // in case an array sneaks through.
  const single = Array.isArray(row) ? row[0] : row;
  if (!single) return null;
  return {
    id: single.id,
    name: single.name,
    slug: single.slug,
    description: single.description,
    imageUrl: single.image_url ?? null,
  };
}

export function mapProductSummary(raw: RawProduct): ProductSummary {
  const images = mapImages(raw.product_images);
  const sizes = mapSizes(raw.product_sizes);
  const colors = mapColors(raw.product_colors);
  const price = toNumber(raw.price);
  const oldPrice =
    raw.old_price === null || raw.old_price === undefined
      ? null
      : toNumber(raw.old_price);
  const hasDiscount = oldPrice !== null && oldPrice > price;
  const totalStock = sizes.reduce((sum, s) => sum + s.stock, 0);
  const quantityTiers = normalizeQuantityTiers(raw.quantity_tiers);
  const bundleProductId =
    typeof raw.bundle_product_id === "string" &&
    raw.bundle_product_id.trim().length > 0
      ? raw.bundle_product_id.trim()
      : null;
  const bundlePriceValue =
    raw.bundle_price === null || raw.bundle_price === undefined
      ? null
      : toNumber(raw.bundle_price);
  const bundlePrice =
    bundlePriceValue !== null && bundlePriceValue > 0
      ? Math.round(bundlePriceValue * 100) / 100
      : null;

  return {
    id: raw.id,
    name: raw.name,
    slug: raw.slug,
    createdAt: raw.created_at,
    price,
    oldPrice,
    hasDiscount,
    discountPercent: hasDiscount
      ? Math.round(((oldPrice - price) / oldPrice) * 100)
      : 0,
    imageUrl: images[0]?.url ?? null,
    category: mapCategory(raw.categories),
    material: raw.material,
    gender: raw.gender,
    fit: raw.fit,
    usageNote: raw.usage_note,
    sizes: sizes.map((s) => ({ size: s.size, stock: s.stock })),
    colors,
    totalStock,
    inStock: totalStock > 0,
    isActive: raw.is_active,
    featured: raw.featured,
    freeShipping: Boolean(raw.free_shipping),
    quantityTiers,
    bundleProductId,
    bundlePrice,
    sourcing: mapSourcing(raw.product_sourcing),
  };
}

export function mapProduct(raw: RawProduct): ProductDetails {
  const summary = mapProductSummary(raw);
  const images = mapImages(raw.product_images);
  const videos = mapVideos(raw.product_videos);

  return {
    ...summary,
    description: raw.description,
    images,
    videos,
    updatedAt: raw.updated_at,
  };
}

/* ---------------- queries (public store) ---------------- */

export type { ProductFilters };

/** Active products, newest first. Optional category / offers filters. */
export async function getActiveProducts(
  filters: ProductFilters = {}
): Promise<ProductSummary[]> {
  const supabase = await createSupabaseServerClient();

  // Filtering on an embedded relation only filters parent rows when it is an
  // inner join (`!inner`); without it PostgREST keeps every product and just
  // nulls out the non-matching embed.
  const select = filters.categorySlug
    ? SUMMARY_PRODUCT_SELECT.replace("categories(", "categories!inner(")
    : SUMMARY_PRODUCT_SELECT;

  let query = supabase
    .from("products")
    .select(select)
    .eq("is_active", true);

  if (filters.categorySlug) {
    query = query.eq("categories.slug", filters.categorySlug);
  }
  if (filters.discountOnly) {
    query = query.not("old_price", "is", null).gt("old_price", 0);
  }
  const q = filters.q ? sanitizeProductSearch(filters.q) : "";
  if (q.length > 0) {
    query = query.ilike("name", `%${q}%`);
  }

  // Manual display order (managed from the admin), newest first as
  // a tie-breaker.
  const { data, error } = await query
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: false });

  if (error) throw new Error(`Failed to load products: ${error.message}`);
  return (data ?? []).map((raw) => mapProductSummary(toRawProduct(raw)));
}

/** Product summaries for an explicit id list (wishlist page). */
export async function getProductsByIds(
  ids: string[]
): Promise<ProductSummary[]> {
  const valid = ids.filter((id) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  );
  if (valid.length === 0) return [];

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("products")
    .select(SUMMARY_PRODUCT_SELECT)
    .eq("is_active", true)
    .in("id", valid);

  if (error) throw new Error(`Failed to load products: ${error.message}`);

  // Keep the caller's order (wishlist insertion order).
  const byId = new Map(
    (data ?? []).map((raw) => [
      toRawProduct(raw).id,
      mapProductSummary(toRawProduct(raw)),
    ])
  );
  return valid
    .map((id) => byId.get(id))
    .filter((p): p is NonNullable<ReturnType<typeof mapProduct>> => p !== undefined);
}

/** Featured products = "الأكثر مبيعًا" on the home page. Falls back to latest. */
export async function getBestSellers(
  limit = 8
): Promise<ProductSummary[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("products")
    .select(SUMMARY_PRODUCT_SELECT)
    .eq("is_active", true)
    .eq("featured", true)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) throw new Error(`Failed to load products: ${error.message}`);
  const featured = (data ?? []).map((raw) =>
    mapProductSummary(toRawProduct(raw))
  );
  if (featured.length > 0) return featured;

  // No featured products yet — fall back to the latest ones.
  return getNewArrivals(limit);
}

/** Latest products = "وصل حديثًا". */
export async function getNewArrivals(
  limit = 4
): Promise<ProductSummary[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("products")
    .select(SUMMARY_PRODUCT_SELECT)
    .eq("is_active", true)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) throw new Error(`Failed to load products: ${error.message}`);
  return (data ?? []).map((raw) => mapProductSummary(toRawProduct(raw)));
}

export const getProductBySlug = cache(
  async (slug: string): Promise<ProductDetails | null> => {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("products")
      .select(PRODUCT_SELECT)
      .eq("slug", slug)
      .eq("is_active", true)
      .maybeSingle();

    if (error) throw new Error(`Failed to load product: ${error.message}`);
    if (!data) return null;
    return mapProduct(toRawProduct(data));
  }
);

/**
 * "قد يعجبك أيضًا" — products from the same category come first, then the
 * latest products fill any remaining slots, so the list is always relevant
 * to what the visitor is viewing instead of a random slice.
 */
export const getRelatedProducts = cache(
  async (
    excludeId: string,
    categoryId: string | null,
    limit = 4
  ): Promise<ProductSummary[]> => {
    const supabase = await createSupabaseServerClient();

    const sameCategory: ProductSummary[] = [];
    if (categoryId) {
      const { data, error } = await supabase
        .from("products")
        .select(SUMMARY_PRODUCT_SELECT)
        .eq("is_active", true)
        .eq("category_id", categoryId)
        .neq("id", excludeId)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: false })
        .limit(limit);

      if (error) throw new Error(`Failed to load products: ${error.message}`);
      sameCategory.push(
        ...(data ?? []).map((raw) => mapProductSummary(toRawProduct(raw)))
      );
    }

    if (sameCategory.length >= limit) return sameCategory.slice(0, limit);

    // Category has fewer items than needed — fill the rest with the latest.
    const taken = new Set([excludeId, ...sameCategory.map((p) => p.id)]);
    const { data, error } = await supabase
      .from("products")
      .select(SUMMARY_PRODUCT_SELECT)
      .eq("is_active", true)
      .order("created_at", { ascending: false })
      .limit(limit + taken.size);

    if (error) throw new Error(`Failed to load products: ${error.message}`);
    const filler = (data ?? [])
      .map((raw) => mapProductSummary(toRawProduct(raw)))
      .filter((product) => !taken.has(product.id))
      .slice(0, limit - sameCategory.length);

    return [...sameCategory, ...filler];
  }
);

/* ---------------- queries (admin) ---------------- */

/**
 * Lightweight product list for admin pickers (banner links, etc.).
 * Ordered by the storefront display order.
 */
export async function getProductOptionsAdmin(): Promise<
  { id: string; name: string; slug: string; price: number }[]
> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("products")
    .select("id, name, slug, price")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: false });

  if (error) throw new Error(`Failed to load products: ${error.message}`);
  return (
    (data ?? []) as {
      id: string;
      name: string;
      slug: string;
      price: number | string;
    }[]
  ).map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    price: toNumber(row.price),
  }));
}

export async function getAllProductsAdmin(): Promise<ProductDetails[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("products")
    .select(ADMIN_PRODUCT_SELECT)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: false });

  if (error) throw new Error(`Failed to load products: ${error.message}`);
  return (data ?? []).map((raw) => mapProduct(toRawProduct(raw)));
}

export async function getProductByIdAdmin(
  id: string
): Promise<ProductDetails | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("products")
    .select(ADMIN_PRODUCT_SELECT)
    .eq("id", id)
    .maybeSingle();

  if (error) throw new Error(`Failed to load product: ${error.message}`);
  if (!data) return null;
  return mapProduct(toRawProduct(data));
}
