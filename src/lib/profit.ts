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

export type OrderProfitInput = {
  /** Product subtotal after offers, before the order coupon. */
  subtotal: number;
  /** Order-level coupon discount. */
  discount: number;
  /** Supplier cost for all order items. */
  itemsCost: number;
  /** Shipping collected from the customer (0 when free). */
  shippingFee: number;
  /** Actual courier cost (also set when shipping was waived). */
  shippingCost: number;
};

/**
 * Net order profit. Shipping collected from the customer is a pass-through
 * and never adds profit; only a shipping shortfall (courier cost above what
 * the customer paid, e.g. free shipping) reduces profit.
 */
export function calcOrderProfit(input: OrderProfitInput): number {
  const safe = (value: number) => (Number.isFinite(value) ? value : 0);
  const productRevenue = Math.max(safe(input.subtotal) - safe(input.discount), 0);
  const shippingLoss = Math.max(
    safe(input.shippingCost) - safe(input.shippingFee),
    0
  );
  return (
    Math.round((productRevenue - shippingLoss - safe(input.itemsCost)) * 100) /
    100
  );
}
