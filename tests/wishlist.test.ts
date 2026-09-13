import { beforeAll, describe, expect, it } from "vitest";
import {
  FREE_SHIPPING_THRESHOLD,
  LOW_STOCK_THRESHOLD,
  SHIPPING_FEE,
} from "@/lib/constants";
import {
  toggleWishlistItem,
  type WishlistItem,
} from "@/lib/wishlist/store";

beforeAll(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fake.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "fake-anon-key";
});

describe("shipping model constants", () => {
  it("uses sane, SQL-synced values", () => {
    expect(FREE_SHIPPING_THRESHOLD).toBeGreaterThan(SHIPPING_FEE);
    expect(FREE_SHIPPING_THRESHOLD).toBe(1000);
    expect(SHIPPING_FEE).toBe(50);
    expect(LOW_STOCK_THRESHOLD).toBeGreaterThanOrEqual(1);
  });
});

const ITEM: WishlistItem = {
  productId: "11111111-1111-1111-1111-111111111111",
  slug: "scrub-green",
  name: "اسكراب أخضر",
  image: null,
};

const OTHER: WishlistItem = {
  productId: "22222222-2222-2222-2222-222222222222",
  slug: "balto-white",
  name: "بالطو أبيض",
  image: null,
};

describe("toggleWishlistItem", () => {
  it("adds a new item to the front", () => {
    const next = toggleWishlistItem([], ITEM);
    expect(next).toHaveLength(1);
    expect(next[0]?.productId).toBe(ITEM.productId);
  });

  it("keeps the newest additions first", () => {
    const next = toggleWishlistItem([ITEM], OTHER);
    expect(next.map((i) => i.productId)).toEqual([
      OTHER.productId,
      ITEM.productId,
    ]);
  });

  it("removes an existing item (toggle off)", () => {
    const next = toggleWishlistItem([ITEM, OTHER], ITEM);
    expect(next.map((i) => i.productId)).toEqual([OTHER.productId]);
  });

  it("never duplicates the same product", () => {
    let items = toggleWishlistItem([], ITEM);
    items = toggleWishlistItem(items, ITEM);
    expect(items).toHaveLength(0); // second toggle removes it
  });
});
