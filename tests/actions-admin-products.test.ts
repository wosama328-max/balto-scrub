import { describe, expect, it, vi } from "vitest";
import {
  createFakeSupabase,
  mockNextServerModules,
  type FakeCall,
} from "./helpers/fake-supabase";

const state = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => state.fake,
}));
mockNextServerModules();

import {
  saveProductAction,
  setProductImageColorAction,
} from "@/actions/admin/products";

const PRODUCT_ID = "11111111-1111-1111-1111-111111111111";
const CATEGORY_ID = "22222222-2222-2222-2222-222222222222";
const IMAGE_ID = "33333333-3333-3333-3333-333333333333";
const ADMIN = { id: "admin-1" };

function baseProductForm(overrides: Record<string, string> = {}): FormData {
  const values: Record<string, string> = {
    name: "منتج تجريبي",
    slug: "test-product",
    description: "وصف",
    categoryId: CATEGORY_ID,
    material: "",
    gender: "",
    fit: "",
    usageNote: "",
    price: "100",
    oldPrice: "",
    platform: "tajer",
    costPrice: "50",
    supplierUrl: "",
    supplierNote: "",
    isActive: "true",
    featured: "false",
    sizes: JSON.stringify([{ size: "M", stock: 5 }]),
    colors: JSON.stringify([{ name: "أحمر", hex: "#FF0000" }]),
    imageColors: "[]",
    ...overrides,
  };
  const fd = new FormData();
  for (const [key, value] of Object.entries(values)) fd.set(key, value);
  return fd;
}

describe("setProductImageColorAction", () => {
  it("requires an admin session", async () => {
    state.fake = createFakeSupabase({ user: null });
    const result = await setProductImageColorAction(IMAGE_ID, "أحمر");
    expect(result.ok).toBe(false);
  });

  it("rejects an invalid image id", async () => {
    state.fake = createFakeSupabase({ user: ADMIN });
    const result = await setProductImageColorAction("not-a-uuid", "أحمر");
    expect(result.ok).toBe(false);
  });

  it("rejects a missing image", async () => {
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: { product_images: { data: null, error: null } },
    });
    const result = await setProductImageColorAction(IMAGE_ID, "أحمر");
    expect(result.ok).toBe(false);
  });

  it("rejects a color that does not belong to the product", async () => {
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: {
        product_images: {
          data: { id: IMAGE_ID, product_id: PRODUCT_ID },
          error: null,
        },
        product_colors: { data: [{ name: "أزرق" }], error: null },
      },
    });
    const result = await setProductImageColorAction(IMAGE_ID, "أحمر");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("اللون");
  });

  it("stores the canonical product color name", async () => {
    const calls: FakeCall[] = [];
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: {
        product_images: {
          data: { id: IMAGE_ID, product_id: PRODUCT_ID },
          error: null,
        },
        product_colors: { data: [{ name: "أحمر" }], error: null },
      },
      onCall: (call) => calls.push(call),
    });
    const result = await setProductImageColorAction(IMAGE_ID, "  أحمر  ");
    expect(result.ok).toBe(true);
    const update = calls.find(
      (c) => c.table === "product_images" && c.op === "update"
    );
    expect(update?.payload).toEqual({ color: "أحمر" });
    expect(update?.filters).toContainEqual({
      col: "id",
      op: "eq",
      value: IMAGE_ID,
    });
  });

  it("clears the color link when null is passed", async () => {
    const calls: FakeCall[] = [];
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: {
        product_images: {
          data: { id: IMAGE_ID, product_id: PRODUCT_ID },
          error: null,
        },
      },
      onCall: (call) => calls.push(call),
    });
    const result = await setProductImageColorAction(IMAGE_ID, null);
    expect(result.ok).toBe(true);
    const update = calls.find(
      (c) => c.table === "product_images" && c.op === "update"
    );
    expect(update?.payload).toEqual({ color: null });
  });
});

