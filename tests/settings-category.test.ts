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
  heroImage: null,
  homeCategoriesCount: "all",
  homeSections: DEFAULT_HOME_SECTIONS,
  offersEnabled: true,
  offersImage: null,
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

  it("accepts a hero image URL", () => {
    const result = settingsSchema.safeParse({
      ...VALID_SETTINGS,
      heroImage:
        "https://example.supabase.co/storage/v1/object/public/product-images/settings/hero/123.webp",
    });
    expect(result.success).toBe(true);
  });

  it("rejects an invalid hero image URL", () => {
    const result = settingsSchema.safeParse({
      ...VALID_SETTINGS,
      heroImage: "not-a-url",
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
