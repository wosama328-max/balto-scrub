import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase, mockNextServerModules } from "./helpers/fake-supabase";
import { clearRateLimits } from "@/lib/rate-limit";

const state = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => state.fake,
}));
mockNextServerModules();

import { trackOrderAction } from "@/actions/track-order";

function makeForm(orderNumber: string, phone: string): FormData {
  const fd = new FormData();
  fd.set("orderNumber", orderNumber);
  fd.set("phone", phone);
  return fd;
}

beforeEach(() => clearRateLimits());

describe("trackOrderAction", () => {
  it("rejects a malformed order number and phone with field errors", async () => {
    state.fake = createFakeSupabase();
    const result = await trackOrderAction(
      { status: "idle" },
      makeForm("XX-1", "123")
    );
    expect(result.status).toBe("error");
    expect(result.fieldErrors?.orderNumber).toBeTruthy();
    expect(result.fieldErrors?.phone).toBeTruthy();
  });

  it("accepts lowercase order numbers (normalizes to uppercase)", async () => {
    const fake = createFakeSupabase({
      rpc: {
        track_order: (args) => {
          expect(args.p_order_number).toBe("BS-100042");
          return { data: null, error: null };
        },
      },
    });
    state.fake = fake;
    const result = await trackOrderAction(
      { status: "idle" },
      makeForm(" bs-100042 ", "01012345678")
    );
    // data null -> "not found" message, but validation passed
    expect(result.status).toBe("error");
    expect(result.fieldErrors).toBeUndefined();
    expect(result.message).toContain("لم نجد طلبًا");
  });

  it("gives the same not-found answer for wrong number+phone pairs", async () => {
    state.fake = createFakeSupabase({
      rpc: { track_order: () => ({ data: null, error: null }) },
    });
    const result = await trackOrderAction(
      { status: "idle" },
      makeForm("BS-999999", "01012345678")
    );
    expect(result.status).toBe("error");
    expect(result.message).toContain("لم نجد طلبًا");
  });

  it("returns the mapped order on success", async () => {
    state.fake = createFakeSupabase({
      rpc: {
        track_order: () => ({
          data: {
            order_number: "BS-100042",
            status: "shipped",
            created_at: "2026-09-13T10:00:00Z",
            subtotal: 800,
            total: 850,
            items: [
              {
                name: "اسكراب أخضر",
                size: "L",
                color: "أخضر",
                quantity: 2,
                unit_price: 250,
                subtotal: 500,
              },
              {
                name: "بالطو أبيض",
                size: "M",
                color: null,
                quantity: "1", // numerics can arrive as strings
                unit_price: "300",
                subtotal: "300",
              },
            ],
          },
          error: null,
        }),
      },
    });

    const result = await trackOrderAction(
      { status: "idle" },
      makeForm("BS-100042", "01012345678")
    );

    expect(result.status).toBe("success");
    expect(result.order?.orderNumber).toBe("BS-100042");
    expect(result.order?.status).toBe("shipped");
    expect(result.order?.total).toBe(850);
    expect(result.order?.items).toHaveLength(2);
    expect(result.order?.items[1]).toEqual({
      name: "بالطو أبيض",
      size: "M",
      color: null,
      quantity: 1,
      unitPrice: 300,
      subtotal: 300,
    });
  });

  it("maps Safka detailed status and rejection reason when present", async () => {
    state.fake = createFakeSupabase({
      rpc: {
        track_order: () => ({
          data: {
            order_number: "BT-100050",
            status: "cancelled",
            created_at: "2026-12-19T10:00:00Z",
            subtotal: 300,
            total: 350,
            safka_status: "declined1",
            safka_status_ar: "ملغي",
            safka_status_updated_at: "2026-12-19T12:00:00Z",
            safka_rejection_reason: {
              key: "unable_to_reach",
              label_ar: "تعذر الوصول للعميل",
              note: "العميل لم يرد",
              type: "cancel",
            },
            items: [],
          },
          error: null,
        }),
      },
    });

    const result = await trackOrderAction(
      { status: "idle" },
      makeForm("BT-100050", "01012345678")
    );
    expect(result.status).toBe("success");
    expect(result.order?.safkaStatus).toBe("declined1");
    expect(result.order?.safkaStatusAr).toBe("ملغي");
    expect(result.order?.safkaStatusUpdatedAt).toBe("2026-12-19T12:00:00Z");
    expect(result.order?.safkaRejectionReason).toEqual({
      key: "unable_to_reach",
      label_ar: "تعذر الوصول للعميل",
      note: "العميل لم يرد",
      type: "cancel",
    });
  });

  it("guides to the SQL file when the track_order function is missing", async () => {
    state.fake = createFakeSupabase({
      rpc: {
        track_order: () => ({
          data: null,
          error: { message: "PGRST202: Could not find the function" },
        }),
      },
    });
    const result = await trackOrderAction(
      { status: "idle" },
      makeForm("BS-100042", "01012345678")
    );
    expect(result.message).toContain("sql/03_functions.sql");
  });

  it("shows a generic error for other rpc failures", async () => {
    state.fake = createFakeSupabase({
      rpc: {
        track_order: () => ({
          data: null,
          error: { message: "connection reset" },
        }),
      },
    });
    const result = await trackOrderAction(
      { status: "idle" },
      makeForm("BS-100042", "01012345678")
    );
    expect(result.status).toBe("error");
    expect(result.message).toContain("تعذر البحث");
  });
});
