/**
 * Product offers pricing engine — pure and client-safe.
 *
 * Two independent offer types can be configured per product by the admin:
 *
 * 1. Quantity tiers ("قطعتان بسعر 300"): the admin sets a total price for
 *    an exact bundle of N units. The best combination of bundles + single
 *    units gives the price for any quantity (e.g. 4 units with a "2 for
 *    300" tier = two bundles = 600).
 * 2. Pair bundle ("المنتج + منتج آخر بسعر 500"): when both products are in
 *    the cart, one unit of each can be bought together at the bundle price.
 *    The engine picks the number of pairs that gives the lowest total,
 *    compared against the normal quantity-tier pricing.
 *
 * IMPORTANT: keep this algorithm mirrored in `public.create_order`
 * (sql/16_product_offers.sql + supabase migration) so the cart/checkout
 * display matches the authoritative server total.
 */

export type QuantityTier = {
  quantity: number;
  totalPrice: number;
};

export type OfferProductInput = {
  productId: string;
  quantity: number;
  unitPrice: number;
  quantityTiers?: QuantityTier[] | null;
  bundleProductId?: string | null;
  bundlePrice?: number | null;
};

export type PricedLine = {
  /** Price after all quantity/pair offers. */
  lineSubtotal: number;
  /** Regular price (unitPrice × quantity). */
  regularSubtotal: number;
  /** regularSubtotal − lineSubtotal. */
  discount: number;
};

export type CartPricing = {
  lines: PricedLine[];
  regularSubtotal: number;
  discount: number;
  subtotal: number;
};

export const MIN_TIER_QUANTITY = 2;
export const MAX_TIER_QUANTITY = 10;
export const MAX_QUANTITY_TIERS = 6;

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * Sanitizes tiers coming from the DB / localStorage / form JSON.
 * Accepts both `totalPrice` (app) and `total_price` (DB JSONB).
 */
export function normalizeQuantityTiers(value: unknown): QuantityTier[] {
  if (!Array.isArray(value)) return [];
  const byQuantity = new Map<number, QuantityTier>();
  for (const raw of value) {
    if (typeof raw !== "object" || raw === null) continue;
    const row = raw as Record<string, unknown>;
    const quantity = toFiniteNumber(row.quantity);
    const totalPrice = toFiniteNumber(row.totalPrice ?? row.total_price);
    if (quantity === null || totalPrice === null) continue;
    if (!Number.isInteger(quantity)) continue;
    if (quantity < MIN_TIER_QUANTITY || quantity > MAX_TIER_QUANTITY) continue;
    if (totalPrice <= 0) continue;
    byQuantity.set(quantity, {
      quantity,
      totalPrice: roundMoney(totalPrice),
    });
  }
  return [...byQuantity.values()].sort((a, b) => a.quantity - b.quantity);
}

/**
 * Best price for `quantity` units of one product using its quantity tiers.
 * Unbounded knapsack over quantities 1..quantity (max 200 in practice).
 */
export function productOfferPrice(
  unitPrice: number,
  quantity: number,
  quantityTiers?: QuantityTier[] | null
): number {
  const unit = Math.max(0, roundMoney(unitPrice));
  const qty = Math.max(0, Math.floor(quantity));
  if (qty === 0) return 0;
  if (unit === 0) return 0;

  const tiers = normalizeQuantityTiers(quantityTiers).filter(
    (tier) => tier.quantity <= qty
  );

  const dp: number[] = new Array<number>(qty + 1).fill(0);
  for (let n = 1; n <= qty; n++) {
    let best = roundMoney(dp[n - 1]! + unit);
    for (const tier of tiers) {
      if (tier.quantity <= n) {
        const candidate = roundMoney(dp[n - tier.quantity]! + tier.totalPrice);
        if (candidate < best) best = candidate;
      }
    }
    dp[n] = best;
  }
  return dp[qty]!;
}

/** Regular total minus the best quantity-tier total. */
export function quantityOfferSavings(
  unitPrice: number,
  quantity: number,
  quantityTiers?: QuantityTier[] | null
): number {
  const regular = roundMoney(unitPrice * quantity);
  return Math.max(0, roundMoney(regular - productOfferPrice(unitPrice, quantity, quantityTiers)));
}

type ProductState = {
  productId: string;
  lineIndexes: number[];
  quantity: number;
  remaining: number;
  unitPrice: number;
  tiers: QuantityTier[];
  bundleProductId: string | null;
  bundlePrice: number | null;
  regularTotal: number;
  bundleCostShare: number;
  charge: number;
};

/**
 * Prices a full cart. Input order is preserved in the returned lines.
 * Lines with the same productId are aggregated for quantity tiers and
 * bundle eligibility, then the product total is distributed across its
 * lines proportionally to their regular subtotals (last line absorbs
 * rounding cents so the sum is always exact).
 */
