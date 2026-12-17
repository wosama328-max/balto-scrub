import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase, mockNextServerModules } from "./helpers/fake-supabase";
import { clearRateLimits } from "@/lib/rate-limit";

const state = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => state.fake,
}));
mockNextServerModules();

import {
  addProductVideoAction,
  deleteProductVideoAction,
  prepareProductVideoUploadAction,
} from "@/actions/admin/products";

const ADMIN = { id: "admin-1" };
const PRODUCT_ID = "11111111-1111-1111-1111-111111111111";
const VIDEO_ID = "22222222-2222-2222-2222-222222222222";
const STORAGE_PATH = `videos/${PRODUCT_ID}/1700000000000-abc.mp4`;

beforeEach(() => clearRateLimits());

describe("prepareProductVideoUploadAction", () => {
  it("requires an admin session", async () => {
    state.fake = createFakeSupabase({ user: null });
    const result = await prepareProductVideoUploadAction(PRODUCT_ID, "video/mp4");
    expect(result.ok).toBe(false);
  });

  it("rejects invalid product ids and unsupported formats", async () => {
    state.fake = createFakeSupabase({ user: ADMIN });

    const badId = await prepareProductVideoUploadAction("not-a-uuid", "video/mp4");
    expect(badId.ok).toBe(false);

    const badType = await prepareProductVideoUploadAction(
      PRODUCT_ID,
      "video/quicktime"
    );
    expect(badType.ok).toBe(false);
  });

  it("rejects unknown products", async () => {
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: { "products:select": { data: null, error: null } },
    });
    const result = await prepareProductVideoUploadAction(PRODUCT_ID, "video/mp4");
    expect(result.ok).toBe(false);
  });

  it("issues a signed upload ticket for a product video (.mp4 / .webm)", async () => {
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: {
        "products:select": { data: { id: PRODUCT_ID }, error: null },
        "product_videos:select": { data: [], error: null },
      },
    });

    const mp4 = await prepareProductVideoUploadAction(PRODUCT_ID, "video/mp4");
    expect(mp4).toMatchObject({ ok: true, token: "signed-token" });
    if (mp4.ok) {
      expect(mp4.path).toMatch(
        new RegExp(`^videos/${PRODUCT_ID}/[0-9a-z-]+\\.mp4$`)
      );
    }

    const webm = await prepareProductVideoUploadAction(
      PRODUCT_ID,
      "video/webm"
    );
    expect(webm.ok).toBe(true);
    if (webm.ok) expect(webm.path.endsWith(".webm")).toBe(true);
  });

  it("refuses when the product already has the maximum videos", async () => {
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: {
        "products:select": { data: { id: PRODUCT_ID }, error: null },
        "product_videos:select": {
          data: [{ id: "1" }, { id: "2" }, { id: "3" }],
          error: null,
        },
      },
    });

    const result = await prepareProductVideoUploadAction(PRODUCT_ID, "video/mp4");
    expect(result.ok).toBe(false);
    expect(
      (state.fake as { __storageCalls: { sign: string[] } }).__storageCalls.sign
    ).toHaveLength(0);
  });
});

describe("addProductVideoAction", () => {
  it("requires an admin session", async () => {
    state.fake = createFakeSupabase({ user: null });
    const result = await addProductVideoAction({
      productId: PRODUCT_ID,
      storagePath: STORAGE_PATH,
    });
    expect(result.ok).toBe(false);
  });

  it("rejects paths outside the product video folder", async () => {
    state.fake = createFakeSupabase({ user: ADMIN });
    const otherProduct = "33333333-3333-3333-3333-333333333333";
    const result = await addProductVideoAction({
      productId: PRODUCT_ID,
      storagePath: `videos/${otherProduct}/1700000000000-abc.mp4`,
    });
    expect(result.ok).toBe(false);

    const external = await addProductVideoAction({
      productId: PRODUCT_ID,
      storagePath: "https://evil.example/video.mp4",
    });
    expect(external.ok).toBe(false);
  });

  it("inserts the video row after the existing ones", async () => {
    const calls: { table: string; op: string; payload?: unknown }[] = [];
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: {
        "product_videos:select": {
          data: [{ id: VIDEO_ID, sort_order: 2 }],
          error: null,
        },
        "product_videos:insert": { data: null, error: null },
      },
      onCall: (call) => calls.push(call),
    });

    const result = await addProductVideoAction({
      productId: PRODUCT_ID,
      storagePath: STORAGE_PATH,
      title: "  استعراض المنتج  ",
    });
    expect(result.ok).toBe(true);

    const insert = calls.find(
      (call) => call.table === "product_videos" && call.op === "insert"
    );
    expect(insert?.payload).toEqual({
      product_id: PRODUCT_ID,
      storage_path: STORAGE_PATH,
      title: "استعراض المنتج",
      sort_order: 3,
    });
  });

  it("enforces the per-product video limit and removes the uploaded file", async () => {
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: {
        "product_videos:select": {
          data: [{ id: "1" }, { id: "2" }, { id: "3" }],
          error: null,
        },
      },
    });

    const result = await addProductVideoAction({
      productId: PRODUCT_ID,
      storagePath: STORAGE_PATH,
    });
    expect(result.ok).toBe(false);
    expect(
      (state.fake as { __storageCalls: { remove: string[][] } }).__storageCalls
        .remove
    ).toContainEqual([STORAGE_PATH]);
  });

  it("cleans up the uploaded file when the insert fails", async () => {
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: {
        "product_videos:select": { data: [], error: null },
        "product_videos:insert": {
          data: null,
          error: { message: "boom" },
        },
      },
    });

    const result = await addProductVideoAction({
      productId: PRODUCT_ID,
      storagePath: STORAGE_PATH,
    });
    expect(result.ok).toBe(false);
    expect(
      (state.fake as { __storageCalls: { remove: string[][] } }).__storageCalls
        .remove
    ).toContainEqual([STORAGE_PATH]);
  });
});

describe("deleteProductVideoAction", () => {
  it("requires an admin session", async () => {
    state.fake = createFakeSupabase({ user: null });
    const result = await deleteProductVideoAction(VIDEO_ID);
    expect(result.ok).toBe(false);
  });

  it("removes the storage object and database row", async () => {
    const calls: { table: string; op: string }[] = [];
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: {
        "product_videos:select": {
          data: {
            id: VIDEO_ID,
            product_id: PRODUCT_ID,
            storage_path: STORAGE_PATH,
          },
          error: null,
        },
        "product_videos:delete": { data: null, error: null },
      },
      onCall: (call) => calls.push(call),
    });

    const result = await deleteProductVideoAction(VIDEO_ID);
    expect(result.ok).toBe(true);
    expect(
      (state.fake as { __storageCalls: { remove: string[][] } }).__storageCalls
        .remove
    ).toContainEqual([STORAGE_PATH]);
    expect(
      calls.some(
        (call) => call.table === "product_videos" && call.op === "delete"
      )
    ).toBe(true);
  });
});
