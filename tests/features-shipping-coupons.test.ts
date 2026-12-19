import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase, mockNextServerModules } from "./helpers/fake-supabase";
import { clearRateLimits } from "@/lib/rate-limit";

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fake.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "fake-anon-key";

const state = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => state.fake,
}));
mockNextServerModules();

const sendEmail = vi.hoisted(() =>
  vi.fn(async (): Promise<import("@/lib/email/send").SendResult> => ({ ok: true }))
);
vi.mock("@/lib/email/send", () => ({
  sendOrderNotificationEmail: sendEmail,
}));

import {
  createOrderAction,
  getCartQuoteAction,
  validateCouponAction,
} from "@/actions/checkout";
import { FREE_SHIPPING_THRESHOLD, SHIPPING_FEE } from "@/lib/constants";

const UUID = "11111111-1111-1111-1111-111111111111";
const UUID2 = "22222222-2222-2222-2222-222222222222";

const PRODUCT = {
  id: UUID,
  name: "اسكراب أخضر",
  slug: "scrub-green",
  price: 600,
  old_price: null,
  is_active: true,
  product_images: [],
  product_sizes: [{ size: "M", stock: 10 }],
  product_colors: [],
};

const CUSTOMER = {
  fullName: "محمد أحمد",
  phone: "01012345678",
  governorate: "القاهرة",
  city: "مدينة نصر",
  address: "شارع عباس العقاد، عمارة 12، الدور الثالث",
};

beforeEach(() => {
  clearRateLimits();
  sendEmail.mockClear();
});

