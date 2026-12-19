import { describe, expect, it, vi } from "vitest";
import { createFakeSupabase } from "./helpers/fake-supabase";

const state = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => state.fake,
}));

import { getStoreSettings } from "@/lib/db/settings";

async function read(rows: unknown[] | { data: null; error: { message: string } }) {
  state.fake = createFakeSupabase({
    tables: {
      settings:
        Array.isArray(rows) || rows === null
          ? { data: rows as unknown[], error: null }
          : rows,
    },
  });
  return getStoreSettings();
}

describe("getStoreSettings", () => {
  it("returns defaults when the table is empty", async () => {
    const settings = await read([]);
    expect(settings.maintenanceMode).toBe(false);
    expect(settings.maintenanceMessage).toContain("تحديث المتجر");
    expect(settings.homeSections.map((s) => s.id)[0]).toBe("hero");
    expect(settings.homeSections.map((s) => s.id)).toContain("best_sellers");
    expect(settings.homeSections.map((s) => s.id)).toContain("deals");
    expect(settings.homeSections).toHaveLength(9);
    expect(settings.bannerImages.length).toBeGreaterThan(0);
    expect(settings.offersEnabled).toBe(true);
    expect(settings.offersImage).toBeNull();
    expect(settings.homeCategoriesCount).toBe("all");
  });

  it("fails open with defaults when the table is unreachable", async () => {
    const settings = await read({ data: null, error: { message: "db down" } });
    expect(settings.maintenanceMode).toBe(false);
    expect(settings.shippingNote).toContain("شحن");
  });

  it("reads stored values and treats empty strings as unset", async () => {
    const settings = await read([
      { key: "maintenance_mode", value: true },
      { key: "maintenance_message", value: "رجعة قريب" },
      { key: "store_phone", value: "01012345678" },
      { key: "whatsapp", value: "" }, // empty string = unset
      { key: "banner_images", value: ["https://x.test/b1.jpg", "", 42, "https://x.test/b2.jpg"] },
      { key: "home_categories_count", value: 8 },
      { key: "offers_enabled", value: false },
      { key: "offers_image", value: "https://x.supabase.co/storage/v1/object/public/product-images/settings/offers/b.jpg" },
    ]);
    expect(settings.maintenanceMode).toBe(true);
    expect(settings.maintenanceMessage).toBe("رجعة قريب");
    expect(settings.storePhone).toBe("01012345678");
    expect(settings.whatsapp).toBeNull();
    expect(settings.bannerImages).toEqual([
      { image: "https://x.test/b1.jpg", link: null },
      { image: "https://x.test/b2.jpg", link: null },
    ]);
    expect(settings.homeCategoriesCount).toBe(8);
    expect(settings.offersEnabled).toBe(false);
    expect(settings.offersImage).toContain("settings/offers/b.jpg");
  });

  it("ignores non-boolean and invalid values for typed fields", async () => {
    const settings = await read([
      { key: "maintenance_mode", value: "yes" }, // not a boolean -> default
      { key: "home_categories_count", value: "all" }, // valid
      { key: "home_categories_count_x", value: -5 },
    ]);
    expect(settings.maintenanceMode).toBe(false);
    expect(settings.homeCategoriesCount).toBe("all");
  });

  it("caps home_categories_count to valid positive integers", async () => {
    const settings = await read([
      { key: "home_categories_count", value: 3.5 },
    ]);
    expect(settings.homeCategoriesCount).toBe("all");
  });

  it("keeps the stored section order and inserts new section ids at their default spot", async () => {
    const settings = await read([
      {
        key: "home_sections",
        value: [
          { id: "best_sellers", enabled: true },
          { id: "hero", enabled: false },
        ],
      },
    ]);
    expect(settings.homeSections.map((s) => s.id)).toEqual([
      "best_sellers",
      "category_showcase",
      "new_arrivals",
      "why_us",
      "faq",
      "cta",
      "hero",
      "categories",
      "deals",
    ]);
    expect(settings.homeSections.find((s) => s.id === "hero")?.enabled).toBe(false);
    // inserted sections default to enabled
    expect(settings.homeSections.find((s) => s.id === "cta")?.enabled).toBe(true);
    expect(settings.homeSections.find((s) => s.id === "deals")?.enabled).toBe(true);
  });

  it("upgrades a stored six-section list into the full default order", async () => {
    const settings = await read([
      {
        key: "home_sections",
        value: [
          { id: "hero", enabled: true },
          { id: "categories", enabled: true },
          { id: "best_sellers", enabled: true },
          { id: "new_arrivals", enabled: true },
          { id: "why_us", enabled: true },
          { id: "cta", enabled: true },
        ],
      },
    ]);
    expect(settings.homeSections.map((s) => s.id)).toEqual([
      "hero",
      "categories",
      "deals",
      "best_sellers",
      "category_showcase",
      "new_arrivals",
      "why_us",
      "faq",
      "cta",
    ]);
  });

  it("honors an explicitly empty banner_images array (hides the banner)", async () => {
    const settings = await read([{ key: "banner_images", value: [] }]);
    expect(settings.bannerImages).toEqual([]);
  });

  it("reads banner slides with links and sanitizes unsafe links", async () => {
    const settings = await read([
      {
        key: "banner_images",
        value: [
          { image: "https://x.test/a.jpg", link: "/products/foo" },
          { image: "https://x.test/b.jpg", link: "https://example.com/sale" },
          { image: "https://x.test/c.jpg", link: "javascript:alert(1)" },
          { image: "https://x.test/d.jpg", link: "//evil.test" },
          { image: "https://x.test/e.jpg" },
        ],
      },
    ]);
    expect(settings.bannerImages).toEqual([
      { image: "https://x.test/a.jpg", link: "/products/foo" },
      { image: "https://x.test/b.jpg", link: "https://example.com/sale" },
      { image: "https://x.test/c.jpg", link: null },
      { image: "https://x.test/d.jpg", link: null },
      { image: "https://x.test/e.jpg", link: null },
    ]);
  });

  it("discards corrupt home section rows", async () => {
    const settings = await read([
      {
        key: "home_sections",
        value: [
          { id: "not-a-section", enabled: true },
          { id: "hero", enabled: "yes" },
          "junk",
        ],
      },
    ]);
    expect(settings.homeSections).toHaveLength(9);
    expect(settings.homeSections.every((s) => s.enabled === true)).toBe(true);
  });

  it("defaults shipping settings when no shipping keys are stored", async () => {
    const settings = await read([]);
    expect(settings.shipping).toEqual({
      mode: "flat",
      flatFee: 50,
      freeShippingThreshold: 1000,
      governorateFees: {},
    });
  });

  it("reads stored shipping settings and sanitizes invalid values", async () => {
    const settings = await read([
      { key: "shipping_mode", value: "governorates" },
      { key: "shipping_fee", value: 75 },
      { key: "free_shipping_threshold", value: 0 },
      {
        key: "governorate_fees",
        value: { القاهرة: 30, أسوان: "120", الجيزة: -5, سيئة: "x" },
      },
    ]);
    expect(settings.shipping).toEqual({
      mode: "governorates",
      flatFee: 75,
      freeShippingThreshold: 0,
      governorateFees: { القاهرة: 30, أسوان: 120 },
    });
  });

  it("falls back on invalid shipping mode and negative fees", async () => {
    const settings = await read([
      { key: "shipping_mode", value: "teleport" },
      { key: "shipping_fee", value: -50 },
      { key: "free_shipping_threshold", value: "abc" },
      { key: "governorate_fees", value: "not-an-object" },
    ]);
    expect(settings.shipping).toEqual({
      mode: "flat",
      flatFee: 50,
      freeShippingThreshold: 1000,
      governorateFees: {},
    });
  });

  it("caps the free-shipping threshold at the maximum allowed value", async () => {
    const settings = await read([
      { key: "free_shipping_threshold", value: 5_000_000 },
    ]);
    expect(settings.shipping.freeShippingThreshold).toBe(1_000_000);
  });

  it("reads a valid Meta Pixel ID and ignores invalid ones", async () => {
    const valid = await read([
      { key: "meta_pixel_id", value: "123456789012345" },
    ]);
    expect(valid.metaPixelId).toBe("123456789012345");

    const invalid = await read([{ key: "meta_pixel_id", value: "not-a-pixel" }]);
    expect(invalid.metaPixelId).toBeNull();

    const tooShort = await read([{ key: "meta_pixel_id", value: "12345" }]);
    expect(tooShort.metaPixelId).toBeNull();
  });

  it("reads custom supplier platforms and falls back to defaults", async () => {
    const defaults = await read([]);
    expect(defaults.productPlatforms).toEqual([
      { value: "tajer", label: "تاجر" },
      { value: "safqa", label: "صفقة" },
    ]);

    const custom = await read([
      {
        key: "product_platforms",
        value: [
          { value: "Tajer", label: "تاجر" },
          { value: "noon", label: "نون" },
          { value: "noon", label: "مكرر" },
          { value: "bad value!", label: "سيئة" },
        ],
      },
    ]);
    expect(custom.productPlatforms).toEqual([
      { value: "tajer", label: "تاجر" },
      { value: "noon", label: "نون" },
    ]);

    const invalid = await read([
      { key: "product_platforms", value: "not-an-array" },
    ]);
    expect(invalid.productPlatforms).toHaveLength(2);
  });
});
