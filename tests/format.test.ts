import { describe, expect, it } from "vitest";
import { formatPrice, formatNumber } from "@/lib/format";

describe("formatPrice", () => {
  it("formats whole prices with the EGP suffix", () => {
    const result = formatPrice(1500);
    expect(result).toContain("ج.م");
    expect(result).toMatch(/1[,.]?500/);
  });

  it("formats decimal prices", () => {
    const result = formatPrice(1499.5);
    expect(result).toContain("ج.م");
    expect(result).toMatch(/1[,.]?499[.,]5/);
  });

  it("formats zero", () => {
    expect(formatPrice(0)).toContain("0");
  });
});

describe("formatNumber", () => {
  it("formats large counts with latin digits", () => {
    const result = formatNumber(12500);
    expect(result).toMatch(/12[,.]?500/);
  });
});
