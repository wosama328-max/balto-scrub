/**
 * Shipping configuration & pricing — shared by the storefront UI, the
 * checkout quote action and (mirrored in) the `create_order` RPC.
 *
 * The admin controls everything from /admin/settings:
 *   - mode `flat`         : one fee for every order
 *   - mode `governorates` : a fee per governorate (falls back to the flat fee)
 *   - mode `free`         : no shipping fee at all
 * A free-shipping threshold (0 = disabled) waives the fee for large carts
 * in every mode.
 */

import { GOVERNORATES } from "@/lib/constants";

export const SHIPPING_MODES = ["flat", "governorates", "free"] as const;

export type ShippingMode = (typeof SHIPPING_MODES)[number];

export const SHIPPING_MODE_LABELS: Record<ShippingMode, string> = {
  flat: "سعر موحد لكل الطلبات",
  governorates: "سعر مختلف حسب المحافظة",
  free: "بدون شحن (مجاني للجميع)",
};

export type ShippingConfig = {
  mode: ShippingMode;
  /** Fee used in `flat` mode (and as fallback for unset governorates). */
  flatFee: number;
  /** Orders at/above this subtotal ship free; 0 disables the threshold. */
  freeShippingThreshold: number;
  /** Governorate name -> fee, used in `governorates` mode. */
  governorateFees: Record<string, number>;
};

/** Mirrors DEFAULT_* in sql/11_shipping_settings.sql. */
export const DEFAULT_SHIPPING_CONFIG: ShippingConfig = {
  mode: "flat",
  flatFee: 50,
  freeShippingThreshold: 1000,
  governorateFees: {},
};

export const MAX_SHIPPING_FEE = 100_000;
export const MAX_FREE_SHIPPING_THRESHOLD = 1_000_000;

/** Returns a valid mode or "flat" for anything unexpected. */
export function normalizeShippingMode(value: unknown): ShippingMode {
  return typeof value === "string" &&
    (SHIPPING_MODES as readonly string[]).includes(value)
    ? (value as ShippingMode)
    : "flat";
}

/**
 * Parses a non-negative money value (number or numeric string) with at
 * most 2 decimals. Returns null when the value is unusable.
 */
export function normalizeShippingAmount(
  value: unknown,
  max = MAX_SHIPPING_FEE
): number | null {
  const raw =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim().length > 0
        ? Number(value.trim())
        : Number.NaN;
  if (!Number.isFinite(raw) || raw < 0) return null;
  return Math.round(Math.min(raw, max) * 100) / 100;
}

/** Keeps only valid governorate -> fee pairs from an unknown value. */
export function normalizeGovernorateFees(
  value: unknown
): Record<string, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: Record<string, number> = {};
  for (const [rawKey, rawFee] of Object.entries(value)) {
    const name = rawKey.trim();
    if (!name) continue;
    const fee = normalizeShippingAmount(rawFee);
    if (fee !== null) result[name] = fee;
  }
  return result;
}

/** True when the governorate has a fee configured for `governorates` mode. */
export function hasGovernorateFee(
  config: ShippingConfig,
  governorate: string | null | undefined
): boolean {
  const key = (governorate ?? "").trim();
  return key.length > 0 && config.governorateFees[key] !== undefined;
}

/**
 * Authoritative shipping fee charged to the customer. MUST mirror the
 * `create_order` RPC (sql/18_free_shipping_profit.sql).
 *
 * Returning 0 means the fee was waived, not that shipping is free for
 * the store: the normal fee is still the courier's cost and `create_order`
 * snapshots it in `orders.shipping_cost` so profit can subtract it.
 */
export function calcShippingFee(
  config: ShippingConfig,
  subtotal: number,
  governorate?: string | null,
  /** true when EVERY line in the cart is a free-shipping product. */
  allItemsFreeShipping = false
): number {
  const safeSubtotal =
    Number.isFinite(subtotal) && subtotal > 0 ? subtotal : 0;

  if (allItemsFreeShipping) return 0;
  if (config.mode === "free") return 0;
  if (
    config.freeShippingThreshold > 0 &&
    safeSubtotal >= config.freeShippingThreshold
  ) {
    return 0;
  }

  if (config.mode === "governorates") {
    const key = (governorate ?? "").trim();
    const perGovernorate = key ? config.governorateFees[key] : undefined;
    return (
      normalizeShippingAmount(perGovernorate) ??
      normalizeShippingAmount(config.flatFee) ??
      0
    );
  }

  return normalizeShippingAmount(config.flatFee) ?? 0;
}

/**
 * True when no shipping fee can be charged for this subtotal regardless
 * of the governorate (mode `free`, threshold reached, or every possible
 * fee is zero).
 */
export function isShippingFreeForAll(
  config: ShippingConfig,
  subtotal: number,
  allItemsFreeShipping = false
): boolean {
  if (allItemsFreeShipping) return true;
  if (config.mode === "free") return true;
  const safeSubtotal =
    Number.isFinite(subtotal) && subtotal > 0 ? subtotal : 0;
  if (
    config.freeShippingThreshold > 0 &&
    safeSubtotal >= config.freeShippingThreshold
  ) {
    return true;
  }
  const flat = normalizeShippingAmount(config.flatFee) ?? 0;
  if (config.mode === "governorates") {
    return (
      flat === 0 &&
      Object.values(config.governorateFees).every(
        (value) => (normalizeShippingAmount(value) ?? 0) === 0
      )
    );
  }
  return flat === 0;
}

/**
 * Cart-page estimate when no governorate is selected yet.
 * - `free`  : the whole order ships free
 * - `flat`  : a known single fee
 * - `from`  : per-governorate fees, this is the lowest possible fee
 */
export function shippingEstimate(
  config: ShippingConfig,
  subtotal: number,
  allItemsFreeShipping = false
): { kind: "free" | "flat" | "from"; amount: number } {
  if (isShippingFreeForAll(config, subtotal, allItemsFreeShipping)) {
    return { kind: "free", amount: 0 };
  }
  if (config.mode === "governorates") {
    const fees = [
      normalizeShippingAmount(config.flatFee) ?? 0,
      ...Object.values(config.governorateFees).map(
        (value) => normalizeShippingAmount(value) ?? 0
      ),
    ];
    return { kind: "from", amount: Math.min(...fees) };
  }
  return {
    kind: "flat",
    amount: calcShippingFee(config, subtotal, null, allItemsFreeShipping),
  };
}

/** Sorted governorates list for the admin per-governorate editor. */
export const SHIPPING_GOVERNORATES = GOVERNORATES;
