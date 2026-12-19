import { describe, expect, it } from "vitest";
import {
  DEFAULT_SHIPPING_CONFIG,
  calcShippingFee,
  hasGovernorateFee,
  isShippingFreeForAll,
  normalizeGovernorateFees,
  normalizeShippingAmount,
  normalizeShippingMode,
  shippingEstimate,
  type ShippingConfig,
} from "@/lib/shipping";

const base: ShippingConfig = {
  mode: "flat",
  flatFee: 50,
  freeShippingThreshold: 1000,
  governorateFees: {},
};

describe("shipping normalizers", () => {
  it("normalizes shipping modes and falls back to flat", () => {
    expect(normalizeShippingMode("flat")).toBe("flat");
    expect(normalizeShippingMode("governorates")).toBe("governorates");
    expect(normalizeShippingMode("free")).toBe("free");
    expect(normalizeShippingMode("unknown")).toBe("flat");
    expect(normalizeShippingMode(null)).toBe("flat");
    expect(normalizeShippingMode(123)).toBe("flat");
  });

  it("normalizes non-negative amounts (numbers and numeric strings)", () => {
    expect(normalizeShippingAmount(50)).toBe(50);
    expect(normalizeShippingAmount(" 37.5 ")).toBe(37.5);
    expect(normalizeShippingAmount("10.126")).toBe(10.13);
    expect(normalizeShippingAmount(0)).toBe(0);
    expect(normalizeShippingAmount(-1)).toBeNull();
    expect(normalizeShippingAmount("")).toBeNull();
    expect(normalizeShippingAmount("abc")).toBeNull();
    expect(normalizeShippingAmount(null)).toBeNull();
    expect(normalizeShippingAmount(Infinity)).toBeNull();
  });

  it("respects custom max amounts when normalizing", () => {
    expect(normalizeShippingAmount(500, 100)).toBe(100);
    expect(normalizeShippingAmount(100, 100)).toBe(100);
  });

  it("keeps only valid governorate fee pairs", () => {
    expect(
      normalizeGovernorateFees({
        " القاهرة ": "30",
        أسوان: 120,
        الجيزة: -5,
        سيئة: "abc",
        "": 10,
      })
    ).toEqual({ القاهرة: 30, أسوان: 120 });
    expect(normalizeGovernorateFees(null)).toEqual({});
    expect(normalizeGovernorateFees(["a"])).toEqual({});
    expect(normalizeGovernorateFees("x")).toEqual({});
  });

  it("detects configured governorate fees", () => {
    const config: ShippingConfig = {
      ...base,
      mode: "governorates",
      governorateFees: { القاهرة: 30 },
    };
    expect(hasGovernorateFee(config, "القاهرة")).toBe(true);
    expect(hasGovernorateFee(config, " القاهرة ")).toBe(true);
    expect(hasGovernorateFee(config, "أسوان")).toBe(false);
    expect(hasGovernorateFee(config, null)).toBe(false);
    expect(hasGovernorateFee(config, "")).toBe(false);
  });
});

