import { describe, expect, it } from "vitest";
import {
  normalizeQuantityTiers,
  priceCartItems,
  productOfferPrice,
  quantityOfferSavings,
} from "@/lib/offers";

describe("normalizeQuantityTiers", () => {
  it("sorts, dedupes, accepts snake_case, and drops invalid rows", () => {
    expect(
      normalizeQuantityTiers([
        { quantity: 3, totalPrice: 500 },
        { quantity: 2, total_price: "300" },
        { quantity: 2, totalPrice: 280 },
        { quantity: 1, totalPrice: 100 },
        { quantity: 11, totalPrice: 500 },
        { quantity: 2.5, totalPrice: 300 },
        { quantity: 4, totalPrice: 0 },
        { quantity: 5, totalPrice: -10 },
        "bad",
        null,
      ])
    ).toEqual([
      { quantity: 2, totalPrice: 280 },
      { quantity: 3, totalPrice: 500 },
    ]);
  });

  it("returns an empty array for non-array input", () => {
    expect(normalizeQuantityTiers(null)).toEqual([]);
    expect(normalizeQuantityTiers({ quantity: 2, totalPrice: 300 })).toEqual([]);
  });
});

describe("productOfferPrice", () => {
  const tiers = [{ quantity: 2, totalPrice: 300 }];

  it("falls back to the regular unit price without tiers", () => {
    expect(productOfferPrice(200, 3)).toBe(600);
  });

  it("applies the best combination of bundles and single units", () => {
    expect(productOfferPrice(200, 1, tiers)).toBe(200);
    expect(productOfferPrice(200, 2, tiers)).toBe(300);
    expect(productOfferPrice(200, 3, tiers)).toBe(500);
    expect(productOfferPrice(200, 4, tiers)).toBe(600);
    expect(productOfferPrice(200, 5, tiers)).toBe(800);
  });

  it("picks the cheapest combination across multiple tiers", () => {
    const stacked = [
      { quantity: 2, totalPrice: 290 },
      { quantity: 3, totalPrice: 400 },
    ];
    // 6 units: 2+2+2 = 870, 3+3 = 800 → 800.
    expect(productOfferPrice(200, 6, stacked)).toBe(800);
    // 4 units: 2+2 = 580 vs 3+1 = 600 → 580.
    expect(productOfferPrice(200, 4, stacked)).toBe(580);
  });

  it("handles zero quantity and zero price", () => {
    expect(productOfferPrice(200, 0, tiers)).toBe(0);
    expect(productOfferPrice(0, 4, tiers)).toBe(0);
  });

  it("computes savings against the regular total", () => {
    expect(quantityOfferSavings(200, 4, tiers)).toBe(200);
    expect(quantityOfferSavings(200, 1, tiers)).toBe(0);
  });
});

