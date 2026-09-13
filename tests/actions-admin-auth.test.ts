import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase, mockNextServerModules } from "./helpers/fake-supabase";
import { clearRateLimits } from "@/lib/rate-limit";

const state = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => state.fake,
}));
mockNextServerModules();

import {
  adminLoginAction,
  adminLogoutAction,
} from "@/actions/admin/auth";

function makeForm(email: string, password: string): FormData {
  const fd = new FormData();
  fd.set("email", email);
  fd.set("password", password);
  return fd;
}

beforeEach(() => {
  clearRateLimits();
  state.fake = createFakeSupabase();
});

describe("adminLoginAction", () => {
  it("requires both email and password", async () => {
    const result = await adminLoginAction({ error: undefined }, makeForm("", ""));
    expect(result.error).toContain("يرجى إدخال");
  });

  it("returns a generic error for wrong credentials (never reveals existence)", async () => {
    state.fake = createFakeSupabase({ signInError: { message: "invalid credentials" } });
    const result = await adminLoginAction(
      { error: undefined },
      makeForm("admin@test.com", "wrong")
    );
    expect(result.error).toBe("بيانات تسجيل الدخول غير صحيحة");
    expect(result.error).not.toContain("موجود");
  });

  it("redirects to /admin on success", async () => {
    await expect(
      adminLoginAction({ error: undefined }, makeForm("admin@test.com", "correct"))
    ).rejects.toThrow(/NEXT_REDIRECT/);
  });

  it("normalizes the email (trims + lowercases)", async () => {
    const capturedBox: { value: { email: string; password: string } | null } = {
      value: null,
    };
    state.fake = {
      ...createFakeSupabase(),
      auth: {
        ...createFakeSupabase().auth,
        signInWithPassword: async (creds: { email: string; password: string }) => {
          capturedBox.value = creds;
          return { data: { user: { id: "u1" } }, error: null };
        },
      },
    };
    await adminLoginAction(
      { error: undefined },
      makeForm("  Admin@Test.COM  ", "pw")
    ).catch(() => {});
    expect(capturedBox.value?.email).toBe("admin@test.com");
  });
});

describe("adminLogoutAction", () => {
  it("signs out and redirects to the login page", async () => {
    let signedOut = false;
    state.fake = {
      ...createFakeSupabase(),
      auth: {
        ...createFakeSupabase().auth,
        signOut: async () => {
          signedOut = true;
          return { error: null };
        },
      },
    };
    await expect(adminLogoutAction()).rejects.toThrow(/NEXT_REDIRECT/);
    expect(signedOut).toBe(true);
  });
});
