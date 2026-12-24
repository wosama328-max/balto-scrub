import { beforeEach, describe, expect, it, vi } from "vitest";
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

import { deleteCheckoutDraftAction } from "@/actions/admin/checkout-drafts";
import { getCheckoutDrafts } from "@/lib/db/checkout-drafts";

const ADMIN = { id: "admin-1" };
const DRAFT_ID = "11111111-1111-1111-1111-111111111111";
const DRAFT_KEY = "33333333-3333-4333-8333-333333333333";
const PRODUCT_ID = "22222222-2222-2222-2222-222222222222";

beforeEach(() => {
  revalidateCalls.length = 0;
});

describe("deleteCheckoutDraftAction", () => {
  it("requires an admin session", async () => {
    state.fake = createFakeSupabase({ user: null });
    const result = await deleteCheckoutDraftAction(DRAFT_ID);
    expect(result.ok).toBe(false);
  });

  it("rejects invalid draft ids", async () => {
    state.fake = createFakeSupabase({ user: ADMIN });
    const result = await deleteCheckoutDraftAction("bad-id");
    expect(result.ok).toBe(false);
  });

  it("deletes the draft and revalidates the list", async () => {
    const calls: FakeCall[] = [];
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: { "checkout_drafts:delete": { data: null, error: null } },
      onCall: (call) => calls.push(call),
    });

    const result = await deleteCheckoutDraftAction(DRAFT_ID);
    expect(result.ok).toBe(true);

    const deleteCall = calls.find(
      (call) => call.table === "checkout_drafts" && call.op === "delete"
    );
    expect(deleteCall?.filters).toContainEqual({
      col: "id",
      op: "eq",
      value: DRAFT_ID,
    });
    expect(revalidateCalls).toContain("/admin/abandoned-carts");
  });

  it("returns an error when the delete fails", async () => {
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: {
        "checkout_drafts:delete": {
          data: null,
          error: { message: "boom" },
        },
      },
    });
    const result = await deleteCheckoutDraftAction(DRAFT_ID);
    expect(result.ok).toBe(false);
  });
});

describe("getCheckoutDrafts", () => {
  it("maps rows and normalizes items/subtotal", async () => {
    const calls: FakeCall[] = [];
    state.fake = createFakeSupabase({
      tables: {
        checkout_drafts: {
          data: [
            {
              id: DRAFT_ID,
              draft_key: DRAFT_KEY,
              status: "open",
              full_name: "أحمد محمد",
              phone: "01012345678",
              alternate_phone: "",
              governorate: "القاهرة",
              city: "مدينة نصر",
              address: "شارع عباس العقاد",
              notes: "",
              items: [
                {
                  productId: PRODUCT_ID,
                  name: "اسكراب أخضر",
                  size: "M",
                  color: null,
                  quantity: 2,
                  price: "250",
                  imageUrl: null,
                },
                { bad: true },
              ],
              subtotal: "500",
              converted_order_number: null,
              converted_at: null,
              created_at: "2026-12-24T10:00:00.000Z",
              updated_at: "2026-12-24T10:05:00.000Z",
            },
          ],
          error: null,
          count: 1,
        },
      },
      onCall: (call) => calls.push(call),
    });

    const result = await getCheckoutDrafts({ q: "أحمد", page: 1 });
    expect(result.total).toBe(1);
    expect(result.pageCount).toBe(1);
    expect(result.drafts).toHaveLength(1);
    expect(result.drafts[0]).toMatchObject({
      id: DRAFT_ID,
      draftKey: DRAFT_KEY,
      status: "open",
      fullName: "أحمد محمد",
      phone: "01012345678",
      subtotal: 500,
      notes: "",
    });
    expect(result.drafts[0]?.items).toEqual([
      {
        productId: PRODUCT_ID,
        name: "اسكراب أخضر",
        size: "M",
        color: null,
        quantity: 2,
        price: 250,
        imageUrl: null,
      },
    ]);

    const selectCall = calls.find(
      (call) => call.table === "checkout_drafts" && call.op === "select"
    );
    expect(selectCall?.filters).toContainEqual({
      col: "status",
      op: "eq",
      value: "open",
    });
  });

  it("throws when the query fails", async () => {
    state.fake = createFakeSupabase({
      tables: {
        checkout_drafts: {
          data: null,
          error: { message: "db down" },
        },
      },
    });
    await expect(getCheckoutDrafts()).rejects.toThrow("Failed to load");
  });
});
