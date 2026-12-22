/**
 * bitora cart store — dependency-free, localStorage-persisted,
 * cross-tab sync. Lines are keyed by product + size + color.
 *
 * Prices kept here are for DISPLAY ONLY. The server always re-quotes
 * prices and recalculates totals at checkout (create_order RPC fetches
 * authoritative prices from the database).
 */

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { MAX_QTY_PER_LINE } from "@/lib/constants";
import {
  normalizeQuantityTiers,
  priceCartItems,
  roundMoney,
  type QuantityTier,
} from "@/lib/offers";

export type CartItem = {
  productId: string;
  slug: string;
  name: string;
  image: string | null;
  size: string;
  color: string | null;
  price: number;
  quantity: number;
  maxStock: number;
  /** Display hint only — the server quote is authoritative. */
  freeShipping: boolean;
  /** Display hints for offers — the server quote is authoritative. */
  quantityTiers?: QuantityTier[];
  bundleProductId?: string | null;
  bundlePrice?: number | null;
};

export type AddCartItemInput = {
  productId: string;
  slug: string;
  name: string;
  image: string | null;
  size: string;
  color?: string | null;
  price: number;
  quantity: number;
  maxStock: number;
  freeShipping?: boolean;
  quantityTiers?: QuantityTier[] | null;
  bundleProductId?: string | null;
  bundlePrice?: number | null;
};

const STORAGE_KEY = "balto-scrub-cart-v1";
const EMPTY: CartItem[] = [];

let state: CartItem[] = EMPTY;
let hydrated = false;
const listeners = new Set<() => void>();

function isValidItem(value: unknown): value is CartItem {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.productId === "string" &&
    typeof v.slug === "string" &&
    typeof v.name === "string" &&
    (v.image === null || typeof v.image === "string") &&
    typeof v.size === "string" &&
    (v.color === null || typeof v.color === "string") &&
    typeof v.price === "number" &&
    Number.isFinite(v.price) &&
    typeof v.quantity === "number" &&
    Number.isInteger(v.quantity) &&
    typeof v.maxStock === "number"
  );
}

function normalizeBundleProductId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeBundlePrice(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return null;
  }
  return roundMoney(value);
}

function normalize(item: CartItem): CartItem {
  return {
    ...item,
    color: item.color ?? null,
    // Older localStorage carts have no flag — default to false.
    freeShipping: item.freeShipping === true,
    quantity: Math.min(
      Math.max(1, Math.floor(item.quantity)),
      Math.max(1, Math.min(item.maxStock, MAX_QTY_PER_LINE))
    ),
    quantityTiers: normalizeQuantityTiers(item.quantityTiers),
    bundleProductId: normalizeBundleProductId(item.bundleProductId),
    bundlePrice: normalizeBundlePrice(item.bundlePrice),
  };
}

function readFromStorage(): CartItem[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return EMPTY;
    return parsed.filter(isValidItem).map((item) => normalize(item));
  } catch {
    return EMPTY;
  }
}

function persist(): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage full / private mode — cart still works in-memory.
  }
}

function emit(): void {
  for (const listener of listeners) listener();
}

function hydrate(): void {
  if (hydrated || typeof window === "undefined") return;
  hydrated = true;
  state = readFromStorage();
}

function setItems(next: CartItem[]): void {
  state = next;
  persist();
  emit();
}

function sameLine(
  item: { productId: string; size: string; color: string | null },
  productId: string,
  size: string,
  color: string | null
): boolean {
  return (
    item.productId === productId &&
    item.size === size &&
    (item.color ?? null) === (color ?? null)
  );
}

/* ---------------- pure helpers (unit-tested) ---------------- */

export function maxAllowedFor(item: { maxStock: number }): number {
  return Math.min(Math.max(item.maxStock, 1), MAX_QTY_PER_LINE);
}

