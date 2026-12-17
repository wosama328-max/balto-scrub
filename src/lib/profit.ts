/**
 * Profit calculations for dropshipping products.
 * All values are in EGP.
 */
export type ProfitSummary = {
  /** Selling price - cost price (can be negative = loss). */
  profit: number;
  /** Profit as a percentage of the selling price (0-100, rounded). */
  marginPercent: number;
};

export function calcProfit(price: number, costPrice: number): ProfitSummary {
  const safePrice = Number.isFinite(price) ? price : 0;
  const safeCost = Number.isFinite(costPrice) ? costPrice : 0;
  const profit = Math.round((safePrice - safeCost) * 100) / 100;
  const marginPercent =
    safePrice > 0 ? Math.round((profit / safePrice) * 100) : 0;
  return { profit, marginPercent };
}
