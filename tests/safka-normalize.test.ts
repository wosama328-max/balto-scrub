import { describe, expect, it } from "vitest";
import {
  normalizeSafkaProduct,
  parseMoney,
  parseSafkaNote,
} from "@/lib/safka/normalize";
import type { SafkaProduct } from "@/lib/safka/client";

const BASE_PRODUCT: SafkaProduct = {
  _id: "65f1a2b3c4d5e6f7a8b9c0d1",
  name: "سيروم فيتامين سي الأصلي",
  barcode: "1234567890",
  sale_price: 160,
  images: [
    "https://cdn.safka-eg.com/p1.jpg",
    "https://cdn.safka-eg.com/p1.jpg",
    "https://cdn.safka-eg.com/p2.jpg",
    "javascript:alert(1)",
  ],
  image: "https://cdn.safka-eg.com/cover.jpg",
  description: "وصف المنتج",
  note: "سعر البيع المقترح 280 عمولتك 100",
  properties: [
    {
      _id: "prop-1",
      key: "قطعة واحدة",
      value: 160,
      sale_price: 250,
      is_available: true,
    },
    {
      _id: "prop-2",
      key: "عبوة توفير كبيرة جدا",
      value: 300,
      sale_price: 400,
      is_available: false,
    },
  ],
  is_active: true,
  commission: 100,
};

describe("Safka normalize helpers", () => {
  it("parses Arabic digits and separators", () => {
    expect(parseMoney("٢٨٠٫٥")).toBe(280.5);
    expect(parseMoney("1,250.75")).toBe(1250.75);
    expect(parseMoney("غير متاح")).toBeNull();
    expect(parseMoney(42)).toBe(42);
  });

  it("extracts suggested price and commission from Safka notes", () => {
    expect(parseSafkaNote("سعر البيع المقترح 280 عمولتك 100")).toEqual({
      suggestedPrice: 280,
      commission: 100,
    });
    expect(parseSafkaNote("عمولتك: ٥٠")).toEqual({
      suggestedPrice: null,
      commission: 50,
    });
    expect(parseSafkaNote("")).toEqual({
      suggestedPrice: null,
      commission: null,
    });
  });

  it("normalizes a product using the suggested price from the note", () => {
    const result = normalizeSafkaProduct(BASE_PRODUCT);
    expect(result.safka_product_id).toBe(BASE_PRODUCT._id);
    expect(result.name).toBe("سيروم فيتامين سي الأصلي");
    expect(result.price).toBe(280);
    expect(result.cost_price).toBe(160);
    expect(result.supplier_note).toBe("سعر البيع المقترح 280 عمولتك 100");
    expect(result.images).toEqual([
      "https://cdn.safka-eg.com/p1.jpg",
      "https://cdn.safka-eg.com/p2.jpg",
      "https://cdn.safka-eg.com/cover.jpg",
    ]);
    // Long variant names are trimmed to the store's 10-character limit and
    // kept unique.
    expect(result.sizes).toEqual([
      { size: "قطعة واحدة", stock: 100 },
      { size: "عبوة توفير", stock: 0 },
    ]);
    expect(result.properties[0]).toMatchObject({
      propertyId: "prop-1",
      key: "قطعة واحدة",
      size: "قطعة واحدة",
      cost: 160,
      salePrice: 250,
      isAvailable: true,
    });
    expect(result.properties[1]?.isAvailable).toBe(false);
    expect(result.properties[1]?.size.length).toBeLessThanOrEqual(10);
    expect(result.slug).toMatch(/^[a-z0-9\u0600-\u06FF-]+$/);
  });

  it("uses a variant sale price when no suggested price exists", () => {
    const result = normalizeSafkaProduct({
      ...BASE_PRODUCT,
      note: "",
      commission: undefined,
    });
    expect(result.price).toBe(250);
  });

  it("falls back to cost + commission when there is no suggested/variant price", () => {
    const result = normalizeSafkaProduct({
      ...BASE_PRODUCT,
      note: "",
      properties: [],
      commission: 100,
    });
    expect(result.price).toBe(260);
    expect(result.sizes).toEqual([{ size: "قياسي", stock: 100 }]);
  });

  it("supports margin pricing and inactive products", () => {
    const result = normalizeSafkaProduct(
      { ...BASE_PRODUCT, is_active: false },
      { pricingMode: "margin", marginPercent: 50, categoryId: "11111111-1111-1111-1111-111111111111" }
    );
    expect(result.price).toBe(240);
    expect(result.is_active).toBe(false);
    expect(result.category_id).toBe("11111111-1111-1111-1111-111111111111");
  });

  it("ignores invalid category ids and clamps long names", () => {
    const result = normalizeSafkaProduct(
      { ...BASE_PRODUCT, name: "ا".repeat(300) },
      { categoryId: "not-a-uuid" }
    );
    expect(result.name.length).toBe(120);
    expect(result.category_id).toBeNull();
  });

  it("deduplicates generated size labels when variants collide", () => {
    const result = normalizeSafkaProduct({
      ...BASE_PRODUCT,
      properties: [
        { _id: "a", key: "نفس الاسم الطويل", value: 100, is_available: true },
        { _id: "b", key: "نفس الاسم الطويل", value: 120, is_available: true },
      ],
    });
    const sizes = result.sizes.map((s) => s.size);
    expect(new Set(sizes).size).toBe(2);
    expect(sizes.every((s) => s.length <= 10)).toBe(true);
  });
});
