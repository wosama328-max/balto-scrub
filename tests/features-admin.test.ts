import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase, mockNextServerModules } from "./helpers/fake-supabase";
import { clearRateLimits } from "@/lib/rate-limit";

const state = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => state.fake,
}));
mockNextServerModules();

import { submitReviewAction } from "@/actions/submit-review";
import { approveReviewAction, deleteReviewAction } from "@/actions/admin/reviews";
import {
  saveCouponAction,
  deleteCouponAction,
  toggleCouponActiveAction,
} from "@/actions/admin/coupons";
import { GET as pendingOrdersGET } from "@/app/api/admin/pending-orders/route";

const ADMIN = { id: "admin-1" };
const UUID = "11111111-1111-1111-1111-111111111111";

function makeForm(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

beforeEach(() => clearRateLimits());

describe("submitReviewAction (public)", () => {
  it("validates name, rating and comment", async () => {
    state.fake = createFakeSupabase();
    const result = await submitReviewAction(
      { status: "idle" },
      makeForm({ productSlug: "scrub", name: "", rating: "", comment: "ok" })
    );
    expect(result.status).toBe("error");
    expect(result.fieldErrors?.name).toBeTruthy();
    expect(result.fieldErrors?.rating).toBeTruthy();
    expect(result.fieldErrors?.comment).toBeTruthy();
  });

  it("rejects reviews for unknown products", async () => {
    state.fake = createFakeSupabase({
      tables: { "products:select": { data: null, error: null } },
    });
    const result = await submitReviewAction(
      { status: "idle" },
      makeForm({
        productSlug: "missing-product",
        name: "أحمد",
        rating: "5",
        comment: "منتج رائع جدًا",
      })
    );
    expect(result.status).toBe("error");
    expect(result.message).toContain("المنتج غير متاح");
  });

  it("inserts the review as unapproved (moderation queue)", async () => {
    const calls: unknown[] = [];
    state.fake = createFakeSupabase({
      tables: {
        "products:select": {
          data: { id: UUID },
          error: null,
        },
        "product_reviews:insert": { data: null, error: null },
      },
      onCall: (call) => calls.push(call),
    });

    const result = await submitReviewAction(
      { status: "idle" },
      makeForm({
        productSlug: "scrub-green",
        name: "أحمد",
        rating: "4",
        comment: "خامة ممتازة والمقاس مطابق",
      })
    );
    expect(result.status).toBe("success");

    const insert = calls.find((c) => (c as { op: string }).op === "insert") as {
      payload?: Record<string, unknown>;
    };
    expect(insert?.payload?.is_approved).toBe(false);
    expect(insert?.payload?.rating).toBe(4);
    expect(insert?.payload?.product_id).toBe(UUID);
  });
});

describe("admin review moderation", () => {
  it("requires an admin session", async () => {
    state.fake = createFakeSupabase({ user: null });
    const result = await approveReviewAction(UUID, true);
    expect(result.ok).toBe(false);
  });

  it("approves (publishes) a pending review", async () => {
    const calls: unknown[] = [];
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: { "product_reviews:update": { data: null, error: null } },
      onCall: (call) => calls.push(call),
    });
    const result = await approveReviewAction(UUID, true);
    expect(result.ok).toBe(true);
    const update = calls[0] as { payload?: Record<string, unknown> };
    expect(update.payload).toEqual({ is_approved: true });
  });

  it("hides an approved review again", async () => {
    const calls: unknown[] = [];
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: { "product_reviews:update": { data: null, error: null } },
      onCall: (call) => calls.push(call),
    });
    await approveReviewAction(UUID, false);
    const update = calls[0] as { payload?: Record<string, unknown> };
    expect(update.payload).toEqual({ is_approved: false });
  });

  it("deletes a review", async () => {
    const calls: unknown[] = [];
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: { "product_reviews:delete": { data: null, error: null } },
      onCall: (call) => calls.push(call),
    });
    const result = await deleteReviewAction(UUID);
    expect(result.ok).toBe(true);
    expect((calls[0] as { op: string }).op).toBe("delete");
  });
});

describe("admin coupon management", () => {
  const VALID_COUPON: Record<string, string> = {
    code: "save50",
    type: "fixed",
    value: "50",
    minSubtotal: "200",
    maxUses: "100",
    expiresAt: "",
  };

  it("requires an admin session", async () => {
    state.fake = createFakeSupabase({ user: null });
    const result = await saveCouponAction(
      { status: "idle" },
      makeForm(VALID_COUPON)
    );
    expect(result.status).toBe("error");
  });

  it("rejects percent values over 100", async () => {
    state.fake = createFakeSupabase({ user: ADMIN });
    const result = await saveCouponAction(
      { status: "idle" },
      makeForm({ ...VALID_COUPON, type: "percent", value: "150" })
    );
    expect(result.fieldErrors?.value).toBeTruthy();
  });

  it("uppercases the code and stores null for empty limits", async () => {
    const calls: unknown[] = [];
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: { "coupons:insert": { data: null, error: null } },
      onCall: (call) => calls.push(call),
    });
    const result = await saveCouponAction(
      { status: "idle" },
      makeForm({ ...VALID_COUPON, maxUses: "", expiresAt: "" })
    );
    expect(result.status).toBe("success");
    const insert = calls[0] as { payload?: Record<string, unknown> };
    expect(insert.payload?.code).toBe("SAVE50");
    expect(insert.payload?.max_uses).toBeNull();
    expect(insert.payload?.expires_at).toBeNull();
    expect(insert.payload?.min_subtotal).toBe(200);
  });

  it("reports duplicate codes as a field error", async () => {
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: {
        "coupons:insert": {
          data: null,
          error: { message: 'duplicate key value violates unique constraint "coupons_code_upper_idx"', code: "23505" },
        },
      },
    });
    const result = await saveCouponAction(
      { status: "idle" },
      makeForm(VALID_COUPON)
    );
    expect(result.fieldErrors?.code).toContain("مستخدم بالفعل");
  });

  it("toggles active state and deletes", async () => {
    const calls: unknown[] = [];
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: {
        "coupons:update": { data: null, error: null },
        "coupons:delete": { data: null, error: null },
      },
      onCall: (call) => calls.push(call),
    });

    const toggled = await toggleCouponActiveAction(UUID, false);
    expect(toggled.ok).toBe(true);
    expect((calls[0] as { payload?: unknown }).payload).toEqual({ is_active: false });

    const deleted = await deleteCouponAction(UUID);
    expect(deleted.ok).toBe(true);
    expect((calls[1] as { op: string }).op).toBe("delete");
  });
});

describe("GET /api/admin/pending-orders", () => {
  it("requires an admin session", async () => {
    state.fake = createFakeSupabase({ user: null });
    const res = await pendingOrdersGET();
    expect(res.status).toBe(401);
  });

  it("returns the pending count from the stats rpc", async () => {
    state.fake = createFakeSupabase({
      user: ADMIN,
      rpc: {
        admin_dashboard_stats: () => ({
          data: { pending_orders: 7 },
          error: null,
        }),
      },
    });
    const res = await pendingOrdersGET();
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ pending: 7 });
  });

  it("returns 0 when the stats rpc reports nothing usable", async () => {
    state.fake = createFakeSupabase({
      user: ADMIN,
      rpc: {
        admin_dashboard_stats: () => ({ data: null, error: { message: "x" } }),
      },
    });
    const res = await pendingOrdersGET();
    // stats unavailable -> 503 (the badge stays silent)
    expect(res.status).toBe(503);
  });
});
