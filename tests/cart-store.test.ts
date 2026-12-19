import { describe, expect, it } from "vitest";
import {
  maxAllowedFor,
  mergeCartItem,
  withQuantity,
  type AddCartItemInput,
  type CartItem,
} from "@/lib/cart/store";

function makeItem(overrides: Partial<CartItem> = {}): CartItem {
  return {
    productId: "p1",
    slug: "classic-medical-coat",
    name: "بالطو طبي كلاسيك",
    image: null,
    size: "L",
    color: null,
    price: 850,
    quantity: 1,
    maxStock: 10,
    freeShipping: false,
    ...overrides,
  };
}

function makeInput(overrides: Partial<AddCartItemInput> = {}): AddCartItemInput {
  return {
    productId: "p1",
    slug: "classic-medical-coat",
    name: "بالطو طبي كلاسيك",
    image: null,
    size: "L",
    color: null,
    price: 850,
    quantity: 1,
    maxStock: 10,
    freeShipping: false,
    ...overrides,
  };
}

describe("mergeCartItem", () => {
  it("adds a new line for a new product/size", () => {
    const items = [makeItem()];
    const next = mergeCartItem(items, makeInput({ productId: "p2", size: "M" }));
    expect(next).toHaveLength(2);
  });

  it("merges quantities for the same product and size", () => {
    const items = [makeItem({ quantity: 2 })];
    const next = mergeCartItem(items, makeInput({ quantity: 3 }));
    expect(next).toHaveLength(1);
    expect(next[0]!.quantity).toBe(5);
  });

  it("keeps separate lines for different sizes", () => {
    const items = [makeItem({ size: "L" })];
    const next = mergeCartItem(items, makeInput({ size: "XL" }));
    expect(next).toHaveLength(2);
  });

  it("keeps separate lines for different colors of the same size", () => {
    const items = [makeItem({ color: "كحلي" })];
    const next = mergeCartItem(
      items,
      makeInput({ color: "أخضر", quantity: 1 })
    );
    expect(next).toHaveLength(2);
    expect(next[0]!.color).toBe("كحلي");
    expect(next[1]!.color).toBe("أخضر");
  });

  it("treats missing color and null color as the same line", () => {
    const items = [makeItem({ color: null, quantity: 1 })];
    const next = mergeCartItem(items, makeInput({ color: undefined, quantity: 2 }));
    expect(next).toHaveLength(1);
    expect(next[0]!.quantity).toBe(3);
    expect(next[0]!.color).toBeNull();
  });

  it("caps quantity at the available stock", () => {
    const items = [makeItem({ quantity: 2, maxStock: 3 })];
    const next = mergeCartItem(items, makeInput({ quantity: 5, maxStock: 3 }));
    expect(next[0]!.quantity).toBe(3);
  });

  it("caps quantity at the per-line maximum of 10", () => {
    const items: CartItem[] = [];
    const next = mergeCartItem(items, makeInput({ quantity: 99, maxStock: 99 }));
    expect(next[0]!.quantity).toBe(10);
  });

  it("refreshes the authoritative price when re-adding", () => {
    const items = [makeItem({ price: 800 })];
    const next = mergeCartItem(items, makeInput({ price: 900 }));
    expect(next[0]!.price).toBe(900);
  });
});

describe("withQuantity", () => {
  it("updates the quantity of the matching line only", () => {
    const items = [
      makeItem({ size: "L", color: null, quantity: 1 }),
      makeItem({ size: "XL", color: null, quantity: 2 }),
    ];
    const next = withQuantity(items, "p1", "L", null, 4);
    expect(next[0]!.quantity).toBe(4);
    expect(next[1]!.quantity).toBe(2);
  });

  it("matches by color as well", () => {
    const items = [
      makeItem({ color: "كحلي", quantity: 1 }),
      makeItem({ color: "أخضر", quantity: 1 }),
    ];
    const next = withQuantity(items, "p1", "L", "أخضر", 3);
    expect(next[0]!.quantity).toBe(1);
    expect(next[1]!.quantity).toBe(3);
  });

  it("never allows zero or negative quantities", () => {
    const items = [makeItem({ quantity: 3 })];
    expect(withQuantity(items, "p1", "L", null, 0)[0]!.quantity).toBe(1);
  });

  it("never exceeds the stock cap", () => {
    const items = [makeItem({ quantity: 1, maxStock: 4 })];
    expect(withQuantity(items, "p1", "L", null, 99)[0]!.quantity).toBe(4);
  });
});

describe("maxAllowedFor", () => {
  it("returns the stock when below the per-line cap", () => {
    expect(maxAllowedFor({ maxStock: 4 })).toBe(4);
  });

  it("caps at 10 even with huge stock", () => {
    expect(maxAllowedFor({ maxStock: 500 })).toBe(10);
  });

  it("falls back to at least 1", () => {
    expect(maxAllowedFor({ maxStock: 0 })).toBe(1);
  });
});