describe("priceCartItems", () => {
  it("applies quantity tiers to a single line", () => {
    const pricing = priceCartItems([
      {
        productId: "p1",
        quantity: 3,
        unitPrice: 200,
        quantityTiers: [{ quantity: 2, totalPrice: 300 }],
      },
    ]);
    expect(pricing.subtotal).toBe(500);
    expect(pricing.regularSubtotal).toBe(600);
    expect(pricing.discount).toBe(100);
    expect(pricing.lines).toEqual([
      { lineSubtotal: 500, regularSubtotal: 600, discount: 100 },
    ]);
  });

  it("aggregates the same product across multiple lines", () => {
    const pricing = priceCartItems([
      {
        productId: "p1",
        quantity: 1,
        unitPrice: 200,
        quantityTiers: [{ quantity: 2, totalPrice: 300 }],
      },
      {
        productId: "p1",
        quantity: 1,
        unitPrice: 200,
        quantityTiers: [{ quantity: 2, totalPrice: 300 }],
      },
    ]);
    expect(pricing.subtotal).toBe(300);
    expect(pricing.lines.map((l) => l.lineSubtotal)).toEqual([150, 150]);
    expect(pricing.discount).toBe(100);
  });

  it("allocates proportionally and gives rounding cents to the last line", () => {
    const pricing = priceCartItems([
      {
        productId: "p1",
        quantity: 1,
        unitPrice: 100,
        quantityTiers: [{ quantity: 3, totalPrice: 298 }],
      },
      {
        productId: "p1",
        quantity: 2,
        unitPrice: 100,
        quantityTiers: [{ quantity: 3, totalPrice: 298 }],
      },
    ]);
    // 298 split 1:2 → 99.33 and remainder 198.67.
    expect(pricing.lines[0]?.lineSubtotal).toBe(99.33);
    expect(pricing.lines[1]?.lineSubtotal).toBe(198.67);
    expect(pricing.subtotal).toBe(298);
  });

  it("keeps regular pricing when no partner product is in the cart", () => {
    const pricing = priceCartItems([
      {
        productId: "p1",
        quantity: 1,
        unitPrice: 200,
        bundleProductId: "p2",
        bundlePrice: 250,
      },
    ]);
    expect(pricing.subtotal).toBe(200);
    expect(pricing.discount).toBe(0);
  });

  it("pairs complementary products at the bundle price when cheaper", () => {
    const pricing = priceCartItems([
      {
        productId: "p1",
        quantity: 1,
        unitPrice: 250,
        bundleProductId: "p2",
        bundlePrice: 500,
      },
      {
        productId: "p2",
        quantity: 1,
        unitPrice: 300,
      },
    ]);
    expect(pricing.subtotal).toBe(500);
    expect(pricing.regularSubtotal).toBe(550);
    expect(pricing.discount).toBe(50);
    // 500 split by unit price 250:300 → 227.27 / 272.73.
    expect(pricing.lines.map((l) => l.lineSubtotal)).toEqual([227.27, 272.73]);
  });

  it("picks the number of pairs that minimises the combined total", () => {
    const pricing = priceCartItems([
      {
        productId: "a",
        quantity: 3,
        unitPrice: 200,
        quantityTiers: [{ quantity: 3, totalPrice: 500 }],
        bundleProductId: "b",
        bundlePrice: 220,
      },
      {
        productId: "b",
        quantity: 2,
        unitPrice: 100,
      },
    ]);
    // Without pairs: 500 + 200 = 700.
    // 1 pair: 2×200 + 1×100 + 220 = 720.
    // 2 pairs: 1×200 + 0 + 440 = 640 → best.
    expect(pricing.subtotal).toBe(640);
    expect(pricing.regularSubtotal).toBe(800);
    expect(pricing.discount).toBe(160);
    const sum = pricing.lines.reduce((s, l) => s + l.lineSubtotal, 0);
    expect(Math.round(sum * 100) / 100).toBe(640);
  });

  it("keeps regular tiers on ties (bundles are only applied when cheaper)", () => {
    const pricing = priceCartItems([
      {
        productId: "a",
        quantity: 2,
        unitPrice: 200,
        quantityTiers: [{ quantity: 2, totalPrice: 350 }],
        bundleProductId: "b",
        bundlePrice: 250,
      },
      {
        productId: "b",
        quantity: 1,
        unitPrice: 100,
      },
    ]);
    // Without pair: 350 + 100 = 450.
    // 1 pair: 200 + 0 + 250 = 450 → tie, keep tiers.
    expect(pricing.subtotal).toBe(450);
    expect(pricing.lines[0]?.lineSubtotal).toBe(350);
    expect(pricing.lines[1]?.lineSubtotal).toBe(100);
  });

  it("handles mutually linked products without double-charging pairs", () => {
    const pricing = priceCartItems([
      {
        productId: "a",
        quantity: 1,
        unitPrice: 100,
        bundleProductId: "b",
        bundlePrice: 120,
      },
      {
        productId: "b",
        quantity: 1,
        unitPrice: 50,
        bundleProductId: "a",
        bundlePrice: 120,
      },
    ]);
    expect(pricing.subtotal).toBe(120);
    expect(pricing.regularSubtotal).toBe(150);
    const sum = pricing.lines.reduce((s, l) => s + l.lineSubtotal, 0);
    expect(Math.round(sum * 100) / 100).toBe(120);
  });

  it("ignores a self-referencing bundle", () => {
    const pricing = priceCartItems([
      {
        productId: "p1",
        quantity: 2,
        unitPrice: 100,
        bundleProductId: "p1",
        bundlePrice: 50,
      },
    ]);
    expect(pricing.subtotal).toBe(200);
    expect(pricing.discount).toBe(0);
  });
});
