/**
 * GTM / GA4 dataLayer helpers.
 *
 * Pushes standard ecommerce events (view_item, add_to_cart, begin_checkout,
 * purchase, ...) so the media buyer can read them from GTM without relying
 * on the first-party analytics API or the Meta Pixel.
 */

import type { ClientAnalyticsEventType } from "@/lib/meta/events";

declare global {
  interface Window {
    dataLayer?: unknown[];
  }
}

/** Maps internal analytics event names to standard GA4/GTM event names. */
export const DATA_LAYER_EVENT_NAMES: Record<
  ClientAnalyticsEventType,
  string
> = {
  view_content: "view_item",
  add_to_cart: "add_to_cart",
  remove_from_cart: "remove_from_cart",
  add_to_wishlist: "add_to_wishlist",
  remove_from_wishlist: "remove_from_wishlist",
  search: "search",
  initiate_checkout: "begin_checkout",
  submit_review: "submit_review",
};

const ECOMMERCE_EVENT_TYPES = new Set<ClientAnalyticsEventType>([
  "view_content",
  "add_to_cart",
  "remove_from_cart",
  "add_to_wishlist",
  "remove_from_wishlist",
  "initiate_checkout",
]);

const CURRENCY = "EGP";
const PURCHASE_ITEMS_PREFIX = "gtm_purchase_items_";

export type DataLayerItem = {
  item_id: string;
  item_name?: string;
  item_variant?: string;
  price?: number;
  quantity?: number;
};

export type DataLayerEventInput = {
  eventType: ClientAnalyticsEventType;
  productId?: string | null;
  productSlug?: string | null;
  value?: number | null;
  metadata?: Record<string, unknown> | null;
};

export type DataLayerEvent = {
  event: string;
  value?: number;
  currency?: string;
  transaction_id?: string;
  search_term?: string;
  ecommerce?: {
    currency: string;
    value?: number;
    transaction_id?: string;
    items?: DataLayerItem[];
  };
};

