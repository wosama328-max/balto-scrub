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
  vi.fn(async (): Promise<SendResult> => ({ ok: true }))
);
vi.mock("@/lib/email/send", () => ({
  sendOrderNotificationEmail: sendEmail,
}));

const sendTelegram = vi.hoisted(() =>
  vi.fn(async (): Promise<SendResult> => ({ ok: true }))
);
vi.mock("@/lib/telegram/send", () => ({
  sendOrderTelegramNotification: sendTelegram,
}));

import {
  createOrderAction,
  getCartQuoteAction,
} from "@/actions/checkout";
import type { SendResult } from "@/lib/email/send";

const UUID = "11111111-1111-1111-1111-111111111111";
const UUID2 = "22222222-2222-2222-2222-222222222222";

const VALID_CUSTOMER = {
  fullName: "محمد أحمد",
  phone: "01012345678",
  governorate: "القاهرة",
  city: "مدينة نصر",
  address: "شارع عباس العقاد، عمارة 12، الدور الثالث",
};

const PRODUCT_ROW = {
  id: UUID,
  name: "اسكراب أخضر",
  slug: "green-scrub",
  price: 250,
  old_price: 300,
  is_active: true,
  product_images: [
    { storage_path: "products/p1/second.jpg", sort_order: 1, created_at: "2026-01-01" },
    { storage_path: "products/p1/first.jpg", sort_order: 0, created_at: "2026-01-01" },
  ],
  product_sizes: [{ size: "M", stock: 5 }],
  product_colors: [{ name: "أخضر", hex: "#2F9E77" }],
};

beforeEach(() => {
  clearRateLimits();
  sendEmail.mockClear();
  sendTelegram.mockClear();
});

