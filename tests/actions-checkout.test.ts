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
  });

  it("creates the order and sends the notification email", async () => {
    const fake = createFakeSupabase({
      tables: { settings: { data: [], error: null } },
      rpc: {
        create_order: (args) => {
          // customer data reaches the RPC normalized
          expect(args.p_customer_name).toBe(VALID_CUSTOMER.fullName);
          expect(args.p_phone).toBe(VALID_CUSTOMER.phone);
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
});
