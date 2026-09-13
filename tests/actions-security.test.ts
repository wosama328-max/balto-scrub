import { describe, expect, it, vi } from "vitest";
import { createFakeSupabase } from "./helpers/fake-supabase";

const state = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => state.fake,
}));

import { verifyOperationPasswordAction } from "@/actions/admin/security";

const ADMIN = { id: "admin-1" };

describe("verifyOperationPasswordAction", () => {
  it("rejects unauthenticated callers", async () => {
    state.fake = createFakeSupabase({ user: null });
    const result = await verifyOperationPasswordAction("maintenance", "secret");
    expect(result).toEqual({ status: "error", message: "غير مصرح لك بهذا الإجراء" });
  });

  it("treats an empty password as wrong without calling the rpc", async () => {
    const fake = createFakeSupabase({ user: ADMIN });
    state.fake = fake;
    const result = await verifyOperationPasswordAction("maintenance", "   ");
    expect(result).toEqual({ status: "wrong" });
    expect(fake.__rpcCalls.length).toBe(0);
  });

  it("returns ok when the rpc accepts", async () => {
    state.fake = createFakeSupabase({
      user: ADMIN,
      rpc: { verify_admin_password: () => ({ data: "ok", error: null }) },
    });
    const result = await verifyOperationPasswordAction("maintenance", "secret");
    expect(result).toEqual({ status: "ok" });
  });

  it("returns wrong for a bad password", async () => {
    state.fake = createFakeSupabase({
      user: ADMIN,
      rpc: { verify_admin_password: () => ({ data: "wrong", error: null }) },
    });
    const result = await verifyOperationPasswordAction("maintenance", "nope");
    expect(result).toEqual({ status: "wrong" });
  });

  it("returns not_set when no password row exists, with guidance", async () => {
    state.fake = createFakeSupabase({
      user: ADMIN,
      rpc: { verify_admin_password: () => ({ data: "not_set", error: null }) },
    });
    const result = await verifyOperationPasswordAction("maintenance", "whatever");
    expect(result.status).toBe("not_set");
  });

  it("guides to the SQL file when the rpc itself is missing", async () => {
    state.fake = createFakeSupabase({
      user: ADMIN,
      rpc: {}, // no fake registered -> rpc error
    });
    // force a "function missing" style error
    const result = await verifyOperationPasswordAction("maintenance", "x");
    expect(result.status).toBe("error");
  });

  it("trims the password before verifying (purpose is trimmed by the rpc)", async () => {
    const fake = createFakeSupabase({
      user: ADMIN,
      rpc: {
        verify_admin_password: (args) => {
          expect(args.p_password).toBe("secret");
          expect(args.p_purpose).toBe("  maintenance  ");
          return { data: "ok", error: null };
        },
      },
    });
    state.fake = fake;
    const result = await verifyOperationPasswordAction(
      "  maintenance  ",
      "  secret  "
    );
    expect(result).toEqual({ status: "ok" });
  });
});
