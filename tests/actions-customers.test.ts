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

import { updateCustomerAction } from "@/actions/admin/customers";
import type { ActionResult } from "@/lib/checkout-types";

function failMessage(result: ActionResult): string {
  expect(result.ok).toBe(false);
  return result.ok ? "" : result.error ?? "";
}

const ADMIN = { id: "admin-1" };
const CUSTOMER_ID = "11111111-1111-1111-1111-111111111111";

beforeEach(() => {
  revalidateCalls.length = 0;
});

describe("updateCustomerAction", () => {
  it("rejects unauthenticated callers", async () => {
    state.fake = createFakeSupabase({ user: null });
    expect(
      failMessage(
        await updateCustomerAction({ customerId: CUSTOMER_ID, notes: "x" })
      )
    ).toContain("غير مصرح");
  });

  it("rejects invalid customer ids", async () => {
    state.fake = createFakeSupabase({ user: ADMIN });
    expect(
      failMessage(await updateCustomerAction({ customerId: "bad", notes: "x" }))
    ).toContain("معرّف العميل");
  });

  it("rejects overly long notes", async () => {
    state.fake = createFakeSupabase({ user: ADMIN });
    expect(
      failMessage(
        await updateCustomerAction({
          customerId: CUSTOMER_ID,
          notes: "x".repeat(1001),
        })
      )
    ).toContain("طويلة");
  });

  it("normalizes and stores trimmed unique tags + notes", async () => {
    const calls: FakeCall[] = [];
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: { "customers:update": { data: null, error: null } },
      onCall: (call) => calls.push(call),
    });

    const result = await updateCustomerAction({
      customerId: CUSTOMER_ID,
      notes: "  عميل مهم  ",
      tags: [" VIP ", "vip", "", "القاهرة"],
    });
    expect(result.ok).toBe(true);

    const update = calls.find(
      (call) => call.table === "customers" && call.op === "update"
    );
    expect(update?.payload).toEqual({
      notes: "عميل مهم",
      tags: ["VIP", "القاهرة"],
    });
    expect(update?.filters).toContainEqual({
      col: "id",
      op: "eq",
      value: CUSTOMER_ID,
    });
    expect(revalidateCalls).toContain("/admin/customers");
    expect(revalidateCalls).toContain(`/admin/customers/${CUSTOMER_ID}`);
  });

  it("clears notes when an empty string is saved", async () => {
    const calls: FakeCall[] = [];
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: { "customers:update": { data: null, error: null } },
      onCall: (call) => calls.push(call),
    });

    const result = await updateCustomerAction({
      customerId: CUSTOMER_ID,
      notes: "   ",
    });
    expect(result.ok).toBe(true);
    const update = calls.find(
      (call) => call.table === "customers" && call.op === "update"
    );
    expect(update?.payload).toEqual({ notes: null });
  });
});
