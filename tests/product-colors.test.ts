import { describe, expect, it } from "vitest";
import {
  imagesForColor,
  normalizeColorName,
  pickImageForColor,
} from "@/lib/product-colors";

const IMAGES = [
  { id: "1", color: "أحمر" },
  { id: "2", color: "أزرق" },
  { id: "3", color: null },
  { id: "4", color: "أزرق" },
];

describe("product color image helpers", () => {
  it("normalizes color names", () => {
    expect(normalizeColorName("  أحمر  ")).toBe("أحمر");
    expect(normalizeColorName("")).toBeNull();
    expect(normalizeColorName(null)).toBeNull();
    expect(normalizeColorName(undefined)).toBeNull();
  });

  it("returns all images when no color is selected", () => {
    expect(imagesForColor(IMAGES, null)).toBe(IMAGES);
    expect(imagesForColor(IMAGES, "  ")).toBe(IMAGES);
  });

  it("filters images linked to the selected color", () => {
    expect(imagesForColor(IMAGES, "أزرق").map((i) => i.id)).toEqual(["2", "4"]);
    expect(imagesForColor(IMAGES, "أحمر").map((i) => i.id)).toEqual(["1"]);
  });

  it("matches color names case-insensitively and ignoring spaces", () => {
    const images = [
      { id: "1", color: "Black" },
      { id: "2", color: "white" },
    ];
    expect(imagesForColor(images, "black").map((i) => i.id)).toEqual(["1"]);
    expect(imagesForColor(images, " WHITE ").map((i) => i.id)).toEqual(["2"]);
  });

  it("falls back to all images when the color has no linked images", () => {
    expect(imagesForColor(IMAGES, "أخضر")).toBe(IMAGES);
  });

  it("picks the first image of the color or falls back to the first overall", () => {
    expect(pickImageForColor(IMAGES, "أزرق")?.id).toBe("2");
    expect(pickImageForColor(IMAGES, "أخضر")?.id).toBe("1");
    expect(pickImageForColor(IMAGES, null)?.id).toBe("1");
    expect(pickImageForColor([], "أزرق")).toBeNull();
  });
});