describe("cart quote — shipping fee", () => {
  it("adds the flat fee below the free-shipping threshold", async () => {
    state.fake = createFakeSupabase({
      tables: { products: { data: [PRODUCT], error: null } },
    });
    const quote = await getCartQuoteAction([
      { productId: UUID, size: "M", quantity: 1 },
    ]);
    expect(quote.subtotal).toBe(600);
    expect(quote.shippingFee).toBe(SHIPPING_FEE);
    expect(quote.total).toBe(600 + SHIPPING_FEE);
  });

  it("waives the fee at/above the threshold", async () => {
    state.fake = createFakeSupabase({
      tables: {
        products: {
          data: [{ ...PRODUCT, price: FREE_SHIPPING_THRESHOLD }],
          error: null,
        },
      },
    });
    const quote = await getCartQuoteAction([
      { productId: UUID, size: "M", quantity: 1 },
    ]);
    expect(quote.subtotal).toBe(FREE_SHIPPING_THRESHOLD);
    expect(quote.shippingFee).toBe(0);
    expect(quote.total).toBe(quote.subtotal);
  });

  it("returns zeroed totals for an invalid cart", async () => {
    state.fake = createFakeSupabase();
    const quote = await getCartQuoteAction([
      { productId: "bad", size: "M", quantity: 1 },
    ]);
    expect(quote.shippingFee).toBe(0);
    expect(quote.total).toBe(0);
  });

  it("sums shipping across multiple lines correctly", async () => {
    state.fake = createFakeSupabase({
      tables: {
        products: {
          data: [PRODUCT, { ...PRODUCT, id: UUID2, name: "بالطو", price: 300 }],
          error: null,
        },
      },
    });
    const quote = await getCartQuoteAction([
      { productId: UUID, size: "M", quantity: 1 },
      { productId: UUID2, size: "M", quantity: 1 },
    ]);
    expect(quote.subtotal).toBe(900);
    expect(quote.shippingFee).toBe(SHIPPING_FEE);
    expect(quote.total).toBe(950);
  });

  it("waives shipping when every line is a free-shipping product", async () => {
    state.fake = createFakeSupabase({
      tables: {
        products: {
          data: [
            { ...PRODUCT, free_shipping: true },
            {
              ...PRODUCT,
              id: UUID2,
              name: "بالطو",
              price: 300,
              free_shipping: true,
            },
          ],
          error: null,
        },
      },
    });
    const quote = await getCartQuoteAction([
      { productId: UUID, size: "M", quantity: 1 },
      { productId: UUID2, size: "M", quantity: 1 },
    ]);
    expect(quote.lines.every((line) => line.freeShipping)).toBe(true);
    expect(quote.shippingFee).toBe(0);
    expect(quote.total).toBe(900);
  });

  it("charges shipping when a free-shipping product is mixed with a normal one", async () => {
    state.fake = createFakeSupabase({
      tables: {
        products: {
          data: [
            { ...PRODUCT, free_shipping: true },
            { ...PRODUCT, id: UUID2, name: "بالطو", price: 300 },
          ],
          error: null,
        },
      },
    });
    const quote = await getCartQuoteAction([
      { productId: UUID, size: "M", quantity: 1 },
      { productId: UUID2, size: "M", quantity: 1 },
    ]);
    expect(quote.lines[0]?.freeShipping).toBe(true);
    expect(quote.lines[1]?.freeShipping).toBe(false);
    expect(quote.shippingFee).toBe(SHIPPING_FEE);
    expect(quote.total).toBe(950);
  });

  it("does not mark shipping pending in governorate mode for free-shipping-only carts", async () => {
    state.fake = createFakeSupabase({
      tables: {
        products: {
          data: [{ ...PRODUCT, free_shipping: true }],
          error: null,
        },
        settings: {
          data: [
            { key: "shipping_mode", value: "governorates" },
            { key: "shipping_fee", value: 50 },
            { key: "free_shipping_threshold", value: 1000 },
            { key: "governorate_fees", value: { القاهرة: 30 } },
          ],
          error: null,
        },
      },
    });
    const quote = await getCartQuoteAction([
      { productId: UUID, size: "M", quantity: 1 },
    ]);
    expect(quote.shippingFee).toBe(0);
    expect(quote.shippingPending).toBe(false);
  });

  it("quotes per-governorate fees and marks the missing governorate as pending", async () => {
    const shippingRows = [
      { key: "shipping_mode", value: "governorates" },
      { key: "shipping_fee", value: 50 },
      { key: "free_shipping_threshold", value: 1000 },
      { key: "governorate_fees", value: { القاهرة: 30, أسوان: 120 } },
    ];
    state.fake = createFakeSupabase({
      tables: {
        products: { data: [PRODUCT], error: null },
        settings: { data: shippingRows, error: null },
      },
    });

    const cairo = await getCartQuoteAction(
      [{ productId: UUID, size: "M", quantity: 1 }],
      "القاهرة"
    );
    expect(cairo.shippingMode).toBe("governorates");
    expect(cairo.governorate).toBe("القاهرة");
    expect(cairo.shippingFee).toBe(30);
    expect(cairo.total).toBe(630);
    expect(cairo.shippingPending).toBe(false);

    // No configured fee for Giza -> falls back to the flat fee.
    const giza = await getCartQuoteAction(
      [{ productId: UUID, size: "M", quantity: 1 }],
      "الجيزة"
    );
    expect(giza.shippingFee).toBe(50);
    expect(giza.total).toBe(650);

    // No governorate chosen yet -> pending, UI hides the fee.
    const pending = await getCartQuoteAction([
      { productId: UUID, size: "M", quantity: 1 },
    ]);
    expect(pending.shippingPending).toBe(true);
    expect(pending.governorate).toBeNull();

    // Unknown governorate names are ignored (treated as not selected).
    const bogus = await getCartQuoteAction(
      [{ productId: UUID, size: "M", quantity: 1 }],
      "أتلانتس"
    );
    expect(bogus.governorate).toBeNull();
    expect(bogus.shippingPending).toBe(true);
  });

  it("does not mark shipping pending once the free-shipping threshold is reached", async () => {
    state.fake = createFakeSupabase({
      tables: {
        products: {
          data: [{ ...PRODUCT, price: 1000 }],
          error: null,
        },
        settings: {
          data: [
            { key: "shipping_mode", value: "governorates" },
            { key: "shipping_fee", value: 50 },
            { key: "free_shipping_threshold", value: 1000 },
            { key: "governorate_fees", value: { القاهرة: 30 } },
          ],
          error: null,
        },
      },
    });
    const quote = await getCartQuoteAction([
      { productId: UUID, size: "M", quantity: 1 },
    ]);
    expect(quote.shippingFee).toBe(0);
    expect(quote.total).toBe(1000);
    expect(quote.shippingPending).toBe(false);
  });

  it("quotes free shipping for everyone in free mode", async () => {
    state.fake = createFakeSupabase({
      tables: {
        products: { data: [PRODUCT], error: null },
        settings: {
          data: [
            { key: "shipping_mode", value: "free" },
            { key: "shipping_fee", value: 50 },
            { key: "free_shipping_threshold", value: 0 },
          ],
          error: null,
        },
      },
    });
    const quote = await getCartQuoteAction(
      [{ productId: UUID, size: "M", quantity: 1 }],
      "القاهرة"
    );
    expect(quote.shippingMode).toBe("free");
    expect(quote.shippingFee).toBe(0);
    expect(quote.total).toBe(600);
    expect(quote.shippingPending).toBe(false);
  });
});

