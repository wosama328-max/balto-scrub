import { describe, expect, it } from "vitest";
import {
  cartLineSchema,
  checkoutCustomerSchema,
  createOrderSchema,
  EGYPT_PHONE_REGEX,
  ORDER_ERROR_MESSAGES,
} from "@/lib/validation/checkout";
import { GOVERNORATES, MAX_CART_LINES, MAX_QTY_PER_LINE } from "@/lib/constants";
import { getGovernorateCities } from "@/lib/locations";

const UUID = "11111111-1111-1111-1111-111111111111";

const VALID_CUSTOMER = {
  fullName: "محمد أحمد",
  phone: "01012345678",
  governorate: "القاهرة",
  city: "مدينة نصر",
  address: "شارع عباس العقاد، عمارة 12، الدور الثالث",
};

describe("EGYPT_PHONE_REGEX", () => {
  it("accepts all four operator prefixes", () => {
    for (const phone of ["01012345678", "01123456789", "01234567890", "01534567890"]) {
      expect(EGYPT_PHONE_REGEX.test(phone)).toBe(true);
    }
  });

  it("rejects wrong prefixes, short numbers and non-digits", () => {
    for (const phone of ["01312345678", "0101234567", "010123456789", "0101234567a"]) {
      expect(EGYPT_PHONE_REGEX.test(phone)).toBe(false);
    }
  });
});

describe("checkoutCustomerSchema", () => {
  it("accepts a valid customer", () => {
    const result = checkoutCustomerSchema.safeParse(VALID_CUSTOMER);
    expect(result.success).toBe(true);
  });

  it("accepts an existing governorate and rejects a fake one", () => {
    expect(
      checkoutCustomerSchema.safeParse(VALID_CUSTOMER).success
    ).toBe(true);
    expect(
      checkoutCustomerSchema.safeParse({
        ...VALID_CUSTOMER,
        governorate: "محافظة وهمية",
      }).success
    ).toBe(false);
    // every constant governorate passes with one of its own cities
    for (const g of GOVERNORATES) {
      const city = getGovernorateCities(g)[0];
      expect(city, `missing cities for ${g}`).toBeTruthy();
      expect(
        checkoutCustomerSchema.safeParse({
          ...VALID_CUSTOMER,
          governorate: g,
          city,
        }).success
      ).toBe(true);
    }
  });

  it("rejects a city that does not belong to the selected governorate", () => {
    expect(
      checkoutCustomerSchema.safeParse({
        ...VALID_CUSTOMER,
        governorate: "القاهرة",
        city: "الإسكندرية",
      }).success
    ).toBe(false);
    expect(
      checkoutCustomerSchema.safeParse({
        ...VALID_CUSTOMER,
        governorate: "الإسكندرية",
        city: "سموحة",
      }).success
    ).toBe(true);
  });

  it("accepts an optional alternate phone and rejects an invalid one", () => {
    const omitted = checkoutCustomerSchema.safeParse(VALID_CUSTOMER);
    expect(omitted.success).toBe(true);

    const empty = checkoutCustomerSchema.safeParse({
      ...VALID_CUSTOMER,
      alternatePhone: "   ",
    });
    expect(empty.success).toBe(true);
    if (empty.success) expect(empty.data.alternatePhone).toBeNull();

    const valid = checkoutCustomerSchema.safeParse({
      ...VALID_CUSTOMER,
      alternatePhone: " 01123456789 ",
    });
    expect(valid.success).toBe(true);
    if (valid.success) expect(valid.data.alternatePhone).toBe("01123456789");

    expect(
      checkoutCustomerSchema.safeParse({
        ...VALID_CUSTOMER,
        alternatePhone: "0123456789",
      }).success
    ).toBe(false);
  });

  it("rejects short names, short addresses and bad phones", () => {
    expect(
      checkoutCustomerSchema.safeParse({ ...VALID_CUSTOMER, fullName: "م" }).success
    ).toBe(false);
    expect(
      checkoutCustomerSchema.safeParse({ ...VALID_CUSTOMER, address: "قصير" }).success
    ).toBe(false);
    expect(
      checkoutCustomerSchema.safeParse({ ...VALID_CUSTOMER, phone: "02012345678" })
        .success
    ).toBe(false);
  });

  it("trims values and rejects notes over 500 chars", () => {
    const result = checkoutCustomerSchema.safeParse({
      ...VALID_CUSTOMER,
      fullName: "  محمد أحمد  ",
      notes: "ملاحظة",
    });
    expect(result.success).toBe(true);

    expect(
      checkoutCustomerSchema.safeParse({ ...VALID_CUSTOMER, notes: "x".repeat(501) })
        .success
    ).toBe(false);
  });
});

describe("cartLineSchema", () => {
  const line = { productId: UUID, size: "M", quantity: 2 };

  it("accepts a valid line with an optional color", () => {
    expect(cartLineSchema.safeParse(line).success).toBe(true);
    expect(cartLineSchema.safeParse({ ...line, color: "أخضر" }).success).toBe(true);
    expect(cartLineSchema.safeParse({ ...line, color: null }).success).toBe(true);
  });

  it("rejects non-uuid product ids and out-of-range quantities", () => {
    expect(cartLineSchema.safeParse({ ...line, productId: "not-a-uuid" }).success).toBe(false);
    expect(cartLineSchema.safeParse({ ...line, quantity: 0 }).success).toBe(false);
    expect(
      cartLineSchema.safeParse({ ...line, quantity: MAX_QTY_PER_LINE }).success
    ).toBe(true);
    expect(
      cartLineSchema.safeParse({ ...line, quantity: MAX_QTY_PER_LINE + 1 }).success
    ).toBe(false);
  });

  it("rejects empty sizes", () => {
    expect(cartLineSchema.safeParse({ ...line, size: "  " }).success).toBe(false);
  });
});

describe("createOrderSchema", () => {
  const order = {
    ...VALID_CUSTOMER,
    items: [{ productId: UUID, size: "L", quantity: 1 }],
  };

  it("accepts a valid order", () => {
    expect(createOrderSchema.safeParse(order).success).toBe(true);
  });

  it("rejects an empty cart", () => {
    expect(createOrderSchema.safeParse({ ...order, items: [] }).success).toBe(false);
  });

  it(`rejects more than ${MAX_CART_LINES} items`, () => {
    const many = Array.from({ length: MAX_CART_LINES + 1 }, () => ({
      productId: UUID,
      size: "M",
      quantity: 1,
    }));
    expect(createOrderSchema.safeParse({ ...order, items: many }).success).toBe(false);
  });
});

describe("ORDER_ERROR_MESSAGES", () => {
  it("covers the error codes raised by the create_order RPC", () => {
    for (const code of [
      "INVALID_NAME",
      "INVALID_PHONE",
      "INVALID_ALTERNATE_PHONE",
      "INVALID_GOVERNORATE",
      "INVALID_CITY",
      "INVALID_ADDRESS",
      "INVALID_ITEMS",
      "INVALID_ITEM",
      "INVALID_QUANTITY",
      "INVALID_COLOR",
      "EMPTY_CART",
      "TOO_MANY_ITEMS",
      "PRODUCT_NOT_FOUND",
      "PRODUCT_NOT_AVAILABLE",
      "INVALID_SIZE",
      "OUT_OF_STOCK",
      "ORDER_FAILED",
    ]) {
      expect(ORDER_ERROR_MESSAGES[code], `missing message for ${code}`).toBeTruthy();
    }
  });
});