describe("calcShippingFee", () => {
  it("uses defaults when shipping settings are not stored", () => {
    expect(DEFAULT_SHIPPING_CONFIG).toEqual({
      mode: "flat",
      flatFee: 50,
      freeShippingThreshold: 1000,
      governorateFees: {},
    });
  });

  it("charges the flat fee below the free-shipping threshold", () => {
    expect(calcShippingFee(base, 600)).toBe(50);
    expect(calcShippingFee(base, 999.99)).toBe(50);
  });

  it("waives the fee at/above the threshold", () => {
    expect(calcShippingFee(base, 1000)).toBe(0);
    expect(calcShippingFee(base, 1500)).toBe(0);
  });

  it("disables free shipping when the threshold is 0", () => {
    const config = { ...base, freeShippingThreshold: 0 };
    expect(calcShippingFee(config, 5000)).toBe(50);
  });

  it("never charges in free mode", () => {
    const config = { ...base, mode: "free" as const, freeShippingThreshold: 0 };
    expect(calcShippingFee(config, 100)).toBe(0);
    expect(calcShippingFee(config, 5000, "القاهرة")).toBe(0);
  });

  it("uses the governorate fee and falls back to the flat fee", () => {
    const config: ShippingConfig = {
      ...base,
      mode: "governorates",
      governorateFees: { القاهرة: 30, أسوان: 120 },
    };
    expect(calcShippingFee(config, 800, "القاهرة")).toBe(30);
    expect(calcShippingFee(config, 800, "أسوان")).toBe(120);
    // No configured fee for Giza -> flat fee fallback.
    expect(calcShippingFee(config, 800, "الجيزة")).toBe(50);
    // No governorate selected yet -> flat fee fallback.
    expect(calcShippingFee(config, 800)).toBe(50);
    expect(calcShippingFee(config, 800, null)).toBe(50);
  });

  it("still honors the free-shipping threshold in governorate mode", () => {
    const config: ShippingConfig = {
      ...base,
      mode: "governorates",
      governorateFees: { القاهرة: 30 },
    };
    expect(calcShippingFee(config, 1000, "القاهرة")).toBe(0);
    expect(calcShippingFee(config, 1000, "أسوان")).toBe(0);
  });

  it("treats negative/invalid subtotals as zero", () => {
    expect(calcShippingFee(base, -5)).toBe(50);
    expect(calcShippingFee(base, Number.NaN)).toBe(50);
  });

  it("waives the fee when every cart item is free-shipping", () => {
    expect(calcShippingFee(base, 100, null, true)).toBe(0);
    const config: ShippingConfig = {
      ...base,
      mode: "governorates",
      governorateFees: { القاهرة: 30 },
    };
    expect(calcShippingFee(config, 100, "القاهرة", true)).toBe(0);
  });

  it("falls back to zero when the flat fee is invalid", () => {
    const config: ShippingConfig = { ...base, flatFee: -10 };
    expect(calcShippingFee(config, 600)).toBe(0);
    const govConfig: ShippingConfig = {
      ...base,
      mode: "governorates",
      flatFee: Number.NaN,
      governorateFees: {},
    };
    expect(calcShippingFee(govConfig, 600, "القاهرة")).toBe(0);
  });

  it("applies the default fee when the governorate fee is invalid", () => {
    const config: ShippingConfig = {
      ...base,
      mode: "governorates",
      governorateFees: { القاهرة: -20 },
    };
    expect(calcShippingFee(config, 600, "القاهرة")).toBe(50);
  });
});

describe("isShippingFreeForAll", () => {
  it("is true in free mode and at/above the threshold", () => {
    expect(isShippingFreeForAll({ ...base, mode: "free" }, 100)).toBe(true);
    expect(isShippingFreeForAll(base, 1000)).toBe(true);
    expect(isShippingFreeForAll(base, 600)).toBe(false);
  });

  it("is true when every cart item is free-shipping", () => {
    expect(isShippingFreeForAll(base, 100, true)).toBe(true);
    expect(shippingEstimate(base, 100, true)).toEqual({
      kind: "free",
      amount: 0,
    });
  });

  it("is true when every possible fee is zero", () => {
    expect(isShippingFreeForAll({ ...base, flatFee: 0 }, 600)).toBe(true);
    expect(
      isShippingFreeForAll(
        { ...base, mode: "governorates", flatFee: 0, governorateFees: {} },
        600
      )
    ).toBe(true);
    expect(
      isShippingFreeForAll(
        {
          ...base,
          mode: "governorates",
          flatFee: 0,
          governorateFees: { القاهرة: 30 },
        },
        600
      )
    ).toBe(false);
    expect(
      isShippingFreeForAll(
        { ...base, mode: "governorates", flatFee: 50, governorateFees: {} },
        600
      )
    ).toBe(false);
  });
});

describe("shippingEstimate", () => {
  it("reports free shipping when everything ships free", () => {
    expect(shippingEstimate({ ...base, mode: "free" }, 100)).toEqual({
      kind: "free",
      amount: 0,
    });
    expect(shippingEstimate(base, 1500)).toEqual({ kind: "free", amount: 0 });
  });

  it("reports the flat fee in flat mode", () => {
    expect(shippingEstimate(base, 600)).toEqual({ kind: "flat", amount: 50 });
  });

  it("reports the lowest possible fee in governorate mode", () => {
    const config: ShippingConfig = {
      ...base,
      mode: "governorates",
      flatFee: 50,
      governorateFees: { القاهرة: 30, أسوان: 120 },
    };
    expect(shippingEstimate(config, 600)).toEqual({ kind: "from", amount: 30 });
  });

  it("treats zero flat fee as a candidate for the lowest fee", () => {
    const config: ShippingConfig = {
      ...base,
      mode: "governorates",
      flatFee: 0,
      governorateFees: { القاهرة: 30 },
    };
    expect(shippingEstimate(config, 600)).toEqual({ kind: "from", amount: 0 });
  });
});
