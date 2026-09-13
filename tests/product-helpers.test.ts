import { beforeAll, describe, expect, it } from "vitest";
import { sizeCompare, getProductImageUrl } from "@/lib/db/products";
import { cn } from "@/lib/utils";
import { slugify } from "@/lib/slugify";

beforeAll(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fake.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "fake-anon-key";
});

describe("sizeCompare (medical clothing size ordering)", () => {
  it("orders standard sizes from XS to XXL", () => {
    const sizes = ["L", "XS", "XL", "S", "XXL", "M"];
    const sorted = [...sizes].sort(sizeCompare);
    expect(sorted).toEqual(["XS", "S", "M", "L", "XL", "XXL"]);
  });

  it("is case-insensitive", () => {
    expect(sizeCompare("m", "L")).toBeLessThan(0);
    expect(sizeCompare("xl", "xl")).toBe(0);
  });

  it("sorts unknown sizes after standard ones", () => {
    expect(sizeCompare("M", "3XL")).toBeLessThan(0);
    expect(sizeCompare("CUSTOM", "L")).toBeGreaterThan(0);
  });

  it("falls back to Arabic-aware comparison for two unknown sizes", () => {
    expect(sizeCompare("كبير", "صغير")).not.toBe(0);
  });
});

describe("getProductImageUrl", () => {
  it("returns null for empty paths", () => {
    expect(getProductImageUrl(null)).toBeNull();
    expect(getProductImageUrl(undefined)).toBeNull();
    expect(getProductImageUrl("")).toBeNull();
  });

  it("passes external URLs through unchanged", () => {
    expect(getProductImageUrl("https://images.example.com/x.jpg")).toBe(
      "https://images.example.com/x.jpg"
    );
    expect(getProductImageUrl("http://images.example.com/x.webp")).toBe(
      "http://images.example.com/x.webp"
    );
  });

  it("builds the public storage URL for storage paths", () => {
    expect(getProductImageUrl("products/p1/main.jpg")).toBe(
      "https://fake.supabase.co/storage/v1/object/public/product-images/products/p1/main.jpg"
    );
  });
});

describe("cn", () => {
  it("joins class names and ignores falsy values", () => {
    expect(cn("a", false && "b", undefined, "c", null, 0 && "d")).toBe("a c");
  });
});

describe("slugify", () => {
  it("keeps Arabic and latin letters, hyphenates spaces", () => {
    expect(slugify("البالطو الطبي")).toBe("البالطو-الطبي");
    expect(slugify("Scrub Top")).toBe("scrub-top");
  });

  it("strips characters outside the allowed set", () => {
    expect(slugify("تصنيف/خاص!")).toBe("تصنيفخاص");
  });
});
