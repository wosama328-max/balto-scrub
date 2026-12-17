import { describe, expect, it } from "vitest";
import { calcProfit } from "@/lib/profit";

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
