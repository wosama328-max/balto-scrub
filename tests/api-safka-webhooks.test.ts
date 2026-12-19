import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase } from "./helpers/fake-supabase";

const state = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => state.fake,
}));

import { POST as productHook } from "@/app/api/safka/product-hook/route";
import { POST as orderHook } from "@/app/api/safka/order-hook/route";
import { POST as callback } from "@/app/api/safka/callback/route";

function post(url: string, body: unknown, headers: Record<string, string> = {}) {
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const PRODUCT = {
  _id: "safka-prod-1",
  name: "منتج تجريبي",
  barcode: "123",
  sale_price: 100,
  images: ["https://cdn.safka-eg.com/1.jpg"],
  description: "وصف",
  note: "سعر البيع المقترح 150 عمولتك 50",
  properties: [
    { _id: "p1", key: "قياسي", value: 100, sale_price: 140, is_available: true },
  ],
  is_active: true,
};

beforeEach(() => {
  state.fake = null;
});

describe("POST /api/safka/product-hook", () => {
  it("rejects a missing webhook secret", async () => {
    const res = await productHook(
      post("http://localhost/api/safka/product-hook", { product: PRODUCT })
    );
    expect(res.status).toBe(401);
  });

  it("rejects invalid JSON and invalid product payloads", async () => {
    const badJson = await productHook(
      post("http://localhost/api/safka/product-hook?secret=sec", "{")
    );
    expect(badJson.status).toBe(400);

    const badPayload = await productHook(
      post("http://localhost/api/safka/product-hook?secret=sec", { nope: true })
    );
    expect(badPayload.status).toBe(400);
  });

  it("calls safka_upsert_product with the secret and normalized product", async () => {
    const fake = createFakeSupabase({
      rpc: {
        safka_upsert_product: () => ({
          data: { ok: true, created: true, product_id: "prod-1", slug: "slug-1" },
          error: null,
        }),
      },
    });
    state.fake = fake;
    const res = await productHook(
      post("http://localhost/api/safka/product-hook?secret=sec", {
        product: PRODUCT,
      })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({
      ok: true,
      action: "created",
      product_id: "prod-1",
      slug: "slug-1",
    });
    expect(fake.__rpcCalls).toHaveLength(1);
    expect(fake.__rpcCalls[0]?.name).toBe("safka_upsert_product");
    expect(fake.__rpcCalls[0]?.args.p_secret).toBe("sec");
    expect(fake.__rpcCalls[0]?.args.p_data).toMatchObject({
      safka_product_id: "safka-prod-1",
      name: "منتج تجريبي",
      price: 150,
      cost_price: 100,
    });
  });

  it("accepts the secret via the x-safka-secret header", async () => {
    const fake = createFakeSupabase({
      rpc: {
        safka_upsert_product: () => ({
          data: { ok: true, created: false, product_id: "prod-1", slug: "slug-1" },
          error: null,
        }),
      },
    });
    state.fake = fake;
    const res = await productHook(
      post(
        "http://localhost/api/safka/product-hook",
        { product: PRODUCT },
        { "x-safka-secret": "header-sec" }
      )
    );
    expect(res.status).toBe(200);
    expect(fake.__rpcCalls[0]?.args.p_secret).toBe("header-sec");
    expect((await res.json()).action).toBe("updated");
  });

  it("maps an invalid secret RPC error to 401", async () => {
    state.fake = createFakeSupabase({
      rpc: {
        safka_upsert_product: () => ({
          data: null,
          error: { message: "INVALID_SECRET" },
        }),
      },
    });
    const res = await productHook(
      post("http://localhost/api/safka/product-hook?secret=wrong", {
        product: PRODUCT,
      })
    );
    expect(res.status).toBe(401);
  });
});

describe("POST /api/safka/order-hook", () => {
  const ORDER_PAYLOAD = {
    event: "order.status.updated",
    order: {
      _id: "safka-order-1",
      status: "declined1",
      status_ar: "ملغي",
      previous_status: "pending",
      serial_number: "sk-123456",
      total: 500,
      customer_rejection_reason: {
        key: "unable_to_reach",
        label_ar: "تعذر الوصول",
        note: "",
        type: "cancel",
      },
    },
  };

  it("verifies the secret, parses the payload and maps the status", async () => {
    const fake = createFakeSupabase({
      rpc: {
        safka_apply_order_status: () => ({
          data: { ok: true, matched: true, order_number: "BT-100001" },
          error: null,
        }),
      },
    });
    state.fake = fake;
    const res = await orderHook(
      post("http://localhost/api/safka/order-hook?secret=sec", ORDER_PAYLOAD)
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({
      ok: true,
      matched: true,
      order_number: "BT-100001",
    });
    const call = fake.__rpcCalls[0];
    expect(call?.name).toBe("safka_apply_order_status");
    expect(call?.args.p_secret).toBe("sec");
    expect(call?.args.p_store_status).toBe("cancelled");
    expect(call?.args.p_payload).toMatchObject({
      event: "order.status.updated",
      order: {
        _id: "safka-order-1",
        serial_number: "sk-123456",
        status: "declined1",
      },
    });
  });

  it("passes null store status for transitional statuses", async () => {
    const fake = createFakeSupabase({
      rpc: {
        safka_apply_order_status: () => ({
          data: { ok: true, matched: false },
          error: null,
        }),
      },
    });
    state.fake = fake;
    const res = await orderHook(
      post("http://localhost/api/safka/order-hook?secret=sec", {
        ...ORDER_PAYLOAD,
        order: { ...ORDER_PAYLOAD.order, status: "holding", status_ar: "مؤجل" },
      })
    );
    expect(res.status).toBe(200);
    expect(fake.__rpcCalls[0]?.args.p_store_status).toBeNull();
  });

  it("rejects bad requests and missing secrets", async () => {
    expect(
      (await orderHook(post("http://localhost/api/safka/order-hook", ORDER_PAYLOAD))).status
    ).toBe(401);
    expect(
      (
        await orderHook(
          post("http://localhost/api/safka/order-hook?secret=sec", { event: "x" })
        )
      ).status
    ).toBe(400);
  });
});

describe("POST /api/safka/callback", () => {
  it("persists the API key payload through safka_store_key", async () => {
    const fake = createFakeSupabase({
      rpc: { safka_store_key: () => ({ data: { ok: true }, error: null }) },
    });
    state.fake = fake;
    const payload = {
      api_safka_key: "spk_test_key",
      name: "bitora",
      _id: "key-1",
      productHook: "https://shop.test/api/safka/product-hook?secret=sec",
      orderHook: "https://shop.test/api/safka/order-hook?secret=sec",
      callbackAPI: "https://shop.test/api/safka/callback?secret=sec",
    };
    const res = await callback(
      post("http://localhost/api/safka/callback?secret=sec", payload)
    );
    expect(res.status).toBe(200);
    expect(fake.__rpcCalls[0]?.name).toBe("safka_store_key");
    expect(fake.__rpcCalls[0]?.args).toEqual({
      p_secret: "sec",
      p_payload: payload,
    });
  });

  it("rejects missing keys, missing secrets and JSON errors", async () => {
    expect(
      (
        await callback(
          post("http://localhost/api/safka/callback?secret=sec", {
            name: "no-key",
          })
        )
      ).status
    ).toBe(400);
    expect(
      (await callback(post("http://localhost/api/safka/callback", { api_safka_key: "x" }))).status
    ).toBe(401);
    expect(
      (
        await callback(
          post("http://localhost/api/safka/callback?secret=sec", "{broken")
        )
      ).status
    ).toBe(400);
  });
});
