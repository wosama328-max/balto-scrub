import { describe, expect, it, vi } from "vitest";
import { createFakeSupabase, mockNextServerModules } from "./helpers/fake-supabase";

const state = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => state.fake,
}));
mockNextServerModules();

import { saveSettingsAction } from "@/actions/admin/settings";
import { DEFAULT_HOME_SECTIONS } from "@/lib/settings-shared";

const ADMIN = { id: "admin-1" };

function makeForm(overrides: Record<string, string> = {}): FormData {
  const values: Record<string, string> = {
    maintenanceMode: "false",
    maintenanceMessage: "المتجر يعمل بشكل طبيعي",
    shippingNote: "شحن لكل محافظات مصر",
    bannerImagesCurrent: "[]",
    homeSections: JSON.stringify(DEFAULT_HOME_SECTIONS),
    homeCategoriesCount: "all",
    offersEnabled: "true",
    metaPixelId: "",
    shippingMode: "governorates",
    shippingFee: "75",
    freeShippingThreshold: "0",
    governorateFees: JSON.stringify({
      القاهرة: 30,
      أسوان: "120",
      الجيزة: -5,
      سيئة: "bad",
    }),
    ...overrides,
  };
  const fd = new FormData();
  for (const [key, value] of Object.entries(values)) fd.set(key, value);
  return fd;
}

function upsertedRows(calls: unknown[]): Record<string, unknown>[] {
  const upsert = calls.find(
    (c) => (c as { op?: string }).op === "upsert"
  ) as { payload?: Record<string, unknown>[] } | undefined;
  return upsert?.payload ?? [];
}

describe("saveSettingsAction — shipping settings", () => {
  it("requires an admin session", async () => {
    state.fake = createFakeSupabase({ user: null });
    const result = await saveSettingsAction({ status: "idle" }, makeForm());
    expect(result.status).toBe("error");
  });

  it("persists normalized shipping keys", async () => {
    const calls: unknown[] = [];
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: { settings: { data: [], error: null } },
      onCall: (call) => calls.push(call),
    });
    const result = await saveSettingsAction({ status: "idle" }, makeForm());
    expect(result.status).toBe("success");

    const rows = upsertedRows(calls);
    const byKey = Object.fromEntries(rows.map((row) => [row.key, row.value]));
    expect(byKey.shipping_mode).toBe("governorates");
    expect(byKey.shipping_fee).toBe(75);
    expect(byKey.free_shipping_threshold).toBe(0);
    expect(byKey.governorate_fees).toEqual({ القاهرة: 30, أسوان: 120 });
  });

  it("rejects negative shipping fees with a field error", async () => {
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: { settings: { data: [], error: null } },
    });
    const result = await saveSettingsAction(
      { status: "idle" },
      makeForm({ shippingFee: "-5" })
    );
    expect(result.status).toBe("error");
    expect(result.fieldErrors?.shippingFee).toBeTruthy();
  });

  it("persists per-banner links from bannerImagesCurrent", async () => {
    const calls: unknown[] = [];
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: { settings: { data: [], error: null } },
      onCall: (call) => calls.push(call),
    });
    const slides = [
      { image: "https://x.test/a.jpg", link: "/products/foo" },
      { image: "https://x.test/b.jpg", link: "https://example.com/sale" },
      { image: "https://x.test/c.jpg", link: null },
    ];
    const result = await saveSettingsAction(
      { status: "idle" },
      makeForm({ bannerImagesCurrent: JSON.stringify(slides) })
    );
    expect(result.status).toBe("success");
    expect(result.bannerImages).toEqual(slides);
    const byKey = Object.fromEntries(
      upsertedRows(calls).map((row) => [row.key, row.value])
    );
    expect(byKey.banner_images).toEqual(slides);
  });

  it("rejects an unsafe banner link with a field error", async () => {
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: { settings: { data: [], error: null } },
    });
    const result = await saveSettingsAction(
      { status: "idle" },
      makeForm({
        bannerImagesCurrent: JSON.stringify([
          { image: "https://x.test/a.jpg", link: "javascript:alert(1)" },
        ]),
      })
    );
    expect(result.status).toBe("error");
    expect(result.fieldErrors?.bannerImages).toBeTruthy();
  });

  it("persists custom supplier platforms", async () => {
    const calls: unknown[] = [];
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: { settings: { data: [], error: null } },
      onCall: (call) => calls.push(call),
    });
    const platforms = [
      { value: "tajer", label: "تاجر" },
      { value: "noon", label: "نون" },
    ];
    const result = await saveSettingsAction(
      { status: "idle" },
      makeForm({ productPlatforms: JSON.stringify(platforms) })
    );
    expect(result.status).toBe("success");
    const byKey = Object.fromEntries(
      upsertedRows(calls).map((row) => [row.key, row.value])
    );
    expect(byKey.product_platforms).toEqual(platforms);
  });

  it("rejects an empty duplicate supplier platform list", async () => {
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: { settings: { data: [], error: null } },
    });
    const empty = await saveSettingsAction(
      { status: "idle" },
      makeForm({ productPlatforms: "[]" })
    );
    expect(empty.status).toBe("error");
    expect(empty.fieldErrors?.productPlatforms).toBeTruthy();

    const duplicate = await saveSettingsAction(
      { status: "idle" },
      makeForm({
        productPlatforms: JSON.stringify([
          { value: "noon", label: "نون" },
          { value: "noon", label: "نون 2" },
        ]),
      })
    );
    expect(duplicate.status).toBe("error");
    expect(duplicate.fieldErrors?.productPlatforms).toBeTruthy();
  });

  it("defaults omitted shipping fields to the flat 50/1000 config", async () => {
    const calls: unknown[] = [];
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: { settings: { data: [], error: null } },
      onCall: (call) => calls.push(call),
    });
    const result = await saveSettingsAction(
      { status: "idle" },
      makeForm({
        shippingMode: "flat",
        shippingFee: "50",
        freeShippingThreshold: "1000",
        governorateFees: "{}",
      })
    );
    expect(result.status).toBe("success");
    const byKey = Object.fromEntries(
      upsertedRows(calls).map((row) => [row.key, row.value])
    );
    expect(byKey.shipping_mode).toBe("flat");
    expect(byKey.shipping_fee).toBe(50);
    expect(byKey.free_shipping_threshold).toBe(1000);
    expect(byKey.governorate_fees).toEqual({});
  });
});
