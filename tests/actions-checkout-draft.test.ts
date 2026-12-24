import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase, mockNextServerModules } from "./helpers/fake-supabase";
import { clearRateLimits } from "@/lib/rate-limit";

const state = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => state.fake,
}));
mockNextServerModules();

import {
  convertCheckoutDraftAction,
  saveCheckoutDraftAction,
} from "@/actions/checkout-draft";

const DRAFT_KEY = "33333333-3333-4333-8333-333333333333";
const PRODUCT_ID = "11111111-1111-1111-1111-111111111111";

const BASE_INPUT = {
  draftKey: DRAFT_KEY,
  form: {
    fullName: "  أحمد محمد  ",
    phone: "01012345678",
    alternatePhone: "",
    governorate: "القاهرة",
    city: "مدينة نصر",
    address: "شارع عباس العقاد",
    notes: "",
  },
  items: [
    {
      productId: PRODUCT_ID,
      name: "اسكراب أخضر",
      size: "M",
      color: "أخضر",
      quantity: 2,
      price: 250,
      imageUrl: null,
    },
  ],
  subtotal: 500,
};

beforeEach(() => {
  clearRateLimits();
});

describe("saveCheckoutDraftAction", () => {
  it("rejects invalid input", async () => {
    state.fake = createFakeSupabase();
    const result = await saveCheckoutDraftAction({
      ...BASE_INPUT,
      draftKey: "not-a-uuid",
    });
    expect(result.ok).toBe(false);
  });

  it("rejects an empty cart", async () => {
    state.fake = createFakeSupabase();
    const result = await saveCheckoutDraftAction({
      ...BASE_INPUT,
      items: [],
    });
    expect(result.ok).toBe(false);
  });

  it("skips saving when the customer typed nothing", async () => {
    const fake = createFakeSupabase();
    state.fake = fake;
    const result = await saveCheckoutDraftAction({
      ...BASE_INPUT,
      form: {
        fullName: "   ",
        phone: "",
        alternatePhone: "",
        governorate: "",
        city: "",
        address: "",
        notes: "",
      },
    });
    expect(result.ok).toBe(false);
    expect(fake.__rpcCalls).toHaveLength(0);
  });

  it("upserts the draft through the RPC with trimmed values", async () => {
    const fake = createFakeSupabase({
      rpc: {
        save_checkout_draft: () => ({ data: { ok: true }, error: null }),
      },
    });
    state.fake = fake;

    const result = await saveCheckoutDraftAction(BASE_INPUT);
    expect(result.ok).toBe(true);

    const call = fake.__rpcCalls.find(
      (c) => c.name === "save_checkout_draft"
    );
    expect(call?.args).toMatchObject({
      p_draft_key: DRAFT_KEY,
      p_full_name: "أحمد محمد",
      p_phone: "01012345678",
      p_alternate_phone: "",
      p_governorate: "القاهرة",
      p_city: "مدينة نصر",
      p_address: "شارع عباس العقاد",
      p_notes: "",
      p_subtotal: 500,
    });
    expect(call?.args.p_items).toEqual([
      {
        productId: PRODUCT_ID,
        name: "اسكراب أخضر",
        size: "M",
        color: "أخضر",
        quantity: 2,
        price: 250,
        imageUrl: null,
      },
    ]);
  });

  it("returns a failure result when the RPC errors", async () => {
    state.fake = createFakeSupabase({
      rpc: {
        save_checkout_draft: () => ({
          data: null,
          error: { message: "boom" },
        }),
      },
    });
    const result = await saveCheckoutDraftAction(BASE_INPUT);
    expect(result.ok).toBe(false);
  });
});

describe("convertCheckoutDraftAction", () => {
  it("rejects invalid draft keys", async () => {
    state.fake = createFakeSupabase();
    const result = await convertCheckoutDraftAction("bad-key", "BT-100001");
    expect(result.ok).toBe(false);
  });

  it("marks the draft as converted with the order number", async () => {
    const fake = createFakeSupabase({
      rpc: {
        convert_checkout_draft: () => ({ data: { ok: true }, error: null }),
      },
    });
    state.fake = fake;

    const result = await convertCheckoutDraftAction(
      DRAFT_KEY,
      "  BT-100001  "
    );
    expect(result.ok).toBe(true);

    const call = fake.__rpcCalls.find(
      (c) => c.name === "convert_checkout_draft"
    );
    expect(call?.args).toEqual({
      p_draft_key: DRAFT_KEY,
      p_order_number: "BT-100001",
    });
  });

  it("passes null when no order number is provided", async () => {
    const fake = createFakeSupabase({
      rpc: {
        convert_checkout_draft: () => ({ data: { ok: true }, error: null }),
      },
    });
    state.fake = fake;

    const result = await convertCheckoutDraftAction(DRAFT_KEY);
    expect(result.ok).toBe(true);
    const call = fake.__rpcCalls.find(
      (c) => c.name === "convert_checkout_draft"
    );
    expect(call?.args.p_order_number).toBeNull();
  });

  it("returns a failure result when the RPC errors", async () => {
    state.fake = createFakeSupabase({
      rpc: {
        convert_checkout_draft: () => ({
          data: null,
          error: { message: "boom" },
        }),
      },
    });
    const result = await convertCheckoutDraftAction(DRAFT_KEY, "BT-100001");
    expect(result.ok).toBe(false);
  });
});
