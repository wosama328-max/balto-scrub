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
  it("treats paid shipping as pass-through", () => {
    expect(
      calcOrderProfit({
        subtotal: 500,
        discount: 0,
        itemsCost: 300,
        shippingFee: 50,
        shippingCost: 50,
      })
    ).toBe(200);
  });

  it("never adds collected shipping to profit when shipping cost is unknown", () => {
    expect(
      calcOrderProfit({
        subtotal: 399,
        discount: 0,
        itemsCost: 265,
        shippingFee: 85,
        shippingCost: 0,
      })
    ).toBe(134);
  });

  it("deducts a shipping shortfall when the courier costs more than collected", () => {
    expect(
      calcOrderProfit({
        subtotal: 399,
        discount: 0,
        itemsCost: 265,
        shippingFee: 85,
        shippingCost: 100,
      })
    ).toBe(119);
  });

  it("deducts the shipping cost when shipping is free", () => {
    expect(
      calcOrderProfit({
        subtotal: 500,
        discount: 0,
        itemsCost: 300,
        shippingFee: 0,
        shippingCost: 50,
      })
    ).toBe(150);
  });

  it("subtracts order coupons and supports a loss", () => {
    expect(
      calcOrderProfit({
        subtotal: 500,
        discount: 100,
        itemsCost: 400,
        shippingFee: 0,
        shippingCost: 50,
      })
    ).toBe(-50);
  });

  it("rounds to two decimals", () => {
    expect(
      calcOrderProfit({
        subtotal: 199.99,
        discount: 0,
        itemsCost: 120.55,
        shippingFee: 0,
        shippingCost: 0.5,
      })
    ).toBe(78.94);
  });
});
