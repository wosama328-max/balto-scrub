/**
 * بالطو واسكراب wishlist store — dependency-free, localStorage-persisted,
 * cross-tab sync. Stores a minimal snapshot per product (the details
 * page fetches fresh data server-side; this store only powers the
 * heart states, the header count and the wishlist page links).
 */

import { useCallback, useMemo, useSyncExternalStore } from "react";

export type WishlistItem = {
  productId: string;
  slug: string;
  name: string;
  image: string | null;
};

const STORAGE_KEY = "balto-scrub-wishlist-v1";
const MAX_ITEMS = 100;
const EMPTY: WishlistItem[] = [];

let state: WishlistItem[] = EMPTY;
let hydrated = false;
const listeners = new Set<() => void>();

function isValidItem(value: unknown): value is WishlistItem {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.productId === "string" &&
    /^[0-9a-f-]{36}$/i.test(v.productId) &&
    typeof v.slug === "string" &&
    typeof v.name === "string" &&
    (v.image === null || typeof v.image === "string")
  );
}

function readFromStorage(): WishlistItem[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return EMPTY;
    const seen = new Set<string>();
    const items = (parsed as unknown[])
      .filter(isValidItem)
      .filter((item) => {
        if (seen.has(item.productId)) return false;
        seen.add(item.productId);
        return true;
      })
      .slice(0, MAX_ITEMS);
    return items;
  } catch {
    return EMPTY;
  }
}

function persist(): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage full / private mode — wishlist still works in-memory.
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

function setItems(next: WishlistItem[]): void {
  state = next;
  persist();
  emit();
}

/* ---------------- pure helpers (unit-tested) ---------------- */

/** Toggles a product in the wishlist and returns the next list. */
export function toggleWishlistItem(
  items: WishlistItem[],
  item: WishlistItem
): WishlistItem[] {
  const exists = items.some((i) => i.productId === item.productId);
  if (exists) {
    return items.filter((i) => i.productId !== item.productId);
  }
  const next = [item, ...items.filter((i) => i.productId !== item.productId)];
  return next.slice(0, MAX_ITEMS);
}

/* ---------------- store api ---------------- */

function addItem(item: WishlistItem): void {
  hydrate();
  setItems(toggleWishlistItem(state, item));
}

function removeItem(productId: string): void {
  hydrate();
  setItems(state.filter((i) => i.productId !== productId));
}

function clear(): void {
  hydrate();
  setItems(EMPTY);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): WishlistItem[] {
  hydrate();
  return state;
}

/** Server render: the wishlist is client-only, so it starts empty. */
function getServerSnapshot(): WishlistItem[] {
  return EMPTY;
}

export const wishlistStore = {
  addItem,
  removeItem,
  clear,
  subscribe,
};

export function useWishlist() {
  const items = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const has = useCallback(
    (productId: string) => items.some((i) => i.productId === productId),
    [items]
  );

  return useMemo(
    () => ({ items, count: items.length, has }),
    [items, has]
  );
}