export function mergeCartItem(
  items: CartItem[],
  input: AddCartItemInput
): CartItem[] {
  const color = input.color ?? null;
  const index = items.findIndex((i) =>
    sameLine(i, input.productId, input.size, color)
  );
  const cap = maxAllowedFor(input);

  if (index === -1) {
    return [
      ...items,
      {
        ...input,
        color,
        freeShipping: input.freeShipping === true,
        quantity: Math.min(Math.max(1, input.quantity), cap),
        quantityTiers: normalizeQuantityTiers(input.quantityTiers),
        bundleProductId: normalizeBundleProductId(input.bundleProductId),
        bundlePrice: normalizeBundlePrice(input.bundlePrice),
      },
    ];
  }

  const next = items.slice();
  const existing = next[index]!;
  next[index] = {
    ...existing,
    price: input.price,
    image: input.image ?? existing.image,
    freeShipping: input.freeShipping === true,
    quantity: Math.min(existing.quantity + input.quantity, cap),
    quantityTiers:
      input.quantityTiers !== undefined
        ? normalizeQuantityTiers(input.quantityTiers)
        : normalizeQuantityTiers(existing.quantityTiers),
    bundleProductId:
      input.bundleProductId !== undefined
        ? normalizeBundleProductId(input.bundleProductId)
        : normalizeBundleProductId(existing.bundleProductId),
    bundlePrice:
      input.bundlePrice !== undefined
        ? normalizeBundlePrice(input.bundlePrice)
        : normalizeBundlePrice(existing.bundlePrice),
  };
  return next;
}

export function withQuantity(
  items: CartItem[],
  productId: string,
  size: string,
  color: string | null,
  quantity: number
): CartItem[] {
  return items.map((item) =>
    sameLine(item, productId, size, color)
      ? {
          ...item,
          quantity: Math.min(
            Math.max(1, Math.floor(quantity)),
            maxAllowedFor(item)
          ),
        }
      : item
  );
}

/* ---------------- store ---------------- */

export const cartStore = {
  addItem(input: AddCartItemInput): void {
    setItems(mergeCartItem(state, input));
  },
  removeItem(productId: string, size: string, color: string | null): void {
    setItems(
      state.filter((i) => !sameLine(i, productId, size, color ?? null))
    );
  },
  setQuantity(
    productId: string,
    size: string,
    color: string | null,
    quantity: number
  ): void {
    setItems(withQuantity(state, productId, size, color, quantity));
  },
  clear(): void {
    setItems([]);
  },
  /** Refresh authoritative prices/stock from the server quote. */
  syncQuotes(
    lines: {
      productId: string;
      size: string;
      color: string | null;
      price: number;
      maxStock: number;
      freeShipping?: boolean;
      quantityTiers?: QuantityTier[];
      bundleProductId?: string | null;
      bundlePrice?: number | null;
    }[]
  ): void {
    if (lines.length === 0) return;
    setItems(
      state.map((item) => {
        const line = lines.find((l) =>
          sameLine(l, item.productId, item.size, l.color ?? null)
        );
        if (!line) return item;
        const maxStock = Math.max(0, line.maxStock);
        return {
          ...item,
          price: line.price,
          maxStock,
          freeShipping:
            typeof line.freeShipping === "boolean"
              ? line.freeShipping
              : item.freeShipping,
          ...(line.quantityTiers !== undefined
            ? { quantityTiers: normalizeQuantityTiers(line.quantityTiers) }
            : {}),
          ...(line.bundleProductId !== undefined
            ? {
                bundleProductId: normalizeBundleProductId(
                  line.bundleProductId
                ),
              }
            : {}),
          ...(line.bundlePrice !== undefined
            ? { bundlePrice: normalizeBundlePrice(line.bundlePrice) }
            : {}),
          quantity: Math.min(
            item.quantity,
            Math.max(1, Math.min(maxStock, MAX_QTY_PER_LINE))
          ),
        };
      })
    );
  },
};

/* ---------------- react binding ---------------- */

export function subscribe(listener: () => void): () => void {
  hydrate();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getSnapshot(): CartItem[] {
  hydrate();
  return state;
}

export function getServerSnapshot(): CartItem[] {
  return EMPTY;
}

export function useCart() {
  const items = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const count = useMemo(
    () => items.reduce((sum, i) => sum + i.quantity, 0),
    [items]
  );
  const pricing = useMemo(
    () =>
      priceCartItems(
        items.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
          unitPrice: item.price,
          quantityTiers: item.quantityTiers,
          bundleProductId: item.bundleProductId,
          bundlePrice: item.bundlePrice,
        }))
      ),
    [items]
  );
  const subtotal = pricing.subtotal;

  const clear = useCallback(() => cartStore.clear(), []);

  return { items, count, subtotal, pricing, clear };
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key === STORAGE_KEY) {
      state = readFromStorage();
      emit();
    }
  });
}
