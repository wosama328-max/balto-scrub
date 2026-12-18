import { describe, expect, it } from "vitest";
import {
  platformBadgeClass,
  platformLabel,
  normalizePlatforms,
  DEFAULT_PLATFORMS,
} from "@/lib/platforms";

describe("supplier platform helpers", () => {
  it("normalizes stored platform lists (trim, lowercase, dedupe, drop invalid)", () => {
    expect(
      normalizePlatforms([
        { value: " Noon ", label: " نون " },
        "safqa",
        { value: "noon", label: "مكرر" },
        { value: "bad value!", label: "سيئة" },
        { value: "x", label: "" },
        { value: "amazon", label: "أمازون" },
      ])
    ).toEqual([
      { value: "noon", label: "نون" },
      { value: "safqa", label: "safqa" },
      { value: "x", label: "x" },
      { value: "amazon", label: "أمازون" },
    ]);
  });

  it("returns null when the stored value is not a valid list", () => {
    expect(normalizePlatforms("not-an-array")).toBeNull();
    expect(normalizePlatforms([])).toBeNull();
    expect(normalizePlatforms([{ value: "bad value!", label: "x" }])).toBeNull();
  });

  it("resolves display labels with legacy fallbacks", () => {
    const platforms = [...DEFAULT_PLATFORMS, { value: "noon", label: "نون" }];
    expect(platformLabel(platforms, "tajer")).toBe("تاجر");
    expect(platformLabel(platforms, "noon")).toBe("نون");
    expect(platformLabel(platforms, "NOON")).toBe("نون");
    expect(platformLabel(platforms, "old-store")).toBe("old-store");
  });

  it("assigns distinct badge classes, including unknown legacy values", () => {
    const platforms = [
      { value: "tajer", label: "تاجر" },
      { value: "noon", label: "نون" },
      { value: "amazon", label: "أمازون" },
    ];
    expect(platformBadgeClass(platforms, "tajer")).toContain("text-info");
    expect(platformBadgeClass(platforms, "noon")).not.toBe(
      platformBadgeClass(platforms, "amazon")
    );
    expect(platformBadgeClass(platforms, "removed-platform")).toContain(
      "text-muted"
    );
  });
});
