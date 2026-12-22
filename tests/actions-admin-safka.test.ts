import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createFakeSupabase,
  mockNextServerModules,
  type FakeCall,
} from "./helpers/fake-supabase";

const state = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => state.fake,
}));

const { calls: revalidateCalls } = mockNextServerModules();

import {
  applySafkaShippingFeesAction,
  clearSafkaKeyAction,
  importSafkaProductAction,
  linkSafkaOrderAction,
  listSafkaProductsAction,
  saveSafkaKeyAction,
  syncSafkaPriceListAction,
  testSafkaConnectionAction,
} from "@/actions/admin/safka";

const ADMIN = { id: "admin-1", email: "admin@test.com" };
const ORDER_ID = "11111111-1111-1111-1111-111111111111";
const PRODUCT_ID = "22222222-2222-2222-4222-222222222222";
const CATEGORY_ID = "33333333-3333-4333-8333-333333333333";

const INTEGRATION_ROW = {
  id: true,
  api_key: "spk_saved_key_1234",
  api_key_id: "key-1",
  key_name: "bitora",
  webhook_secret: "webhook-secret",
  product_hook: null,
  order_hook: null,
  callback_url: null,
  connected_at: "2026-12-19T10:00:00Z",
  last_verified_at: null,
  last_price_sync_at: null,
  price_list: [],
  price_list_synced_at: null,
  updated_at: null,
};

const SAFKA_PRODUCT = {
  _id: "safka-prod-1",
  name: "منتج صفقة",
  barcode: "12345",
  sale_price: 100,
  images: ["https://cdn.safka-eg.com/1.jpg"],
  description: "وصف",
  note: "سعر البيع المقترح 150 عمولتك 50",
  properties: [
    { _id: "p1", key: "قياسي", value: 100, sale_price: 140, is_available: true },
  ],
  is_active: true,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

beforeEach(() => {
  revalidateCalls.length = 0;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Safka key management actions", () => {
  it("rejects unauthenticated callers", async () => {
    state.fake = createFakeSupabase({ user: null });
    const res = await saveSafkaKeyAction("spk_test");
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain("غير مصرح");
  });

  it("saves a trimmed API key in the admin-only table", async () => {
    const calls: FakeCall[] = [];
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: { safka_integration: { data: INTEGRATION_ROW } },
      onCall: (call) => calls.push(call),
    });
    const res = await saveSafkaKeyAction("  spk_new_key  ");
    expect(res.ok).toBe(true);
    const update = calls.find(
      (call) => call.table === "safka_integration" && call.op === "update"
    );
    expect(update?.payload).toMatchObject({
      api_key: "spk_new_key",
      api_key_id: null,
    });
    expect(revalidateCalls).toContain("/admin/safka");
  });

  it("clears the API key", async () => {
    const calls: FakeCall[] = [];
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: { safka_integration: { data: INTEGRATION_ROW } },
      onCall: (call) => calls.push(call),
    });
    const res = await clearSafkaKeyAction();
    expect(res.ok).toBe(true);
    const update = calls.find(
      (call) => call.table === "safka_integration" && call.op === "update"
    );
    expect(update?.payload).toMatchObject({ api_key: null });
  });

  it("tests the connection via GET /products", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        data: [SAFKA_PRODUCT],
        totalItems: 12,
        pages: 1,
        currentPage: 1,
        itemsPerPage: 1,
      })
    );
    vi.stubGlobal("fetch", fetchMock);
    const calls: FakeCall[] = [];
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: { safka_integration: { data: INTEGRATION_ROW } },
      onCall: (call) => calls.push(call),
    });

    const res = await testSafkaConnectionAction();
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.totalItems).toBe(12);
      expect(res.sampleName).toBe("منتج صفقة");
      expect(res.message).toContain("12");
    }
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/api/v1/public/products");
    expect(url).toContain("page=1");
    expect(url).toContain("size=1");
    expect((init.headers as Record<string, string>)["api-safka-key"]).toBe(
      "spk_saved_key_1234"
    );
    const update = calls.find(
      (call) => call.table === "safka_integration" && call.op === "update"
    );
    expect(update?.payload).toHaveProperty("last_verified_at");
  });

  it("surfaces Safka API errors from the test action", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({ success: false, errors: [{ msg: "bad key" }] }, 401)
      )
    );
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: { safka_integration: { data: INTEGRATION_ROW } },
    });
    const res = await testSafkaConnectionAction();
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toBe("bad key");
  });
});