describe("getCartQuoteAction", () => {
  it("returns an empty quote for invalid lines", async () => {
    state.fake = createFakeSupabase();
    const quote = await getCartQuoteAction([
      { productId: "not-a-uuid", size: "M", quantity: 1 },
    ]);
    expect(quote).toEqual({
      lines: [],
      subtotal: 0,
      shippingFee: 0,
      total: 0,
      allAvailable: false,
      shippingMode: "flat",
      governorate: null,
      shippingPending: false,
    });
  });

  it("marks a missing product as PRODUCT_NOT_FOUND", async () => {
    state.fake = createFakeSupabase({
      tables: { products: { data: [], error: null } },
    });
    const quote = await getCartQuoteAction([
      { productId: UUID, size: "M", quantity: 1 },
    ]);
    expect(quote.lines[0]?.available).toBe(false);
    expect(quote.lines[0]?.reason).toBe("PRODUCT_NOT_FOUND");
    expect(quote.allAvailable).toBe(false);
  });

  it("marks an inactive product as PRODUCT_NOT_FOUND", async () => {
    state.fake = createFakeSupabase({
      tables: {
        products: {
          data: [{ ...PRODUCT_ROW, is_active: false }],
          error: null,
        },
      },
    });
    const quote = await getCartQuoteAction([
      { productId: UUID, size: "M", quantity: 1 },
    ]);
    expect(quote.lines[0]?.reason).toBe("PRODUCT_NOT_FOUND");
  });

  it("detects wrong sizes and colors", async () => {
    state.fake = createFakeSupabase({
      tables: { products: { data: [PRODUCT_ROW], error: null } },
    });

    const wrongSize = await getCartQuoteAction([
      { productId: UUID, size: "XXL", quantity: 1 },
    ]);
    expect(wrongSize.lines[0]?.reason).toBe("SIZE_NOT_FOUND");

    const wrongColor = await getCartQuoteAction([
      { productId: UUID, size: "M", color: "وردي", quantity: 1 },
    ]);
    expect(wrongColor.lines[0]?.reason).toBe("COLOR_NOT_FOUND");
  });

  it("detects out-of-stock quantities but keeps the price info", async () => {
    state.fake = createFakeSupabase({
      tables: {
        products: {
          data: [
            {
              ...PRODUCT_ROW,
              product_sizes: [{ size: "M", stock: 1 }],
            },
          ],
          error: null,
        },
      },
    });
    const quote = await getCartQuoteAction([
      { productId: UUID, size: "M", quantity: 3 },
    ]);
    expect(quote.lines[0]?.available).toBe(false);
    expect(quote.lines[0]?.reason).toBe("OUT_OF_STOCK");
    expect(quote.lines[0]?.stock).toBe(1);
    expect(quote.lines[0]?.price).toBe(250);
    expect(quote.lines[0]?.oldPrice).toBe(300);
  });

  it("quotes correct prices, earliest image, and subtotal on success", async () => {
    state.fake = createFakeSupabase({
      tables: { products: { data: [PRODUCT_ROW], error: null } },
    });
    const quote = await getCartQuoteAction([
      { productId: UUID, size: "M", color: "أخضر", quantity: 2 },
    ]);
    expect(quote.allAvailable).toBe(true);
    expect(quote.subtotal).toBe(500);
    const line = quote.lines[0]!;
    expect(line.imageUrl).toBe(
      "https://fake.supabase.co/storage/v1/object/public/product-images/products/p1/first.jpg"
    );
    expect(line.lineSubtotal).toBe(500);
  });

  it("prefers the image linked to the selected color and falls back to the first", async () => {
    const colorProduct = {
      ...PRODUCT_ROW,
      product_colors: [
        { name: "أخضر", hex: "#2F9E77" },
        { name: "أحمر", hex: "#E11D48" },
      ],
      product_images: [
        {
          storage_path: "products/p1/generic.jpg",
          sort_order: 0,
          created_at: "2026-01-01",
          color: null,
        },
        {
          storage_path: "products/p1/green.jpg",
          sort_order: 1,
          created_at: "2026-01-01",
          color: "أخضر",
        },
        {
          storage_path: "products/p1/red.jpg",
          sort_order: 2,
          created_at: "2026-01-01",
          color: "أحمر",
        },
      ],
    };
    state.fake = createFakeSupabase({
      tables: { products: { data: [colorProduct], error: null } },
    });

    const red = await getCartQuoteAction([
      { productId: UUID, size: "M", color: "أحمر", quantity: 1 },
    ]);
    expect(red.lines[0]?.imageUrl).toContain("products/p1/red.jpg");

    // A color with no linked images falls back to the first image overall.
    const fallbackProduct = {
      ...colorProduct,
      product_images: colorProduct.product_images.filter(
        (image) => image.color === "أخضر"
      ),
    };
    state.fake = createFakeSupabase({
      tables: { products: { data: [fallbackProduct], error: null } },
    });
    const fallback = await getCartQuoteAction([
      { productId: UUID, size: "M", color: "أحمر", quantity: 1 },
    ]);
    expect(fallback.lines[0]?.imageUrl).toContain("products/p1/green.jpg");
  });

  it("quotes multiple products in one call", async () => {
    state.fake = createFakeSupabase({
      tables: {
        products: {
          data: [
            PRODUCT_ROW,
            {
              ...PRODUCT_ROW,
              id: UUID2,
              name: "بالطو أبيض",
              price: 300,
              old_price: null,
            },
          ],
          error: null,
        },
      },
    });
    const quote = await getCartQuoteAction([
      { productId: UUID, size: "M", quantity: 1 },
      { productId: UUID2, size: "M", quantity: 2 },
    ]);
    expect(quote.lines).toHaveLength(2);
    expect(quote.subtotal).toBe(250 + 600);
    expect(quote.allAvailable).toBe(true);
  });

  it("applies admin quantity tiers to quote totals", async () => {
    const tieredProduct = {
      ...PRODUCT_ROW,
      price: 250,
      old_price: null,
      quantity_tiers: [{ quantity: 2, totalPrice: 400 }],
    };
    state.fake = createFakeSupabase({
      tables: { products: { data: [tieredProduct], error: null } },
    });
    const quote = await getCartQuoteAction([
      { productId: UUID, size: "M", quantity: 2 },
    ]);
    expect(quote.allAvailable).toBe(true);
    expect(quote.subtotal).toBe(400);
    expect(quote.lines[0]).toMatchObject({
      lineSubtotal: 400,
      regularSubtotal: 500,
      discount: 100,
      quantityTiers: [{ quantity: 2, totalPrice: 400 }],
    });
  });

  it("applies complementary product pair pricing across cart lines", async () => {
    const partnerId = UUID2;
    const productA = {
      ...PRODUCT_ROW,
      price: 250,
      old_price: null,
      bundle_product_id: partnerId,
      bundle_price: 500,
      product_sizes: [{ size: "M", stock: 5 }],
    };
    const productB = {
      ...PRODUCT_ROW,
      id: partnerId,
      name: "بالطو أبيض",
      slug: "white-coat",
      price: 300,
      old_price: null,
      product_sizes: [{ size: "M", stock: 5 }],
    };
    state.fake = createFakeSupabase({
      tables: { products: { data: [productA, productB], error: null } },
    });
    const quote = await getCartQuoteAction([
      { productId: UUID, size: "M", quantity: 1 },
      { productId: partnerId, size: "M", quantity: 1 },
    ]);
    expect(quote.allAvailable).toBe(true);
    expect(quote.subtotal).toBe(500);
    expect(quote.lines[0]).toMatchObject({
      lineSubtotal: 227.27,
      regularSubtotal: 250,
      discount: 22.73,
      bundleProductId: partnerId,
      bundlePrice: 500,
    });
    expect(quote.lines[1]).toMatchObject({
      lineSubtotal: 272.73,
      regularSubtotal: 300,
      discount: 27.27,
    });
  });

  it("prices only available lines with offers", async () => {
    const partnerId = UUID2;
    const productA = {
      ...PRODUCT_ROW,
      price: 250,
      old_price: null,
      quantity_tiers: [{ quantity: 2, totalPrice: 400 }],
      bundle_product_id: partnerId,
      bundle_price: 450,
      product_sizes: [{ size: "M", stock: 5 }],
    };
    const productB = {
      ...PRODUCT_ROW,
      id: partnerId,
      name: "بالطو أبيض",
      slug: "white-coat",
      price: 300,
      old_price: null,
      product_sizes: [{ size: "M", stock: 0 }],
    };
    state.fake = createFakeSupabase({
      tables: { products: { data: [productA, productB], error: null } },
    });
    const quote = await getCartQuoteAction([
      { productId: UUID, size: "M", quantity: 2 },
      { productId: partnerId, size: "M", quantity: 1 },
    ]);
    expect(quote.allAvailable).toBe(false);
    expect(quote.lines[1]?.reason).toBe("OUT_OF_STOCK");
    expect(quote.subtotal).toBe(400);
  });
});