function cleanText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function finiteNumber(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function positiveInt(value: unknown): number | null {
  const n = finiteNumber(value);
  if (n === null || n < 1) return null;
  return Math.min(100, Math.floor(n));
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function buildVariant(row: Record<string, unknown>): string | undefined {
  const explicit = cleanText(row.item_variant) ?? cleanText(row.variant);
  if (explicit) return explicit;
  const size = cleanText(row.size);
  const color = cleanText(row.color);
  const parts = [size, color].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join(" / ") : undefined;
}

function normalizeItem(raw: unknown): DataLayerItem | null {
  if (typeof raw !== "object" || raw === null) return null;
  const row = raw as Record<string, unknown>;
  const id =
    cleanText(row.item_id) ??
    cleanText(row.id) ??
    cleanText(row.productId) ??
    cleanText(row.contentId) ??
    cleanText(row.productSlug) ??
    cleanText(row.slug);
  if (!id) return null;

  const name =
    cleanText(row.item_name) ??
    cleanText(row.name) ??
    cleanText(row.productName);
  const price =
    finiteNumber(row.price) ??
    finiteNumber(row.item_price) ??
    finiteNumber(row.unitPrice);
  const quantity = positiveInt(row.quantity) ?? 1;
  const variant = buildVariant(row);

  return {
    item_id: id,
    ...(name ? { item_name: name } : {}),
    ...(variant ? { item_variant: variant } : {}),
    ...(price !== null ? { price: roundMoney(Math.max(0, price)) } : {}),
    quantity,
  };
}

function normalizeItems(raw: unknown): DataLayerItem[] {
  if (!Array.isArray(raw)) return [];
  const items: DataLayerItem[] = [];
  for (const entry of raw) {
    const item = normalizeItem(entry);
    if (item) items.push(item);
    if (items.length >= 50) break;
  }
  return items;
}

function buildItems(input: DataLayerEventInput): DataLayerItem[] {
  const metadata = input.metadata ?? {};

  if (Array.isArray(metadata.items)) {
    const items = normalizeItems(metadata.items);
    if (items.length > 0) return items;
  }
  // Checkout's initiate_checkout metadata stores lines as `contents`.
  if (Array.isArray(metadata.contents)) {
    const items = normalizeItems(metadata.contents);
    if (items.length > 0) return items;
  }
  if (input.eventType === "search") return [];

  const id =
    cleanText(input.productId) ??
    cleanText(metadata.contentId) ??
    cleanText(input.productSlug) ??
    cleanText(metadata.slug);
  if (!id) return [];

  const name = cleanText(metadata.productName);
  const quantity = positiveInt(metadata.quantity) ?? 1;
  const value = finiteNumber(input.value);
  const explicitPrice = finiteNumber(metadata.price);
  const price =
    value !== null && quantity > 0
      ? roundMoney(Math.max(0, value / quantity))
      : explicitPrice !== null
        ? roundMoney(Math.max(0, explicitPrice))
        : undefined;
  const variant = buildVariant(metadata);

  return [
    {
      item_id: id,
      ...(name ? { item_name: name } : {}),
      ...(variant ? { item_variant: variant } : {}),
      ...(price !== undefined ? { price } : {}),
      quantity,
    },
  ];
}

/** Builds a standard dataLayer push for one client analytics event. */
export function buildDataLayerEvent(
  input: DataLayerEventInput
): DataLayerEvent {
  const event = DATA_LAYER_EVENT_NAMES[input.eventType];
  const metadata = input.metadata ?? {};

  if (input.eventType === "search") {
    const term = cleanText(metadata.query);
    return { event, ...(term ? { search_term: term } : {}) };
  }

  if (!ECOMMERCE_EVENT_TYPES.has(input.eventType)) {
    return { event };
  }

  const items = buildItems(input);
  const explicitValue = finiteNumber(input.value);
  const itemsValue = items.reduce(
    (sum, item) => sum + (item.price ?? 0) * (item.quantity ?? 1),
    0
  );
  const value = roundMoney(
    Math.max(0, explicitValue !== null ? explicitValue : itemsValue)
  );

  return {
    event,
    value,
    currency: CURRENCY,
    ecommerce: {
      currency: CURRENCY,
      value,
      items,
    },
  };
}

/** Builds the purchase push (top-level fields kept for Ads tags, plus items). */
export function buildPurchaseDataLayerEvent(input: {
  transactionId: string;
  value: number;
  currency?: string;
  items?: unknown[] | null;
}): DataLayerEvent {
  const currency = input.currency?.trim() || CURRENCY;
  const value = roundMoney(Math.max(0, finiteNumber(input.value) ?? 0));
  const items = normalizeItems(input.items ?? []);

  return {
    event: "purchase",
    transaction_id: input.transactionId,
    value,
    currency,
    ecommerce: {
      transaction_id: input.transactionId,
      value,
      currency,
      ...(items.length > 0 ? { items } : {}),
    },
  };
}

/** Pushes a payload onto window.dataLayer (safe when GTM has not loaded yet). */
export function pushDataLayer(payload: DataLayerEvent | Record<string, unknown>): void {
  if (typeof window === "undefined") return;
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push(payload);
}

/** Stores purchase items for the redirect from /checkout to /order-success. */
export function savePurchaseItems(
  transactionId: string,
  items: DataLayerItem[]
): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      `${PURCHASE_ITEMS_PREFIX}${transactionId}`,
      JSON.stringify(normalizeItems(items))
    );
  } catch {
    // sessionStorage may be blocked — purchase still fires without items.
  }
}

export function readPurchaseItems(transactionId: string): DataLayerItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.sessionStorage.getItem(
      `${PURCHASE_ITEMS_PREFIX}${transactionId}`
    );
    if (!raw) return [];
    return normalizeItems(JSON.parse(raw));
  } catch {
    return [];
  }
}
