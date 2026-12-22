import { describe, expect, it } from "vitest";
import {
  cartLineSchema,
  checkoutCustomerSchema,
  createOrderSchema,
  EGYPT_PHONE_REGEX,
} from "@/lib/validation/checkout";
import { productFormSchema } from "@/lib/validation/product";
import { ORDER_NUMBER_PATTERN } from "@/lib/constants";

describe("Egyptian phone validation", () => {
  it.each(["01012345678", "01112345678", "01212345678", "01512345678"])(
    "accepts valid mobile %s",
    (phone) => {
      expect(EGYPT_PHONE_REGEX.test(phone)).toBe(true);
    }
  );

  it.each([
    "01312345678", // invalid prefix
    "0101234567", // too short
    "010123456789", // too long
    "+201012345678", // with country code
    "0101234567a", // letters
    "", // empty
    "0101234567 ", // trailing space
  ])("rejects invalid phone %s", (phone) => {
    expect(EGYPT_PHONE_REGEX.test(phone)).toBe(false);
  });
});

describe("order number pattern", () => {
  it("accepts BT- (new) and BS- (legacy) order numbers", () => {
    expect(ORDER_NUMBER_PATTERN.test("BT-100001")).toBe(true);
    expect(ORDER_NUMBER_PATTERN.test("BT-999999")).toBe(true);
    expect(ORDER_NUMBER_PATTERN.test("BS-100001")).toBe(true);
    expect(ORDER_NUMBER_PATTERN.test("BS-999999")).toBe(true);
  });

  it("rejects other prefixes and malformed numbers", () => {
    expect(ORDER_NUMBER_PATTERN.test("BZ-100001")).toBe(false);
    expect(ORDER_NUMBER_PATTERN.test("BT-10001")).toBe(false);
    expect(ORDER_NUMBER_PATTERN.test("BT-ABCDEF")).toBe(false);
    expect(ORDER_NUMBER_PATTERN.test("BS-10001")).toBe(false);
    expect(ORDER_NUMBER_PATTERN.test("")).toBe(false);
  });
});

const VALID_CUSTOMER = {
  fullName: "أحمد محمد",
  phone: "01012345678",
  governorate: "القاهرة",
  city: "مدينة نصر",
  address: "شارع عباس العقاد، عمارة 12، الدور 3",
  notes: "",
};

describe("checkout customer schema", () => {
  it("accepts a valid customer", () => {
    const result = checkoutCustomerSchema.safeParse(VALID_CUSTOMER);
    expect(result.success).toBe(true);
  });

  it("rejects a missing name", () => {
    const result = checkoutCustomerSchema.safeParse({
      ...VALID_CUSTOMER,
      fullName: " ",
    });
    expect(result.success).toBe(false);
  });

  it("rejects an invalid phone", () => {
    const result = checkoutCustomerSchema.safeParse({
      ...VALID_CUSTOMER,
      phone: "12345",
    });
    expect(result.success).toBe(false);
  });

  it("accepts an optional alternate phone", () => {
    expect(
      checkoutCustomerSchema.safeParse({
        ...VALID_CUSTOMER,
        alternatePhone: "",
      }).success
    ).toBe(true);
    expect(
      checkoutCustomerSchema.safeParse({
        ...VALID_CUSTOMER,
        alternatePhone: "01123456789",
      }).success
    ).toBe(true);
    expect(
      checkoutCustomerSchema.safeParse({
        ...VALID_CUSTOMER,
        alternatePhone: "123",
      }).success
    ).toBe(false);
  });

  it("rejects a governorate outside the list", () => {
    const result = checkoutCustomerSchema.safeParse({
      ...VALID_CUSTOMER,
      governorate: "الرياض",
    });
    expect(result.success).toBe(false);
  });

  it("rejects a missing city", () => {
    const result = checkoutCustomerSchema.safeParse({
      ...VALID_CUSTOMER,
      city: "",
    });
    expect(result.success).toBe(false);
  });

  it("rejects a city outside the selected governorate", () => {
    const result = checkoutCustomerSchema.safeParse({
      ...VALID_CUSTOMER,
      city: "سموحة",
    });
    expect(result.success).toBe(false);
  });

  it("rejects a short address", () => {
    const result = checkoutCustomerSchema.safeParse({
      ...VALID_CUSTOMER,
      address: "ش",
    });
    expect(result.success).toBe(false);
  });

  it("allows optional notes to be omitted", () => {
    const { notes: _omit, ...withoutNotes } = VALID_CUSTOMER;
    void _omit;
    const result = checkoutCustomerSchema.safeParse(withoutNotes);
    expect(result.success).toBe(true);
  });
});