export function priceCartItems(items: OfferProductInput[]): CartPricing {
  const states = new Map<string, ProductState>();
  const lineToProduct: string[] = [];
  const regularByLine: number[] = [];

  items.forEach((item) => {
    const qty = Math.max(0, Math.floor(item.quantity));
    const unitPrice = Math.max(0, roundMoney(item.unitPrice));
    const regular = roundMoney(unitPrice * qty);
    regularByLine.push(regular);
    lineToProduct.push(item.productId);

    let state = states.get(item.productId);
    if (!state) {
      state = {
        productId: item.productId,
        lineIndexes: [],
        quantity: 0,
        remaining: 0,
        unitPrice,
        tiers: normalizeQuantityTiers(item.quantityTiers),
        bundleProductId:
          typeof item.bundleProductId === "string" &&
          item.bundleProductId.trim() !== "" &&
          item.bundleProductId !== item.productId
            ? item.bundleProductId
            : null,
        bundlePrice:
          typeof item.bundlePrice === "number" &&
          Number.isFinite(item.bundlePrice) &&
          item.bundlePrice > 0
            ? roundMoney(item.bundlePrice)
            : null,
        regularTotal: 0,
        bundleCostShare: 0,
        charge: 0,
      };
      states.set(item.productId, state);
    }
    state.lineIndexes.push(lineToProduct.length - 1);
    state.quantity += qty;
    state.remaining += qty;
    state.regularTotal = roundMoney(state.regularTotal + regular);
  });

  // Deterministic order: product id, then bundle partner id (mirrors SQL).
  const ordered = [...states.values()].sort((a, b) =>
    a.productId < b.productId ? -1 : a.productId > b.productId ? 1 : 0
  );

  for (const state of ordered) {
    if (!state.bundleProductId || state.bundlePrice === null) continue;
    const partner = states.get(state.bundleProductId);
    if (!partner || partner === state) continue;

    const maxPairs = Math.min(state.remaining, partner.remaining);
    if (maxPairs <= 0) continue;

    const priceWithoutPairs = roundMoney(
      productOfferPrice(state.unitPrice, state.remaining, state.tiers) +
        productOfferPrice(partner.unitPrice, partner.remaining, partner.tiers)
    );
    let bestCost = priceWithoutPairs;
    let bestPairs = 0;

    for (let k = 1; k <= maxPairs; k++) {
      const costWithPairs = roundMoney(
        productOfferPrice(state.unitPrice, state.remaining - k, state.tiers) +
          productOfferPrice(partner.unitPrice, partner.remaining - k, partner.tiers) +
          roundMoney(k * state.bundlePrice)
      );
      // Strictly better only — ties keep fewer applied pairs.
      if (costWithPairs < bestCost) {
        bestCost = costWithPairs;
        bestPairs = k;
      }
    }

    if (bestPairs > 0) {
      state.remaining -= bestPairs;
      partner.remaining -= bestPairs;
      const pairCost = roundMoney(bestPairs * state.bundlePrice);
      const unitSum = state.unitPrice + partner.unitPrice;
      const shareA =
        unitSum > 0
          ? roundMoney((pairCost * state.unitPrice) / unitSum)
          : roundMoney(pairCost / 2);
      state.bundleCostShare = roundMoney(state.bundleCostShare + shareA);
      partner.bundleCostShare = roundMoney(
        partner.bundleCostShare + (pairCost - shareA)
      );
    }
  }

  for (const state of ordered) {
    state.charge = roundMoney(
      productOfferPrice(state.unitPrice, state.remaining, state.tiers) +
        state.bundleCostShare
    );
  }

  const lines: PricedLine[] = items.map((_, index) => ({
    lineSubtotal: regularByLine[index]!,
    regularSubtotal: regularByLine[index]!,
    discount: 0,
  }));

  for (const state of ordered) {
    const indexes = state.lineIndexes;
    let allocated = 0;
    indexes.forEach((lineIndex, position) => {
      const regular = regularByLine[lineIndex]!;
      const isLast = position === indexes.length - 1;
      let adjusted: number;
      if (isLast) {
        adjusted = roundMoney(state.charge - allocated);
      } else if (state.regularTotal > 0) {
        adjusted = roundMoney((state.charge * regular) / state.regularTotal);
      } else {
        adjusted = 0;
      }
      adjusted = Math.max(0, adjusted);
      allocated = roundMoney(allocated + adjusted);
      lines[lineIndex] = {
        lineSubtotal: adjusted,
        regularSubtotal: regular,
        discount: Math.max(0, roundMoney(regular - adjusted)),
      };
    });
  }

  const regularSubtotal = roundMoney(
    regularByLine.reduce((sum, value) => sum + value, 0)
  );
  const subtotal = roundMoney(
    lines.reduce((sum, line) => sum + line.lineSubtotal, 0)
  );

  return {
    lines,
    regularSubtotal,
    subtotal,
    discount: Math.max(0, roundMoney(regularSubtotal - subtotal)),
  };
}