describe("createOrderAction", () => {
  const orderInput = {
    ...VALID_CUSTOMER,
    items: [{ productId: UUID, size: "M", quantity: 1 }],
  };

  it("rejects honeypot submissions", async () => {
    state.fake = createFakeSupabase();
    const result = await createOrderAction({ ...orderInput, website: "spam" });
    expect(result.ok).toBe(false);
  });

  it("blocks new orders during maintenance mode", async () => {
    state.fake = createFakeSupabase({
      tables: {
        settings: {
          data: [{ key: "maintenance_mode", value: true }],
          error: null,
        },
      },
    });
    const result = await createOrderAction(orderInput);
    expect(result.ok).toBe(false);
    expect("error" in result && result.error).toContain("الصيانة");
  });

  it("returns field errors for invalid input", async () => {
    state.fake = createFakeSupabase();
    const result = await createOrderAction({
      ...orderInput,
      phone: "123",
      items: [],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.fieldErrors?.phone).toBeTruthy();
      expect(result.fieldErrors?.items).toBeTruthy();
    }
  });

  it("maps rpc error codes to Arabic messages", async () => {
    state.fake = createFakeSupabase({
      tables: { settings: { data: [], error: null } },
      rpc: { create_order: () => ({ data: null, error: { message: "INVALID_PHONE" } }) },
    });
    const result = await createOrderAction(orderInput);
    expect(result.ok).toBe(false);
    expect("error" in result && result.error).toContain("رقم الهاتف");
    if (!result.ok) expect(result.errorCode).toBe("INVALID_PHONE");
  });

  it("explains out-of-stock failures with product name and size", async () => {
    state.fake = createFakeSupabase({
      tables: { settings: { data: [], error: null } },
      rpc: {
        create_order: () => ({
          data: null,
          error: { message: "OUT_OF_STOCK:اسكراب أخضر|M" },
        }),
      },
    });
    const result = await createOrderAction(orderInput);
    expect("error" in result && result.error).toContain("اسكراب أخضر");
    expect("error" in result && result.error).toContain("M");
    if (!result.ok) expect(result.errorCode).toBe("OUT_OF_STOCK");
  });

  it("creates the order and sends the notification email", async () => {
    const fake = createFakeSupabase({
      tables: { settings: { data: [], error: null } },
      rpc: {
        create_order: (args) => {
          // customer data reaches the RPC normalized
          expect(args.p_customer_name).toBe(VALID_CUSTOMER.fullName);
          expect(args.p_phone).toBe(VALID_CUSTOMER.phone);
          expect(args.p_alternate_phone).toBeNull();
          expect(args.p_items).toEqual([
            { product_id: UUID, size: "M", color: null, quantity: 1 },
          ]);
          return {
            data: {
              order_id: "o1",
              order_number: "BS-100042",
              subtotal: 250,
              total: 250,
              items: [
                {
                  name: "اسكراب أخضر",
                  size: "M",
                  color: null,
                  quantity: 1,
                  unit_price: 250,
                  subtotal: 250,
                },
              ],
            },
            error: null,
          };
        },
      },
    });
    state.fake = fake;

    const result = await createOrderAction(orderInput);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.orderNumber).toBe("BS-100042");
    }
    expect(sendEmail).toHaveBeenCalledTimes(1);
    const emailCall = sendEmail.mock.calls[0] as unknown[] | undefined;
    expect(emailCall?.[0]).toMatchObject({
      orderNumber: "BS-100042",
      total: 250,
    });
    expect(sendTelegram).toHaveBeenCalledTimes(1);
    const telegramCall = sendTelegram.mock.calls[0] as unknown[] | undefined;
    expect(telegramCall?.[0]).toMatchObject({
      orderNumber: "BS-100042",
      total: 250,
    });
  });

  it("passes the optional alternate phone to the rpc and notifications", async () => {
    state.fake = createFakeSupabase({
      tables: { settings: { data: [], error: null } },
      rpc: {
        create_order: (args) => {
          expect(args.p_alternate_phone).toBe("01123456789");
          return {
            data: {
              order_id: "o1",
              order_number: "BT-100046",
              subtotal: 250,
              total: 250,
              items: [],
            },
            error: null,
          };
        },
      },
    });

    const result = await createOrderAction({
      ...orderInput,
      alternatePhone: " 01123456789 ",
    });
    expect(result.ok).toBe(true);
    const emailCall = sendEmail.mock.calls[0] as unknown[] | undefined;
    const telegramCall = sendTelegram.mock.calls[0] as unknown[] | undefined;
    expect(emailCall?.[0]).toMatchObject({ alternatePhone: "01123456789" });
    expect(telegramCall?.[0]).toMatchObject({ alternatePhone: "01123456789" });
  });

  it("treats an empty alternate phone as omitted", async () => {
    state.fake = createFakeSupabase({
      tables: { settings: { data: [], error: null } },
      rpc: {
        create_order: (args) => {
          expect(args.p_alternate_phone).toBeNull();
          return {
            data: {
              order_id: "o1",
              order_number: "BT-100047",
              subtotal: 250,
              total: 250,
              items: [],
            },
            error: null,
          };
        },
      },
    });

    const result = await createOrderAction({
      ...orderInput,
      alternatePhone: "   ",
    });
    expect(result.ok).toBe(true);
    const emailCall = sendEmail.mock.calls[0] as unknown[] | undefined;
    expect(emailCall?.[0]).toMatchObject({ alternatePhone: null });
  });

  it("returns a field error for an invalid alternate phone", async () => {
    state.fake = createFakeSupabase();
    const result = await createOrderAction({
      ...orderInput,
      alternatePhone: "12345",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.fieldErrors?.alternatePhone).toBeTruthy();
    }
  });

  it("passes shipping fee and discount to both notifications", async () => {
    state.fake = createFakeSupabase({
      tables: { settings: { data: [], error: null } },
      rpc: {
        create_order: () => ({
          data: {
            order_id: "o1",
            order_number: "BT-100044",
            subtotal: 250,
            shipping_fee: 50,
            discount: 25,
            total: 275,
            items: [],
          },
          error: null,
        }),
      },
    });
    const result = await createOrderAction(orderInput);
    expect(result.ok).toBe(true);
    const emailCall = sendEmail.mock.calls[0] as unknown[] | undefined;
    const telegramCall = sendTelegram.mock.calls[0] as unknown[] | undefined;
    expect(emailCall?.[0]).toMatchObject({
      shippingFee: 50,
      discount: 25,
      total: 275,
    });
    expect(telegramCall?.[0]).toMatchObject({
      shippingFee: 50,
      discount: 25,
      total: 275,
    });
  });

  it("still succeeds when Telegram notification fails", async () => {
    sendTelegram.mockResolvedValueOnce({ ok: false, error: "telegram down" });
    state.fake = createFakeSupabase({
      tables: { settings: { data: [], error: null } },
      rpc: {
        create_order: () => ({
          data: {
            order_id: "o1",
            order_number: "BT-100045",
            subtotal: 250,
            total: 300,
            items: [],
          },
          error: null,
        }),
      },
    });
    const result = await createOrderAction(orderInput);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.orderNumber).toBe("BT-100045");
    }
  });

  it("still succeeds when the notification email fails", async () => {
    sendEmail.mockResolvedValueOnce({ ok: false, error: "resend down" });
    state.fake = createFakeSupabase({
      tables: { settings: { data: [], error: null } },
      rpc: {
        create_order: () => ({
          data: {
            order_id: "o1",
            order_number: "BS-100043",
            subtotal: 250,
            total: 250,
            items: [],
          },
          error: null,
        }),
      },
    });
    const result = await createOrderAction(orderInput);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.orderNumber).toBe("BS-100043");
    }
  });

  it("records the purchase analytics event and returns a shared Meta event id", async () => {
    const fake = createFakeSupabase({
      tables: { settings: { data: [], error: null } },
      rpc: {
        create_order: () => ({
          data: {
            order_id: "o1",
            order_number: "BT-100046",
            subtotal: 250,
            shipping_fee: 50,
            total: 300,
            items: [
              {
                name: "اسكراب أخضر",
                size: "M",
                color: null,
                quantity: 1,
                unit_price: 250,
                subtotal: 250,
              },
            ],
          },
          error: null,
        }),
        track_analytics_event: () => ({ data: null, error: null }),
      },
    });
    state.fake = fake;

    const result = await createOrderAction({
      ...orderInput,
      analytics: {
        visitId: "visit12345678",
        visitorId: "visitor12345678",
        fbclid: "fb-click-1",
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.metaEventId).toMatch(/^[0-9a-f-]{36}$/);

    const tracking = fake.__rpcCalls.find(
      (call) => call.name === "track_analytics_event"
    );
    expect(tracking).toBeDefined();
    expect(tracking?.args).toMatchObject({
      p_event_id: result.metaEventId,
      p_visit_id: "visit12345678",
      p_visitor_id: "visitor12345678",
      p_event_type: "purchase",
      p_product_id: UUID,
      p_path: "/checkout",
      p_value: 300,
      p_currency: "EGP",
      p_meta_event_id: result.metaEventId,
    });
    expect(tracking?.args.p_metadata).toMatchObject({
      orderNumber: "BT-100046",
      orderId: "o1",
      items: [
        {
          productId: UUID,
          name: "اسكراب أخضر",
          size: "M",
          quantity: 1,
          unitPrice: 250,
        },
      ],
    });
  });

  it("ignores invalid analytics ids without failing the order", async () => {
    const fake = createFakeSupabase({
      tables: { settings: { data: [], error: null } },
      rpc: {
        create_order: () => ({
          data: {
            order_id: "o1",
            order_number: "BT-100047",
            subtotal: 250,
            total: 250,
            items: [],
          },
          error: null,
        }),
        track_analytics_event: () => ({ data: null, error: null }),
      },
    });
    state.fake = fake;

    const result = await createOrderAction({
      ...orderInput,
      analytics: { visitId: "bad id!", visitorId: "also bad!" },
    });
    expect(result.ok).toBe(true);
    const tracking = fake.__rpcCalls.find(
      (call) => call.name === "track_analytics_event"
    );
    expect(tracking?.args).toMatchObject({
      p_visit_id: null,
      p_visitor_id: null,
    });
  });

  it("matches analytics item prices when the rpc returns items in sorted order", async () => {
    const fake = createFakeSupabase({
      tables: { settings: { data: [], error: null } },
      rpc: {
        create_order: () => ({
          data: {
            order_id: "o1",
            order_number: "BT-100048",
            subtotal: 850,
            total: 850,
            items: [
              {
                name: "منتج ب",
                size: "M",
                color: null,
                quantity: 2,
                unit_price: 300,
                subtotal: 600,
              },
              {
                name: "منتج أ",
                size: "L",
                color: null,
                quantity: 1,
                unit_price: 250,
                subtotal: 250,
              },
            ],
          },
          error: null,
        }),
        track_analytics_event: () => ({ data: null, error: null }),
      },
    });
    state.fake = fake;

    const result = await createOrderAction({
      ...orderInput,
      items: [
        { productId: UUID, size: "L", color: null, quantity: 1 },
        { productId: UUID2, size: "M", color: null, quantity: 2 },
      ],
    });
    expect(result.ok).toBe(true);
    const tracking = fake.__rpcCalls.find(
      (call) => call.name === "track_analytics_event"
    );
    expect(tracking?.args.p_product_id).toBeNull();
    expect(tracking?.args.p_metadata).toMatchObject({
      items: [
        {
          productId: UUID,
          name: "منتج أ",
          size: "L",
          quantity: 1,
          unitPrice: 250,
        },
        {
          productId: UUID2,
          name: "منتج ب",
          size: "M",
          quantity: 2,
          unitPrice: 300,
        },
      ],
    });
  });
});