describe("saveProductAction — image colors", () => {
  it("rejects a platform that is not configured in settings", async () => {
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: {
        settings: {
          data: [
            {
              key: "product_platforms",
              value: [{ value: "tajer", label: "تاجر" }],
            },
          ],
          error: null,
        },
        products: { data: null, error: null },
      },
    });
    const result = await saveProductAction(
      { status: "idle" },
      baseProductForm({ platform: "amazon" })
    );
    expect(result.status).toBe("error");
    expect(result.fieldErrors?.platform).toBeTruthy();
  });

  it("accepts an admin-configured custom platform", async () => {
    const fd = baseProductForm({ platform: "noon" });
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: {
        settings: {
          data: [
            {
              key: "product_platforms",
              value: [
                { value: "tajer", label: "تاجر" },
                { value: "noon", label: "نون" },
              ],
            },
          ],
          error: null,
        },
        products: { data: null, error: null },
        "products:insert": { data: { id: PRODUCT_ID }, error: null },
        product_images: { data: [], error: null },
        product_sourcing: { data: null, error: null },
        product_sizes: { data: null, error: null },
        product_colors: { data: null, error: null },
      },
    });

    let redirectMessage = "";
    try {
      await saveProductAction({ status: "idle" }, fd);
    } catch (err) {
      redirectMessage = err instanceof Error ? err.message : String(err);
    }
    expect(redirectMessage).toContain(
      `/admin/products/${PRODUCT_ID}/edit?saved=1`
    );
  });

  it("links uploaded images to valid colors and ignores unknown colors", async () => {
    const calls: FakeCall[] = [];
    const file1 = new File([new Uint8Array([1])], "a.jpg", {
      type: "image/jpeg",
    });
    const file2 = new File([new Uint8Array([2])], "b.jpg", {
      type: "image/jpeg",
    });
    const fd = baseProductForm({
      imageColors: JSON.stringify([" أحمر ", "أزرق"]),
    });
    fd.append("images", file1);
    fd.append("images", file2);

    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: {
        products: { data: null, error: null },
        "products:insert": { data: { id: PRODUCT_ID }, error: null },
        "product_images:select": { data: [{ sort_order: 4 }], error: null },
        "product_images:insert": { data: null, error: null },
        product_sourcing: { data: null, error: null },
        product_sizes: { data: null, error: null },
        product_colors: { data: null, error: null },
      },
      onCall: (call) => calls.push(call),
    });

    let redirectMessage = "";
    try {
      await saveProductAction({ status: "idle" }, fd);
    } catch (err) {
      redirectMessage = err instanceof Error ? err.message : String(err);
    }
    expect(redirectMessage).toContain(
      `/admin/products/${PRODUCT_ID}/edit?saved=1`
    );

    const inserts = calls
      .filter((c) => c.table === "product_images" && c.op === "insert")
      .map((c) => c.payload as Record<string, unknown>);
    expect(inserts).toHaveLength(2);
    expect(inserts[0]).toMatchObject({
      product_id: PRODUCT_ID,
      alt: "منتج تجريبي",
      color: "أحمر",
      sort_order: 5,
    });
    expect(inserts[1]).toMatchObject({
      product_id: PRODUCT_ID,
      alt: "منتج تجريبي",
      color: null,
      sort_order: 6,
    });
  });

  it("saves the per-product free-shipping flag", async () => {
    const calls: FakeCall[] = [];
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: {
        products: { data: null, error: null },
        "products:insert": { data: { id: PRODUCT_ID }, error: null },
        product_sourcing: { data: null, error: null },
        product_sizes: { data: null, error: null },
        product_colors: { data: null, error: null },
      },
      onCall: (call) => calls.push(call),
    });

    try {
      await saveProductAction(
        { status: "idle" },
        baseProductForm({ freeShipping: "true" })
      );
    } catch {
      // redirect() throws in Next.js
    }

    const insert = calls.find(
      (call) => call.table === "products" && call.op === "insert"
    );
    expect(insert?.payload).toMatchObject({ free_shipping: true });
  });

  const PARTNER_ID = "44444444-4444-4444-4444-444444444444";

  function partnerAwareFake(
    partner: { id: string; price: number } | null,
    calls: FakeCall[]
  ) {
    const base = createFakeSupabase({
      user: ADMIN,
      tables: {
        settings: {
          data: [
            {
              key: "product_platforms",
              value: [{ value: "tajer", label: "تاجر" }],
            },
          ],
          error: null,
        },
        products: { data: null, error: null },
        "products:insert": { data: { id: PRODUCT_ID }, error: null },
        product_sourcing: { data: null, error: null },
        product_sizes: { data: null, error: null },
        product_colors: { data: null, error: null },
      },
      onCall: (call) => calls.push(call),
    });

    type ThenableResult = {
      eq: () => ThenableResult;
      maybeSingle: () => ThenableResult;
      then: (
        onFulfilled?: (value: { data: unknown; error: null }) => unknown,
        onRejected?: (reason: unknown) => unknown
      ) => Promise<unknown>;
    };

    return {
      ...base,
      from(table: string) {
        if (table !== "products") return base.from(table);
        return {
          select(select?: string) {
            if (select === "id, price") {
              const chain: ThenableResult = {
                eq: () => chain,
                maybeSingle: () => chain,
                then: (onFulfilled, onRejected) =>
                  Promise.resolve({ data: partner, error: null }).then(
                    onFulfilled,
                    onRejected
                  ),
              };
              return chain;
            }
            return base.from(table).select(select);
          },
          insert: (payload: unknown) => base.from(table).insert(payload),
          update: (payload: unknown) => base.from(table).update(payload),
        };
      },
    };
  }

  it("saves quantity tiers and complementary bundle fields", async () => {
    const calls: FakeCall[] = [];
    state.fake = partnerAwareFake({ id: PARTNER_ID, price: 200 }, calls);

    let redirectMessage = "";
    try {
      await saveProductAction(
        { status: "idle" },
        baseProductForm({
          price: "100",
          quantityTiers: JSON.stringify([
            { quantity: 2, totalPrice: 160 },
            { quantity: 3, totalPrice: 240 },
          ]),
          bundleProductId: PARTNER_ID,
          bundlePrice: "250",
        })
      );
    } catch (err) {
      redirectMessage = err instanceof Error ? err.message : String(err);
    }
    expect(redirectMessage).toContain(
      `/admin/products/${PRODUCT_ID}/edit?saved=1`
    );

    const insert = calls.find(
      (call) => call.table === "products" && call.op === "insert"
    );
    expect(insert?.payload).toMatchObject({
      quantity_tiers: [
        { quantity: 2, totalPrice: 160 },
        { quantity: 3, totalPrice: 240 },
      ],
      bundle_product_id: PARTNER_ID,
      bundle_price: 250,
    });
  });

  it("rejects a bundle price that is not cheaper than buying both separately", async () => {
    const calls: FakeCall[] = [];
    state.fake = partnerAwareFake({ id: PARTNER_ID, price: 200 }, calls);

    const result = await saveProductAction(
      { status: "idle" },
      baseProductForm({
        price: "100",
        bundleProductId: PARTNER_ID,
        bundlePrice: "300",
      })
    );
    expect(result.status).toBe("error");
    expect(result.fieldErrors?.bundlePrice).toBeTruthy();
  });
});