describe("validateCouponAction", () => {
  it("rejects obviously bad input without calling the rpc", async () => {
    const fake = createFakeSupabase();
    state.fake = fake;

    const tooShort = await validateCouponAction("AB", 500);
    expect(tooShort.ok).toBe(false);
    expect(fake.__rpcCalls).toHaveLength(0);
  });

  it("maps rpc error codes to Arabic messages", async () => {
    state.fake = createFakeSupabase({
      rpc: {
        apply_coupon: () => ({ data: null, error: { message: "COUPON_EXPIRED" } }),
      },
    });
    const result = await validateCouponAction("OLD15", 500);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("انتهت صلاحية");
  });

  it("explains the minimum subtotal requirement", async () => {
    state.fake = createFakeSupabase({
      rpc: {
        apply_coupon: () => ({
          data: null,
          error: { message: "COUPON_MIN_SUBTOTAL:1000.00" },
        }),
      },
    });
    const result = await validateCouponAction("BIG100", 500);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("1,000");
  });

  it("returns the discount with a label (fixed)", async () => {
    state.fake = createFakeSupabase({
      rpc: {
        apply_coupon: () => ({
          data: { code: "SAVE50", type: "fixed", value: 50, discount: 50 },
          error: null,
        }),
      },
    });
    const result = await validateCouponAction("save50", 600);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.coupon.code).toBe("SAVE50");
      expect(result.coupon.discount).toBe(50);
      expect(result.coupon.label).toContain("50");
    }
  });

  it("returns a percentage label", async () => {
    state.fake = createFakeSupabase({
      rpc: {
        apply_coupon: () => ({
          data: { code: "P10", type: "percent", value: 10, discount: 60 },
          error: null,
        }),
      },
    });
    const result = await validateCouponAction("P10", 600);
    if (result.ok) expect(result.coupon.label).toContain("10%");
  });

  it("normalizes the code to uppercase before the rpc", async () => {
    state.fake = createFakeSupabase({
      rpc: {
        apply_coupon: (args) => {
          expect(args.p_code).toBe("SAVE50");
          return { data: null, error: { message: "COUPON_INVALID" } };
        },
      },
    });
    await validateCouponAction("  save50  ", 600);
  });
});

describe("createOrderAction — coupons", () => {
  const orderInput = {
    ...CUSTOMER,
    items: [{ productId: UUID, size: "M", quantity: 1 }],
  };

  it("passes the coupon code to the rpc (normalized)", async () => {
    const fake = createFakeSupabase({
      tables: { settings: { data: [], error: null } },
      rpc: {
        create_order: (args) => {
          expect(args.p_coupon_code).toBe("SAVE50");
          return {
            data: {
              order_id: "o1",
              order_number: "BS-100050",
              subtotal: 600,
              shipping_fee: 50,
              discount: 50,
              total: 600,
              items: [],
            },
            error: null,
          };
        },
      },
    });
    state.fake = fake;

    const result = await createOrderAction({ ...orderInput, couponCode: " save50 " });
    expect(result.ok).toBe(true);
  });

  it("sends null when no coupon is provided", async () => {
    const fake = createFakeSupabase({
      tables: { settings: { data: [], error: null } },
      rpc: {
        create_order: (args) => {
          expect(args.p_coupon_code).toBeNull();
          return {
            data: { order_id: "o1", order_number: "BS-1", subtotal: 600, shipping_fee: 50, discount: 0, total: 650, items: [] },
            error: null,
          };
        },
      },
    });
    state.fake = fake;
    await createOrderAction(orderInput);
  });

  it("translates a rejected coupon into a friendly error", async () => {
    state.fake = createFakeSupabase({
      tables: { settings: { data: [], error: null } },
      rpc: {
        create_order: () => ({ data: null, error: { message: "COUPON_EXHAUSTED" } }),
      },
    });
    const result = await createOrderAction({ ...orderInput, couponCode: "DONE1" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("استُخدم بالكامل");
  });

  it("explains the min-subtotal coupon failure at order time", async () => {
    state.fake = createFakeSupabase({
      tables: { settings: { data: [], error: null } },
      rpc: {
        create_order: () => ({
          data: null,
          error: { message: "COUPON_MIN_SUBTOTAL:1000" },
        }),
      },
    });
    const result = await createOrderAction({ ...orderInput, couponCode: "BIG1" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("الكوبون");
  });
});
