/**
 * Client-safe Meta helpers & constants (no server imports).
 *
 * Shared by the browser Pixel (`src/lib/meta/pixel.ts`), the server
 * Conversions API (`src/lib/meta/server.ts`) and the tracking endpoint
 * so Pixel and CAPI always send the same event id + custom data.
 */

export const META_PIXEL_ID_PATTERN = /^\d{10,20}$/;

/** Returns a valid Pixel ID or null (empty/invalid values are ignored). */
export function normalizeMetaPixelId(
  value: string | null | undefined
): string | null {
  const trimmed = value?.trim() ?? "";
  return META_PIXEL_ID_PATTERN.test(trimmed) ? trimmed : null;
}

export type MetaStandardEventName =
  | "PageView"
  | "ViewContent"
  | "AddToCart"
  | "AddToWishlist"
  | "InitiateCheckout"
  | "Search"
  | "Purchase";

/** Client-side events accepted by /api/track (purchase is server-only). */
export const CLIENT_ANALYTICS_EVENT_TYPES = [
  "view_content",
  "add_to_cart",
  "remove_from_cart",
  "add_to_wishlist",
  "remove_from_wishlist",
  "search",
  "initiate_checkout",
  "submit_review",
] as const;

export type ClientAnalyticsEventType =
  (typeof CLIENT_ANALYTICS_EVENT_TYPES)[number];

/** Events that also map to a standard Meta Pixel/CAPI event. */
export const ANALYTICS_EVENT_META_NAME: Partial<
  Record<ClientAnalyticsEventType, MetaStandardEventName>
> = {
  view_content: "ViewContent",
  add_to_cart: "AddToCart",
  add_to_wishlist: "AddToWishlist",
  search: "Search",
  initiate_checkout: "InitiateCheckout",
};

export type MetaContentsItem = {
  id: string;
  quantity: number;
  item_price: number;
};

export type MetaCustomData = Record<string, unknown>;

/** Product ID for Meta content_ids (falls back to a stable slug key). */
export function metaContentId(
  productId: string | null | undefined,
  productSlug: string | null | undefined
): string | null {
  const id = productId?.trim();
  if (id) return id.slice(0, 120);
  const slug = productSlug?.trim();
  return slug ? `slug:${slug.slice(0, 110)}` : null;
}

function toFiniteNumber(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function toPositiveInt(value: unknown): number | null {
  const n = toFiniteNumber(value);
  if (n === null || n < 1) return null;
  return Math.min(100, Math.floor(n));
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function readContents(value: unknown): MetaContentsItem[] {
  if (!Array.isArray(value)) return [];
  const items: MetaContentsItem[] = [];
  for (const raw of value) {
    if (typeof raw !== "object" || raw === null) continue;
    const row = raw as Record<string, unknown>;
    if (typeof row.id !== "string" || row.id.trim().length === 0) continue;
    const quantity = toPositiveInt(row.quantity);
    const price = toFiniteNumber(row.item_price);
    if (quantity === null || price === null) continue;
    items.push({
      id: row.id.trim().slice(0, 120),
      quantity,
      item_price: roundMoney(Math.max(0, price)),
    });
    if (items.length >= 20) break;
  }
  return items;
}

/**
 * Builds Meta custom_data for a tracked client event. Returns null for
 * events with no standard Meta equivalent (remove_*, submit_review).
 *
 * The browser Pixel and the server Conversions API both call this, so
 * their payloads stay identical.
 */
export function buildMetaCustomData(input: {
  eventType: ClientAnalyticsEventType;
  productId?: string | null;
  productSlug?: string | null;
  value?: number | null;
  metadata?: Record<string, unknown> | null;
}): MetaCustomData | null {
  if (!ANALYTICS_EVENT_META_NAME[input.eventType]) return null;

  const metadata = input.metadata ?? {};

  if (input.eventType === "search") {
    const query =
      typeof metadata.query === "string"
        ? metadata.query.trim().slice(0, 100)
        : "";
    return query ? { search_string: query } : {};
  }

  if (input.eventType === "initiate_checkout") {
    const contents = readContents(metadata.contents);
    const numItems =
      toPositiveInt(metadata.numItems) ??
      contents.reduce((sum, item) => sum + item.quantity, 0);
    const value = toFiniteNumber(input.value);
    return {
      ...(contents.length > 0
        ? {
            contents,
            content_ids: contents.map((item) => item.id),
            content_type: "product",
          }
        : {}),
      ...(value !== null
        ? { value: roundMoney(Math.max(0, value)), currency: "EGP" }
        : {}),
      ...(numItems > 0 ? { num_items: numItems } : {}),
    };
  }

  const contentId =
    metaContentId(input.productId, input.productSlug) ??
    (typeof metadata.contentId === "string"
      ? metadata.contentId.trim().slice(0, 120)
      : null);
  const price =
    toFiniteNumber(metadata.price) ?? toFiniteNumber(input.value) ?? 0;
  const quantity = toPositiveInt(metadata.quantity) ?? 1;
  const value = toFiniteNumber(input.value) ?? price * quantity;
  const name =
    typeof metadata.productName === "string"
      ? metadata.productName.trim().slice(0, 200)
      : "";

  const contents = contentId
    ? [{ id: contentId, quantity, item_price: roundMoney(Math.max(0, price)) }]
    : [];

  return {
    ...(contents.length > 0
      ? {
          contents,
          content_ids: contents.map((item) => item.id),
          content_type: "product",
        }
      : {}),
    ...(value > 0
      ? { value: roundMoney(value), currency: "EGP" }
      : {}),
    ...(name ? { content_name: name } : {}),
  };
}