describe("cart line schema", () => {
  it("accepts a valid line without color", () => {
    const result = cartLineSchema.safeParse({
      productId: "6f0c1a2e-3d5b-4c6a-9e7f-1a2b3c4d5e6f",
      size: "L",
      quantity: 2,
    });
    expect(result.success).toBe(true);
  });

  it("accepts a valid line with a color", () => {
    const result = cartLineSchema.safeParse({
      productId: "6f0c1a2e-3d5b-4c6a-9e7f-1a2b3c4d5e6f",
      size: "L",
      color: "كحلي",
      quantity: 2,
    });
    expect(result.success).toBe(true);
  });

  it("accepts an explicit null color", () => {
    const result = cartLineSchema.safeParse({
      productId: "6f0c1a2e-3d5b-4c6a-9e7f-1a2b3c4d5e6f",
      size: "L",
      color: null,
      quantity: 2,
    });
    expect(result.success).toBe(true);
  });

  it("rejects a non-uuid product id", () => {
    const result = cartLineSchema.safeParse({
      productId: "not-a-uuid",
      size: "L",
      quantity: 2,
    });
    expect(result.success).toBe(false);
  });

  it("rejects quantity of zero", () => {
    const result = cartLineSchema.safeParse({
      productId: "6f0c1a2e-3d5b-4c6a-9e7f-1a2b3c4d5e6f",
      size: "L",
      quantity: 0,
    });
    expect(result.success).toBe(false);
  });

  it("rejects quantity above the per-line cap", () => {
    const result = cartLineSchema.safeParse({
      productId: "6f0c1a2e-3d5b-4c6a-9e7f-1a2b3c4d5e6f",
      size: "L",
      quantity: 11,
    });
    expect(result.success).toBe(false);
  });
});

describe("create order schema", () => {
  it("rejects an empty items array", () => {
    const result = createOrderSchema.safeParse({
      ...VALID_CUSTOMER,
      items: [],
    });
    expect(result.success).toBe(false);
  });

  it("accepts a full valid order payload with colors", () => {
    const result = createOrderSchema.safeParse({
      ...VALID_CUSTOMER,
      items: [
        {
          productId: "6f0c1a2e-3d5b-4c6a-9e7f-1a2b3c4d5e6f",
          size: "L",
          color: "كحلي",
          quantity: 2,
        },
        {
          productId: "6f0c1a2e-3d5b-4c6a-9e7f-1a2b3c4d5e6f",
          size: "M",
          quantity: 1,
        },
      ],
    });
    expect(result.success).toBe(true);
  });
});

