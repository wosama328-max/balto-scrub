import { describe, expect, it } from "vitest";
import { settingsSchema } from "@/lib/validation/settings";
import { categoryFormSchema } from "@/lib/validation/category";
import {
  DEFAULT_HOME_SECTIONS,
  HOME_SECTION_IDS,
} from "@/lib/settings-shared";

const VALID_SETTINGS = {
  maintenanceMode: false,
  maintenanceMessage: "نقوم حاليًا بتحديث المتجر — هنرجع قريبًا.",
  announcement: null,
  storePhone: null,
  storeEmail: null,
  whatsapp: null,
  facebookUrl: null,
  instagramUrl: null,
  shippingNote: "شحن لكل محافظات مصر خلال 2-5 أيام عمل",
  bannerImages: [],
  homeCategoriesCount: "all",
  homeSections: DEFAULT_HOME_SECTIONS,
  offersEnabled: true,
  offersImage: null,
  metaPixelId: null,
};

describe("settings schema", () => {
  it("accepts valid defaults", () => {
    const result = settingsSchema.safeParse(VALID_SETTINGS);
    expect(result.success).toBe(true);
  });

  it("accepts maintenance mode with contact info", () => {
    const result = settingsSchema.safeParse({
      ...VALID_SETTINGS,
      maintenanceMode: true,
      storePhone: "01012345678",
      whatsapp: "201012345678",
      storeEmail: "info@baltoscrub.com",
      facebookUrl: "https://facebook.com/baltoscrub",
    });
    expect(result.success).toBe(true);
  });

  it("rejects an invalid email", () => {
    const result = settingsSchema.safeParse({
      ...VALID_SETTINGS,
      storeEmail: "not-an-email",
    });
    expect(result.success).toBe(false);
  });

  it("rejects an invalid social URL", () => {
    const result = settingsSchema.safeParse({
      ...VALID_SETTINGS,
      instagramUrl: "not-a-url",
    });
    expect(result.success).toBe(false);
  });

  it("rejects a missing home section id", () => {
    const result = settingsSchema.safeParse({
      ...VALID_SETTINGS,
      homeSections: DEFAULT_HOME_SECTIONS.filter((s) => s.id !== "cta"),
    });
    expect(result.success).toBe(false);
  });

  it("rejects duplicated home sections", () => {
    const result = settingsSchema.safeParse({
      ...VALID_SETTINGS,
      homeSections: [...DEFAULT_HOME_SECTIONS, DEFAULT_HOME_SECTIONS[0]!],
    });
    expect(result.success).toBe(false);
  });

  it("rejects an unknown home section id", () => {
    const result = settingsSchema.safeParse({
      ...VALID_SETTINGS,
      homeSections: [
        ...DEFAULT_HOME_SECTIONS.filter((s) => s.id !== "cta"),
        { id: "fake_section", enabled: true },
      ],
    });
    expect(result.success).toBe(false);
  });

  it("rejects when every section is disabled", () => {
    const result = settingsSchema.safeParse({
      ...VALID_SETTINGS,
      homeSections: DEFAULT_HOME_SECTIONS.map((s) => ({ ...s, enabled: false })),
    });
    expect(result.success).toBe(false);
  });

  it("accepts a reordered sections list", () => {
    const reordered = [...DEFAULT_HOME_SECTIONS].reverse();
    const result = settingsSchema.safeParse({
      ...VALID_SETTINGS,
      homeSections: reordered,
    });
    expect(result.success).toBe(true);
    expect(HOME_SECTION_IDS.length).toBe(6);
  });

  it("rejects an empty maintenance message", () => {
    const result = settingsSchema.safeParse({
      ...VALID_SETTINGS,
      maintenanceMessage: "  ",
    });
    expect(result.success).toBe(false);
  });

  it("accepts valid banner image URLs", () => {
    const result = settingsSchema.safeParse({
      ...VALID_SETTINGS,
      bannerImages: [
        "https://example.supabase.co/storage/v1/object/public/product-images/settings/banners/a.webp",
        "https://example.supabase.co/storage/v1/object/public/product-images/settings/banners/b.webp",
      ],
    });
    expect(result.success).toBe(true);
  });

  it("rejects an invalid banner image URL", () => {
    const result = settingsSchema.safeParse({
      ...VALID_SETTINGS,
      bannerImages: ["not-a-url"],
    });
    expect(result.success).toBe(false);
  });

  it("accepts banner slides linked to a product or a custom URL", () => {
    const result = settingsSchema.safeParse({
      ...VALID_SETTINGS,
      bannerImages: [
        {
          image:
            "https://example.supabase.co/storage/v1/object/public/product-images/settings/banners/a.webp",
          link: "/products/wireless-headphones",
        },
        {
          image: "https://example.com/banner.webp",
          link: "https://example.com/sale?utm=1",
        },
        {
          image: "https://example.com/banner2.webp",
          link: null,
        },
      ],
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.bannerImages).toEqual([
        {
          image:
            "https://example.supabase.co/storage/v1/object/public/product-images/settings/banners/a.webp",
          link: "/products/wireless-headphones",
        },
        {
          image: "https://example.com/banner.webp",
          link: "https://example.com/sale?utm=1",
        },
        { image: "https://example.com/banner2.webp", link: null },
      ]);
    }
  });

  it("rejects unsafe banner links (javascript:, //host, non-URL)", () => {
    for (const link of [
      "javascript:alert(1)",
      "//evil.example/x",
      "products/foo",
      "ftp://example.com/x",
    ]) {
      const result = settingsSchema.safeParse({
        ...VALID_SETTINGS,
        bannerImages: [
          { image: "https://example.com/banner.webp", link },
        ],
      });
      expect(result.success, `link: ${link}`).toBe(false);
    }
  });

  it("treats an empty banner link as no link", () => {
    const result = settingsSchema.safeParse({
      ...VALID_SETTINGS,
      bannerImages: [{ image: "https://example.com/banner.webp", link: "  " }],
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.bannerImages).toEqual([
        { image: "https://example.com/banner.webp", link: null },
      ]);
    }
  });

  it("rejects more than 12 banner images", () => {
    const result = settingsSchema.safeParse({
      ...VALID_SETTINGS,
      bannerImages: Array.from(
        { length: 13 },
        (_, i) => `https://example.com/banner-${i}.webp`
      ),
    });
    expect(result.success).toBe(false);
  });

  it("accepts an offers image URL", () => {
    const result = settingsSchema.safeParse({
      ...VALID_SETTINGS,
      offersImage:
        "https://example.supabase.co/storage/v1/object/public/product-images/settings/offers/123.webp",
    });
    expect(result.success).toBe(true);
  });

  it("rejects an invalid offers image URL", () => {
    const result = settingsSchema.safeParse({
      ...VALID_SETTINGS,
      offersImage: "not-a-url",
    });
    expect(result.success).toBe(false);
  });

  it("accepts a numeric home categories count (string from the form)", () => {
    const result = settingsSchema.safeParse({
      ...VALID_SETTINGS,
      homeCategoriesCount: "3",
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.homeCategoriesCount).toBe(3);
  });

  it("rejects an out-of-range home categories count", () => {
    const result = settingsSchema.safeParse({
      ...VALID_SETTINGS,
      homeCategoriesCount: "0",
    });
    expect(result.success).toBe(false);
  });

  it("accepts a valid numeric Meta Pixel ID", () => {
    const result = settingsSchema.safeParse({
      ...VALID_SETTINGS,
      metaPixelId: "123456789012345",
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.metaPixelId).toBe("123456789012345");
  });

  it("defaults shipping fields when they are omitted", () => {
    const result = settingsSchema.safeParse(VALID_SETTINGS);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.shippingMode).toBe("flat");
      expect(result.data.shippingFee).toBe(50);
      expect(result.data.freeShippingThreshold).toBe(1000);
      expect(result.data.governorateFees).toEqual({});
    }
  });

  it("accepts valid shipping settings", () => {
    const result = settingsSchema.safeParse({
      ...VALID_SETTINGS,
      shippingMode: "governorates",
      shippingFee: "75",
      freeShippingThreshold: "0",
      governorateFees: { القاهرة: "30", أسوان: 120 },
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.shippingMode).toBe("governorates");
      expect(result.data.shippingFee).toBe(75);
      expect(result.data.freeShippingThreshold).toBe(0);
      expect(result.data.governorateFees).toEqual({ القاهرة: 30, أسوان: 120 });
    }
  });

  it("rejects invalid shipping settings", () => {
    expect(
      settingsSchema.safeParse({ ...VALID_SETTINGS, shippingMode: "teleport" })
        .success
    ).toBe(false);
    expect(
      settingsSchema.safeParse({ ...VALID_SETTINGS, shippingFee: -1 }).success
    ).toBe(false);
    expect(
      settingsSchema.safeParse({ ...VALID_SETTINGS,  shippingFee: 100_001 })
        .success
    ).toBe(false);
    expect(
      settingsSchema.safeParse({ ...VALID_SETTINGS, freeShippingThreshold: -1 })
        .success
    ).toBe(false);
    expect(
      settingsSchema.safeParse({
        ...VALID_SETTINGS,
        governorateFees: { القاهرة: -5 },
      }).success
    ).toBe(false);
  });

  it("defaults supplier platforms to tajer and safqa", () => {
    const result = settingsSchema.safeParse(VALID_SETTINGS);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.productPlatforms).toEqual([
        { value: "tajer", label: "تاجر" },
        { value: "safqa", label: "صفقة" },
      ]);
    }
  });

  it("accepts custom supplier platforms and normalizes values", () => {
    const result = settingsSchema.safeParse({
      ...VALID_SETTINGS,
      productPlatforms: [
        { value: "  Noon ", label: "نون" },
        { value: "amazon", label: "أمازون" },
      ],
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.productPlatforms).toEqual([
        { value: "noon", label: "نون" },
        { value: "amazon", label: "أمازون" },
      ]);
    }
  });

  it("rejects empty, duplicate or malformed supplier platforms", () => {
    expect(
      settingsSchema.safeParse({ ...VALID_SETTINGS, productPlatforms: [] })
        .success
    ).toBe(false);
    expect(
      settingsSchema.safeParse({
        ...VALID_SETTINGS,
        productPlatforms: [
          { value: "noon", label: "نون" },
          { value: "NOON", label: "نون تاني" },
        ],
      }).success
    ).toBe(false);
    expect(
      settingsSchema.safeParse({
        ...VALID_SETTINGS,
        productPlatforms: [{ value: "bad value!", label: "سيئة" }],
      }).success
    ).toBe(false);
    expect(
      settingsSchema.safeParse({
        ...VALID_SETTINGS,
        productPlatforms: [{ value: "noon", label: "" }],
      }).success
    ).toBe(false);
  });

  it("rejects a non-numeric or too-short Meta Pixel ID", () => {
    expect(
      settingsSchema.safeParse({ ...VALID_SETTINGS, metaPixelId: "abc123456789" })
        .success
    ).toBe(false);
    expect(
      settingsSchema.safeParse({ ...VALID_SETTINGS, metaPixelId: "12345" }).success
    ).toBe(false);
  });
});

describe("category schema", () => {
  const VALID_CATEGORY = {
    name: "البالطو الطبي",
    slug: "balto",
    description: "بالطو أطباء بخامات فاخرة",
  };

  it("accepts a valid category", () => {
    const result = categoryFormSchema.safeParse(VALID_CATEGORY);
    expect(result.success).toBe(true);
  });

  it("accepts a category without description", () => {
    const { description: _omit, ...withoutDescription } = VALID_CATEGORY;
    void _omit;
    const result = categoryFormSchema.safeParse(withoutDescription);
    expect(result.success).toBe(true);
  });

  it("rejects a missing name", () => {
    const result = categoryFormSchema.safeParse({
      ...VALID_CATEGORY,
      name: " ",
    });
    expect(result.success).toBe(false);
  });

  it("rejects an invalid slug", () => {
    const result = categoryFormSchema.safeParse({
      ...VALID_CATEGORY,
      slug: "Invalid Slug!!",
    });
    expect(result.success).toBe(false);
  });

  it("rejects a too-long description", () => {
    const result = categoryFormSchema.safeParse({
      ...VALID_CATEGORY,
      description: "x".repeat(201),
    });
    expect(result.success).toBe(false);
  });
});
