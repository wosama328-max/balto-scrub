/**
 * Admin-managed dropshipping supplier platforms.
 * Client-safe (no server imports). Stored in the settings table as
 * `product_platforms`; `tajer` / `safqa` remain the defaults.
 */

export type SupplierPlatform = {
  /** Stable key saved on product_sourcing.platform / order_items.platform. */
  value: string;
  /** Arabic display name shown in admin badges and pickers. */
  label: string;
};

export const PLATFORM_VALUE_MAX_LENGTH = 40;
export const PLATFORM_LABEL_MAX_LENGTH = 40;
export const MAX_SUPPLIER_PLATFORMS = 20;

/** Latin/Arabic letters, digits, hyphen and underscore only. */
export const PLATFORM_VALUE_PATTERN =
  /^[a-z0-9\u0600-\u06FF][a-z0-9\u0600-\u06FF_-]{0,39}$/i;

export const LEGACY_PLATFORMS: Record<
  string,
  { label: string; badgeClass: string }
> = {
  tajer: {
    label: "تاجر",
    badgeClass: "border-info/30 bg-info/10 text-info",
  },
  safqa: {
    label: "صفقة",
    badgeClass: "border-warning/40 bg-warning/10 text-warning",
  },
};

export const DEFAULT_PLATFORMS: SupplierPlatform[] = [
  { value: "tajer", label: "تاجر" },
  { value: "safqa", label: "صفقة" },
];

const BADGE_CLASS_PALETTE = [
  "border-info/30 bg-info/10 text-info",
  "border-warning/40 bg-warning/10 text-warning",
  "border-success/30 bg-success/10 text-success",
  "border-brand-line bg-brand-soft text-brand-ink",
  "border-line bg-surface text-muted",
];

export function isValidPlatformValue(value: string): boolean {
  return (
    value.length <= PLATFORM_VALUE_MAX_LENGTH &&
    PLATFORM_VALUE_PATTERN.test(value)
  );
}

/**
 * Tolerant reader for the stored `product_platforms` setting.
 * Returns null when the value is missing/invalid so callers can fall
 * back to the defaults; otherwise returns the valid, deduped list.
 */
export function normalizePlatforms(value: unknown): SupplierPlatform[] | null {
  if (!Array.isArray(value)) return null;
  const seen = new Set<string>();
  const platforms: SupplierPlatform[] = [];
  for (const item of value) {
    let rawValue = "";
    let rawLabel = "";
    if (typeof item === "string") {
      rawValue = item;
      rawLabel = item;
    } else if (item && typeof item === "object") {
      const record = item as { value?: unknown; label?: unknown };
      rawValue = typeof record.value === "string" ? record.value : "";
      rawLabel = typeof record.label === "string" ? record.label : rawValue;
    }
    const platformValue = rawValue.trim().toLowerCase();
    const label = rawLabel.trim() || platformValue;
    if (!isValidPlatformValue(platformValue)) continue;
    if (label.length === 0 || label.length > PLATFORM_LABEL_MAX_LENGTH) continue;
    if (seen.has(platformValue)) continue;
    seen.add(platformValue);
    platforms.push({ value: platformValue, label });
    if (platforms.length >= MAX_SUPPLIER_PLATFORMS) break;
  }
  return platforms.length > 0 ? platforms : null;
}

export function platformLabel(
  platforms: SupplierPlatform[],
  value: string
): string {
  const key = value.trim().toLowerCase();
  const match = platforms.find((platform) => platform.value.toLowerCase() === key);
  if (match) return match.label;
  if (LEGACY_PLATFORMS[value]) return LEGACY_PLATFORMS[value].label;
  const legacyKey = LEGACY_PLATFORMS[key];
  if (legacyKey) return legacyKey.label;
  return value;
}

export function platformBadgeClass(
  platforms: SupplierPlatform[],
  value: string
): string {
  const legacy = LEGACY_PLATFORMS[value] ?? LEGACY_PLATFORMS[value.trim().toLowerCase()];
  if (legacy) return legacy.badgeClass;
  const index = platforms.findIndex(
    (platform) => platform.value.toLowerCase() === value.trim().toLowerCase()
  );
  if (index === -1) return BADGE_CLASS_PALETTE[4]!;
  return BADGE_CLASS_PALETTE[index % (BADGE_CLASS_PALETTE.length - 1)]!;
}