describe("product form schema", () => {
  const CATEGORY_ID = "a1b2c3d4-e5f6-4a5b-8c9d-0e1f2a3b4c5d";
  const VALID_PRODUCT = {
    name: "سماعة بلوتوث لاسلكية",
    slug: "wireless-bluetooth-headphones",
    description: "وصف تجريبي",
    categoryId: CATEGORY_ID,
    material: "بلاستيك",
    gender: "للجميع",
    fit: "عصري",
    usageNote: "الاستخدام اليومي",
    price: 850,
    platform: "tajer",
    costPrice: 450,
    supplierUrl: "https://example.com/product/123",
    supplierNote: "شحن خلال 48 ساعة",
    oldPrice: null as number | null,
    isActive: true,
    featured: false,
    sizes: [
      { size: "M", stock: 5 },
      { size: "L", stock: 3 },
      { size: "XL", stock: 2 },
    ],
    colors: [
      { name: "أبيض", hex: "#FFFFFF" },
      { name: "كحلي", hex: "#1F3A5F" },
    ],
  };

  it("accepts a valid product", () => {
    const result = productFormSchema.safeParse(VALID_PRODUCT);
    expect(result.success).toBe(true);
  });

  it("rejects a missing category", () => {
    const result = productFormSchema.safeParse({
      ...VALID_PRODUCT,
      categoryId: null,
    });
    expect(result.success).toBe(false);
  });

  it("rejects an empty sizes array", () => {
    const result = productFormSchema.safeParse({
      ...VALID_PRODUCT,
      sizes: [],
    });
    expect(result.success).toBe(false);
  });

  it("rejects a negative stock", () => {
    const result = productFormSchema.safeParse({
      ...VALID_PRODUCT,
      sizes: [{ size: "M", stock: -1 }],
    });
    expect(result.success).toBe(false);
  });

  it("rejects an invalid color hex", () => {
    const result = productFormSchema.safeParse({
      ...VALID_PRODUCT,
      colors: [{ name: "أبيض", hex: "white" }],
    });
    expect(result.success).toBe(false);
  });

  it("rejects old price lower than price", () => {
    const result = productFormSchema.safeParse({
      ...VALID_PRODUCT,
      oldPrice: 500,
    });
    expect(result.success).toBe(false);
  });

  it("rejects a zero price", () => {
    const result = productFormSchema.safeParse({
      ...VALID_PRODUCT,
      price: 0,
    });
    expect(result.success).toBe(false);
  });

  it("rejects an invalid slug", () => {
    const result = productFormSchema.safeParse({
      ...VALID_PRODUCT,
      slug: "Invalid Slug!!",
    });
    expect(result.success).toBe(false);
  });

  it("rejects a missing or malformed sourcing platform", () => {
    expect(
      productFormSchema.safeParse({ ...VALID_PRODUCT, platform: "" }).success
    ).toBe(false);
    expect(
      productFormSchema.safeParse({ ...VALID_PRODUCT, platform: "bad platform!" })
        .success
    ).toBe(false);
    expect(
      productFormSchema.safeParse({
        ...VALID_PRODUCT,
        platform: "a".repeat(41),
      }).success
    ).toBe(false);
  });

  it("accepts built-in and custom admin-defined platforms", () => {
    for (const platform of ["tajer", "safqa", "noon", "نون", "my_store-2"]) {
      const result = productFormSchema.safeParse({
        ...VALID_PRODUCT,
        platform,
      });
      expect(result.success, platform).toBe(true);
    }
  });

  it("rejects a negative or missing cost price", () => {
    expect(
      productFormSchema.safeParse({ ...VALID_PRODUCT, costPrice: -1 }).success
    ).toBe(false);
    expect(
      productFormSchema.safeParse({ ...VALID_PRODUCT, costPrice: "" }).success
    ).toBe(false);
  });

  it("accepts a zero cost price (free sample/gift)", () => {
    expect(
      productFormSchema.safeParse({ ...VALID_PRODUCT, costPrice: 0 }).success
    ).toBe(true);
  });

  it("rejects a supplier URL without http/https", () => {
    expect(
      productFormSchema.safeParse({
        ...VALID_PRODUCT,
        supplierUrl: "javascript:alert(1)",
      }).success
    ).toBe(false);
    expect(
      productFormSchema.safeParse({ ...VALID_PRODUCT, supplierUrl: "" }).success
    ).toBe(true);
  });

  it("accepts explicit sourcing data from FormData strings", () => {
    const result = productFormSchema.safeParse({
      ...VALID_PRODUCT,
      platform: "safqa",
      costPrice: "320.5",
      supplierUrl: "",
      supplierNote: "",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.platform).toBe("safqa");
      expect(result.data.costPrice).toBe(320.5);
    }
  });

  it("defaults colors to an empty array when omitted", () => {
    const { colors: _omit, ...withoutColors } = VALID_PRODUCT;
    void _omit;
    const result = productFormSchema.safeParse(withoutColors);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.colors).toEqual([]);
    }
  });

  it("coerces numeric strings from FormData", () => {
    const result = productFormSchema.safeParse({
      ...VALID_PRODUCT,
      price: "850",
      oldPrice: "950",
      sizes: [{ size: "M", stock: "5" }],
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.price).toBe(850);
      expect(result.data.oldPrice).toBe(950);
      expect(result.data.sizes[0]?.stock).toBe(5);
    }
  });

  it("accepts quantity tiers and a complementary bundle", () => {
    const result = productFormSchema.safeParse({
      ...VALID_PRODUCT,
      price: 250,
      oldPrice: null,
      quantityTiers: [{ quantity: 2, totalPrice: "400" }],
      bundleProductId: "33333333-3333-3333-3333-333333333333",
      bundlePrice: "450",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.quantityTiers).toEqual([
        { quantity: 2, totalPrice: 400 },
      ]);
      expect(result.data.bundleProductId).toBe(
        "33333333-3333-3333-3333-333333333333"
      );
      expect(result.data.bundlePrice).toBe(450);
    }
  });

  it("rejects duplicate or non-discounted quantity tiers", () => {
    expect(
      productFormSchema.safeParse({
        ...VALID_PRODUCT,
        quantityTiers: [
          { quantity: 2, totalPrice: 300 },
          { quantity: 2, totalPrice: 320 },
        ],
      }).success
    ).toBe(false);
    expect(
      productFormSchema.safeParse({
        ...VALID_PRODUCT,
        quantityTiers: [{ quantity: 2, totalPrice: 1700 }],
      }).success
    ).toBe(false);
  });

  it("requires bundle partner and bundle price together", () => {
    expect(
      productFormSchema.safeParse({
        ...VALID_PRODUCT,
        bundleProductId: "33333333-3333-3333-3333-333333333333",
        bundlePrice: null,
      }).success
    ).toBe(false);
    expect(
      productFormSchema.safeParse({
        ...VALID_PRODUCT,
        bundleProductId: null,
        bundlePrice: 500,
      }).success
    ).toBe(false);
  });
});
