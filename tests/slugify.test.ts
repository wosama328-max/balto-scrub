import { describe, expect, it } from "vitest";
import { slugify } from "@/lib/slugify";

describe("slugify", () => {
  it("keeps Arabic letters and joins words with dashes", () => {
    expect(slugify("معطف شتاء فاخر")).toBe("معطف-شتاء-فاخر");
  });

  it("lowercases latin letters", () => {
    expect(slugify("Classic Wool Coat")).toBe("classic-wool-coat");
  });

  it("collapses repeated separators", () => {
    expect(slugify("  multiple   spaces  ")).toBe("multiple-spaces");
  });

  it("strips unsafe characters", () => {
    expect(slugify("Coat! 100% Wool?")).toBe("coat-100-wool");
  });

  it("converts underscores to dashes", () => {
    expect(slugify("winter_coat_2026")).toBe("winter-coat-2026");
  });

  it("returns an empty string for symbol-only input", () => {
    expect(slugify("!!! ???")).toBe("");
  });

  it("trims to 80 characters", () => {
    const result = slugify("a".repeat(200));
    expect(result.length).toBeLessThanOrEqual(80);
  });
});
