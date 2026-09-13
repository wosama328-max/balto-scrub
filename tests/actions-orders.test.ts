import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase, mockNextServerModules } from "./helpers/fake-supabase";
import { clearRateLimits } from "@/lib/rate-limit";

const state = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => state.fake,
}));

const { calls: revalidateCalls } = mockNextServerModules();

import { updateOrderStatusAction } from "@/actions/admin/orders";
import type { ActionResult } from "@/lib/checkout-types";

/** Asserts a failed result and returns its error message. */
function failMessage(result: ActionResult): string {
  expect(result.ok).toBe(false);
  return result.ok ? "" : result.error ?? "";
}

const ADMIN = { id: "admin-1", email: "admin@test.com" };
const UUID = "11111111-1111-1111-1111-111111111111";

beforeEach(() => {
  revalidateCalls.length = 0;
});

describe("updateOrderStatusAction", () => {
  it("rejects unauthenticated callers", async () => {
    state.fake = createFakeSupabase({ user: null });
    expect(failMessage(await updateOrderStatusAction(UUID, "confirmed"))).toContain(
      "غير مصرح"
    );
  });

  it("rejects invalid order ids", async () => {
    state.fake = createFakeSupabase({ user: ADMIN });
    expect(
      failMessage(await updateOrderStatusAction("not-a-uuid", "confirmed"))
    ).toContain("معرّف الطلب");
  });

  it("rejects unknown statuses", async () => {
    state.fake = createFakeSupabase({ user: ADMIN });
    expect(
      failMessage(await updateOrderStatusAction(UUID, "teleported" as never))
    ).toContain("حالة الطلب");
  });

  it("reports db failures", async () => {
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: { "orders:update": { data: null, error: { message: "db down" } } },
    });
    expect(failMessage(await updateOrderStatusAction(UUID, "confirmed"))).toContain(
      "تعذر تحديث"
    );
  });

  it("updates the order and revalidates the relevant pages", async () => {
    const calls: unknown[] = [];
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: { "orders:update": { data: null, error: null } },
      onCall: (call) => calls.push(call),
    });

    const result = await updateOrderStatusAction(UUID, "shipped");
    expect(result.ok).toBe(true);

    const call = calls[0] as { table: string; op: string; payload?: unknown; filters: { col: string; value: unknown }[] };
    expect(call.table).toBe("orders");
    expect(call.op).toBe("update");
    expect(call.payload).toEqual({ status: "shipped" });
    expect(call.filters).toContainEqual({ col: "id", op: "eq", value: UUID });

    expect(revalidateCalls).toContain("/admin/orders");
    expect(revalidateCalls).toContain(`/admin/orders/${UUID}`);
    expect(revalidateCalls).toContain("/admin");
  });
});

beforeEach(() => clearRateLimits());