describe("Safka product actions", () => {
  it("lists and maps Safka products", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        data: [SAFKA_PRODUCT],
        totalItems: 1,
        pages: 1,
        currentPage: 1,
        itemsPerPage: 12,
      })
    );
    vi.stubGlobal("fetch", fetchMock);
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: { safka_integration: { data: INTEGRATION_ROW } },
    });

    const res = await listSafkaProductsAction({ query: "منتج", page: 1 });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.totalItems).toBe(1);
      expect(res.items[0]).toMatchObject({
        id: "safka-prod-1",
        name: "منتج صفقة",
        salePrice: 100,
        suggestedPrice: 150,
        commission: 50,
        propertyCount: 1,
        isActive: true,
      });
    }
    const [url] = fetchMock.mock.calls[0] as unknown as [string];
    expect(url).toContain("query=");
  });

  it("returns an error when no API key is saved", async () => {
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: {
        safka_integration: {
          data: { ...INTEGRATION_ROW, api_key: null },
        },
      },
    });
    const res = await listSafkaProductsAction();
    expect(res.ok).toBe(false);
  });

  it("imports a product through the safka_upsert_product RPC", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ product: SAFKA_PRODUCT }));
    vi.stubGlobal("fetch", fetchMock);
    const fake = createFakeSupabase({
      user: ADMIN,
      tables: { safka_integration: { data: INTEGRATION_ROW } },
      rpc: {
        safka_upsert_product: () => ({
          data: {
            ok: true,
            created: true,
            product_id: PRODUCT_ID,
            slug: "safka-prod-1",
          },
          error: null,
        }),
      },
    });
    state.fake = fake;

    const res = await importSafkaProductAction("safka-prod-1", {
      categoryId: CATEGORY_ID,
      pricingMode: "margin",
      marginPercent: 40,
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.created).toBe(true);
      expect(res.productId).toBe(PRODUCT_ID);
    }
    const [url] = fetchMock.mock.calls[0] as unknown as [string];
    expect(url).toContain("/product/safka-prod-1");
    const call = fake.__rpcCalls[0];
    expect(call?.name).toBe("safka_upsert_product");
    expect(call?.args.p_secret).toBe("webhook-secret");
    expect(call?.args.p_data).toMatchObject({
      safka_product_id: "safka-prod-1",
      price: 140,
      category_id: CATEGORY_ID,
    });
    expect(revalidateCalls).toContain("/admin/safka");
    expect(revalidateCalls).toContain("/admin/products");
  });

  it("rejects a malformed Safka product id", async () => {
    state.fake = createFakeSupabase({ user: ADMIN });
    const res = await importSafkaProductAction("   ");
    expect(res.ok).toBe(false);
  });
});

describe("Safka price list actions", () => {
  it("syncs the whole price list into safka_integration", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        success: true,
        itemsCount: 1,
        pages: 1,
        data: [
          {
            _id: "gov-1",
            governorate: 1,
            price: 50,
            is_active: true,
            governorateNameAr: "القاهرة",
          },
        ],
      })
    );
    vi.stubGlobal("fetch", fetchMock);
    const calls: FakeCall[] = [];
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: { safka_integration: { data: INTEGRATION_ROW } },
      onCall: (call) => calls.push(call),
    });

    const res = await syncSafkaPriceListAction();
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.count).toBe(1);
    const [url] = fetchMock.mock.calls[0] as unknown as [string];
    expect(url).toContain("/api/v1/public/price-list");
    const update = calls.find(
      (call) => call.table === "safka_integration" && call.op === "update"
    );
    expect(Array.isArray((update?.payload as { price_list?: unknown }).price_list)).toBe(
      true
    );
  });

  it("applies matching governorate fees to the shipping settings", async () => {
    const calls: FakeCall[] = [];
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: {
        safka_integration: {
          data: {
            ...INTEGRATION_ROW,
            price_list: [
              {
                _id: "gov-1",
                price: 50,
                is_active: true,
                governorateNameAr: "القاهرة",
              },
              {
                _id: "gov-2",
                price: "65",
                is_active: true,
                governorateNameAr: "الاسكندرية",
              },
              {
                _id: "gov-3",
                price: 999,
                is_active: true,
                governorateNameAr: "محافظة مجهولة",
              },
            ],
          },
        },
      },
      onCall: (call) => calls.push(call),
    });

    const res = await applySafkaShippingFeesAction();
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.feesCount).toBe(2);
      expect(res.unmatchedCount).toBe(1);
    }
    const upsert = calls.find(
      (call) => call.table === "settings" && call.op === "upsert"
    );
    expect(upsert?.payload).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: "shipping_mode", value: "governorates" }),
        expect.objectContaining({
          key: "governorate_fees",
          value: { القاهرة: 50, "الإسكندرية": 65 },
        }),
      ])
    );
  });

  it("returns an error when the cached price list is empty", async () => {
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: { safka_integration: { data: INTEGRATION_ROW } },
    });
    const res = await applySafkaShippingFeesAction();
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain("قائمة الأسعار");
  });
});

