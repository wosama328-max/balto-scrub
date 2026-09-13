import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase, mockNextServerModules } from "./helpers/fake-supabase";
import { clearRateLimits } from "@/lib/rate-limit";

const state = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => state.fake,
}));
mockNextServerModules();

import { saveCategoryAction } from "@/actions/admin/categories";

const ADMIN = { id: "admin-1" };

function makeForm(fields: Record<string, string | File>): FormData {
  const fd = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    fd.set(key, value);
  }
  return fd;
}

const OLD_IMAGE_URL =
  "https://x.supabase.co/storage/v1/object/public/product-images/categories/old.jpg";

beforeEach(() => {
  clearRateLimits();
  vi.stubGlobal("crypto", globalThis.crypto);
});

describe("saveCategoryAction", () => {
  it("rejects unauthenticated callers", async () => {
    state.fake = createFakeSupabase({ user: null });
    const result = await saveCategoryAction(
      { status: "idle" },
      makeForm({ name: "بالطو", slug: "balto" })
    );
    expect(result.status).toBe("error");
    expect(result.message).toContain("غير مصرح");
  });

  it("validates required fields", async () => {
    state.fake = createFakeSupabase({ user: ADMIN });
    const result = await saveCategoryAction(
      { status: "idle" },
      makeForm({ name: "", slug: "" })
    );
    expect(result.status).toBe("error");
    expect(result.fieldErrors?.name).toBeTruthy();
    expect(result.fieldErrors?.slug).toBeTruthy();
  });

  it("rejects duplicate slugs", async () => {
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: { "categories:select": { data: { id: "other" }, error: null } },
    });
    const result = await saveCategoryAction(
      { status: "idle" },
      makeForm({ name: "بالطو", slug: "balto" })
    );
    expect(result.fieldErrors?.slug).toContain("مستخدم بالفعل");
  });

  it("inserts a new category at the end of the order", async () => {
    const calls: unknown[] = [];
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: {
        "categories:select": { data: null, error: null },
        "categories:insert": { data: null, error: null },
      },
      onCall: (call) => calls.push(call),
    });

    const result = await saveCategoryAction(
      { status: "idle" },
      makeForm({ name: "بالطو", slug: "balto", description: "  " })
    );
    expect(result.status).toBe("success");

    const insert = calls.find(
      (c) => (c as { op: string }).op === "insert"
    ) as { payload?: Record<string, unknown> } | undefined;
    expect(insert?.payload?.name).toBe("بالطو");
    expect(insert?.payload?.slug).toBe("balto");
    // empty description is stored as SQL NULL
    expect(insert?.payload?.description).toBeNull();
    // no image -> image_url stays NULL
    expect(insert?.payload?.image_url).toBeNull();
    expect(typeof insert?.payload?.sort_order).toBe("number");
  });

  it("uploads the card image and links its public URL", async () => {
    const calls: unknown[] = [];
    const fake = createFakeSupabase({
      user: ADMIN,
      tables: {
        "categories:select": { data: null, error: null },
        "categories:insert": { data: null, error: null },
      },
      onCall: (call) => calls.push(call),
    });
    state.fake = fake;

    const file = new File([new Uint8Array([1, 2, 3])], "card.png", {
      type: "image/png",
    });
    const result = await saveCategoryAction(
      { status: "idle" },
      makeForm({ name: "اسكراب", slug: "scrub", imageFile: file })
    );
    expect(result.status).toBe("success");
    expect(fake.__storageCalls.upload).toHaveLength(1);
    expect(fake.__storageCalls.upload[0]).toMatch(/^categories\/.+\.png$/);

    const insert = calls.find(
      (c) => (c as { op: string }).op === "insert"
    ) as { payload?: Record<string, unknown> } | undefined;
    expect(String(insert?.payload?.image_url)).toContain(
      "https://storage.test/object/public/bucket/categories/"
    );
  });

  it("removes the replaced image from storage", async () => {
    const fake = createFakeSupabase({
      user: ADMIN,
      tables: {
        "categories:select": { data: null, error: null },
        "categories:insert": { data: null, error: null },
      },
    });
    state.fake = fake;

    const file = new File([new Uint8Array([1])], "new.jpg", { type: "image/jpeg" });
    const result = await saveCategoryAction(
      { status: "idle" },
      makeForm({
        name: "اسكراب",
        slug: "scrub",
        imageFile: file,
        imageCurrent: OLD_IMAGE_URL,
      })
    );
    expect(result.status).toBe("success");
    expect(fake.__storageCalls.remove).toContainEqual(["categories/old.jpg"]);
  });

  it("rejects unsupported image types without uploading", async () => {
    const fake = createFakeSupabase({ user: ADMIN });
    state.fake = fake;

    const file = new File([new Uint8Array([1])], "anim.gif", { type: "image/gif" });
    const result = await saveCategoryAction(
      { status: "idle" },
      makeForm({ name: "اسكراب", slug: "scrub", imageFile: file })
    );
    expect(result.status).toBe("error");
    expect(result.message).toContain("صيغة صورة التصنيف");
    expect(fake.__storageCalls.upload).toHaveLength(0);
  });

  it("cleans up the uploaded file when the db save fails", async () => {
    const fake = createFakeSupabase({
      user: ADMIN,
      tables: {
        "categories:select": { data: null, error: null },
        "categories:insert": {
          data: null,
          error: { message: "db down", code: "XX000" },
        },
      },
    });
    state.fake = fake;

    const file = new File([new Uint8Array([1])], "card.webp", { type: "image/webp" });
    const result = await saveCategoryAction(
      { status: "idle" },
      makeForm({ name: "اسكراب", slug: "scrub", imageFile: file })
    );
    expect(result.status).toBe("error");
    const [uploaded] = fake.__storageCalls.upload;
    expect(fake.__storageCalls.remove).toContainEqual([uploaded]);
  });
});
