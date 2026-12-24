import { describe, expect, it } from "vitest";
import { calcOrderProfit, calcProfit } from "@/lib/profit";

describe("calcProfit", () => {
  it("calculates profit and margin percentage", () => {
    expect(calcProfit(850, 450)).toEqual({ profit: 400, marginPercent: 47 });
  });

  it("rounds to two decimals for the profit", () => {
    const result = calcProfit(199.99, 120.55);
    expect(result.profit).toBeCloseTo(79.44, 2);
  });

  it("handles zero cost (100% margin)", () => {
    expect(calcProfit(300, 0)).toEqual({ profit: 300, marginPercent: 100 });
  });

  it("reports a negative profit when cost exceeds price", () => {
    const result = calcProfit(200, 250);
    expect(result.profit).toBe(-50);
    expect(result.marginPercent).toBe(-25);
  });

  it("returns zero margin when price is zero or invalid", () => {
    expect(calcProfit(0, 100)).toEqual({ profit: -100, marginPercent: 0 });
    expect(calcProfit(Number.NaN, 50)).toEqual({
      profit: -50,
      marginPercent: 0,
    });
  });
});

describe("calcOrderProfit", () => {
  it("calculates product revenue minus supplier cost", () => {
    expect(
      calcOrderProfit({
        subtotal: 500,
        discount: 0,
        itemsCost: 300,
      })
    ).toBe(200);
  });

  it("never adds collected shipping to profit", () => {
    expect(
      calcOrderProfit({
        subtotal: 399,
        discount: 0,
        itemsCost: 265,
      })
    ).toBe(134);
  });

  it("deducts absorbed free-shipping cost from product profit", () => {
    expect(
      calcOrderProfit({
        subtotal: 500,
        discount: 0,
        itemsCost: 300,
        shippingFee: 0,
        shippingCost: 65,
      })
    ).toBe(135);
  });

  it("treats paid shipping as pass-through (no profit and no loss)", () => {
    expect(
      calcOrderProfit({
        subtotal: 500,
        discount: 0,
        itemsCost: 300,
        shippingFee: 65,
        shippingCost: 65,
      })
    ).toBe(200);
  });

  it("never adds extra collected shipping to profit", () => {
    expect(
      calcOrderProfit({
        subtotal: 500,
        discount: 0,
        itemsCost: 300,
        shippingFee: 100,
        shippingCost: 60,
      })
    ).toBe(200);
  });

  it("subtracts order coupons and supports a loss", () => {
    expect(
      calcOrderProfit({
        subtotal: 500,
        discount: 100,
        itemsCost: 450,
      })
    ).toBe(-50);
  });

  it("rounds to two decimals", () => {
    expect(
      calcOrderProfit({
        subtotal: 199.99,
        discount: 0,
        itemsCost: 120.55,
      })
    ).toBe(79.44);
  });
});