describe("linkSafkaOrderAction", () => {
  const REGISTERED_ROW = {
    id: ORDER_ID,
    safka_serial_number: "sk-123456",
    safka_claim_user_id: null,
    safka_claim_user_email: null,
    safka_claim_started_at: null,
    safka_claim_expires_at: null,
    safka_registered_by_email: "admin@test.com",
    safka_registered_at: "2026-12-22T10:00:00Z",
  };

  it("validates the order id and serial length", async () => {
    state.fake = createFakeSupabase({ user: ADMIN });
    expect((await linkSafkaOrderAction("bad-id", "sk-1")).ok).toBe(false);
    expect((await linkSafkaOrderAction(ORDER_ID, "x".repeat(81))).ok).toBe(false);
  });

  it("completes registration through the atomic RPC", async () => {
    const fake = createFakeSupabase({
      user: ADMIN,
      rpc: {
        safka_complete_order_registration: () => ({
          data: { ok: true, code: "registered", serial_number: "sk-123456" },
          error: null,
        }),
      },
      tables: { "orders:select": { data: REGISTERED_ROW, error: null } },
    });
    state.fake = fake;
    const res = await linkSafkaOrderAction(ORDER_ID, "  sk-123456  ");
    expect(res.ok).toBe(true);
    expect(fake.__rpcCalls[0]).toMatchObject({
      name: "safka_complete_order_registration",
      args: { p_order_id: ORDER_ID, p_serial: "sk-123456" },
    });
    if (res.ok) {
      expect(res.state?.phase).toBe("registered");
      expect(res.state?.serialNumber).toBe("sk-123456");
    }
    expect(revalidateCalls).toContain(`/admin/orders/${ORDER_ID}`);
  });

  it("confirms registration without a serial when the input is empty", async () => {
    const fake = createFakeSupabase({
      user: ADMIN,
      rpc: {
        safka_complete_order_registration: () => ({
          data: {
            ok: true,
            code: "registered_without_serial",
            serial_number: null,
          },
          error: null,
        }),
      },
      tables: {
        "orders:select": {
          data: {
            ...REGISTERED_ROW,
            safka_serial_number: null,
            safka_registered_by_email: "admin@test.com",
            safka_registered_at: "2026-12-22T10:05:00Z",
          },
          error: null,
        },
      },
    });
    state.fake = fake;
    const res = await linkSafkaOrderAction(ORDER_ID, "   ");
    expect(res.ok).toBe(true);
    expect(fake.__rpcCalls[0]?.args).toEqual({
      p_order_id: ORDER_ID,
      p_serial: null,
    });
    if (res.ok) {
      expect(res.state?.phase).toBe("registered");
      expect(res.state?.serialNumber).toBeNull();
      expect(res.message).toContain("تم تأكيد التسجيل");
    }
  });

  it("reports duplicate serial links clearly", async () => {
    state.fake = createFakeSupabase({
      user: ADMIN,
      rpc: {
        safka_complete_order_registration: () => ({
          data: { ok: false, code: "duplicate_serial" },
          error: null,
        }),
      },
    });
    const res = await linkSafkaOrderAction(ORDER_ID, "sk-used");
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain("مرتبط بطلب آخر");
  });

  it("refuses to save without an active claim", async () => {
    state.fake = createFakeSupabase({
      user: ADMIN,
      rpc: {
        safka_complete_order_registration: () => ({
          data: { ok: false, code: "claim_required" },
          error: null,
        }),
      },
    });
    const res = await linkSafkaOrderAction(ORDER_ID, "sk-1");
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain("بدء التسجيل");
  });

  it("rejects unauthenticated callers", async () => {
    state.fake = createFakeSupabase({ user: null });
    expect((await linkSafkaOrderAction(ORDER_ID, "sk-1")).ok).toBe(false);
  });
});
