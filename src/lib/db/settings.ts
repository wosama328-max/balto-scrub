import { cache } from "react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  DEFAULT_HOME_SECTIONS,
  DEFAULT_SETTINGS,
  HOME_SECTION_IDS,
  normalizeBannerSlides,
  type BannerSlide,
  type HomeCategoriesCount,
  type HomeSectionSetting,
  type StoreSettings,
} from "@/lib/settings-shared";
import {
  DEFAULT_SHIPPING_CONFIG,
  MAX_FREE_SHIPPING_THRESHOLD,
  normalizeGovernorateFees,
  normalizeShippingAmount,
  normalizeShippingMode,
} from "@/lib/shipping";
import { normalizePlatforms } from "@/lib/platforms";

export {
  HOME_SECTION_IDS,
  HOME_SECTION_LABELS,
  DEFAULT_HOME_SECTIONS,
  DEFAULT_SETTINGS,
} from "@/lib/settings-shared";
export type {
  BannerSlide,
  HomeCategoriesCount,
  HomeSectionId,
  HomeSectionSetting,
  StoreSettings,
} from "@/lib/settings-shared";

type SettingsRow = { key: string; value: unknown };

function isHomeSectionId(value: unknown): value is HomeSectionSetting["id"] {
  return (
    typeof value === "string" &&
    (HOME_SECTION_IDS as readonly string[]).includes(value)
  );
}

function mergeSettings(rows: SettingsRow[]): StoreSettings {
  const map = new Map(rows.map((row) => [row.key, row.value]));

  const bool = (key: string, fallback: boolean): boolean =>
    typeof map.get(key) === "boolean" ? (map.get(key) as boolean) : fallback;

  const str = (key: string, fallback: string): string => {
    const value = map.get(key);
    return typeof value === "string" && value.trim().length > 0
      ? value
      : fallback;
  };

  const nullableStr = (key: string): string | null => {
    const value = map.get(key);
    return typeof value === "string" && value.trim().length > 0
      ? value.trim()
      : null;
  };

  // Home sections: stored order wins; any NEW section ids added in a
  // future app version are inserted (enabled) right after their nearest
  // preceding default section so they show up in a sensible spot.
  let homeSections: HomeSectionSetting[] = DEFAULT_HOME_SECTIONS;
  const raw = map.get("home_sections");
  if (Array.isArray(raw)) {
    const stored = raw.filter(
      (s): s is HomeSectionSetting =>
        typeof s === "object" &&
        s !== null &&
        isHomeSectionId((s as HomeSectionSetting).id) &&
        typeof (s as HomeSectionSetting).enabled === "boolean"
    );
    if (stored.length > 0) {
      const merged = stored.slice();
      const seen = new Set(merged.map((s) => s.id));
      DEFAULT_HOME_SECTIONS.forEach((section, defaultIndex) => {
        if (seen.has(section.id)) return;
        // Walk backwards through the default order to find the closest
        // section that already exists in the stored list.
        let insertAt: number | null = null;
        for (let i = defaultIndex - 1; i >= 0; i--) {
          const prevId = DEFAULT_HOME_SECTIONS[i]?.id;
          const pos = merged.findIndex((s) => s.id === prevId);
          if (pos !== -1) {
            insertAt = pos + 1;
            break;
          }
        }
        merged.splice(insertAt ?? 0, 0, section);
        seen.add(section.id);
      });
      homeSections = merged;
    }
  }

  // Homepage banner images: stored array wins (an empty array hides the
  // banner); a missing/invalid value falls back to the sample images.
  // Legacy plain-string arrays are upgraded to `{ image, link: null }`.
  let bannerImages: BannerSlide[] = [...DEFAULT_SETTINGS.bannerImages];
  const parsedBanners = normalizeBannerSlides(map.get("banner_images"));
  if (parsedBanners !== null) {
    bannerImages = parsedBanners;
  }

  // Homepage categories grid size: "all" (or anything invalid) means
  // no cap; a positive integer caps the grid at that many cards.
  let homeCategoriesCount: HomeCategoriesCount = "all";
  const rawCount = map.get("home_categories_count");
  if (typeof rawCount === "number" && Number.isInteger(rawCount) && rawCount >= 1) {
    homeCategoriesCount = rawCount;
  }

  // Meta Pixel ID: digits only; anything invalid is treated as unset.
  const rawMetaPixelId = nullableStr("meta_pixel_id");
  const metaPixelId =
    rawMetaPixelId && /^\d{10,20}$/.test(rawMetaPixelId)
      ? rawMetaPixelId
      : null;

  // Shipping: mode + flat fee + free-shipping threshold + per-governorate fees.
  const shippingFee =
    normalizeShippingAmount(map.get("shipping_fee")) ??
    DEFAULT_SHIPPING_CONFIG.flatFee;
  const freeShippingThreshold =
    normalizeShippingAmount(
      map.get("free_shipping_threshold"),
      MAX_FREE_SHIPPING_THRESHOLD
    ) ?? DEFAULT_SHIPPING_CONFIG.freeShippingThreshold;
  const shipping = {
    mode: normalizeShippingMode(map.get("shipping_mode")),
    flatFee: shippingFee,
    freeShippingThreshold,
    governorateFees: normalizeGovernorateFees(map.get("governorate_fees")),
  };

  // Supplier platforms: admin-managed list; missing/invalid falls back
  // to the built-in defaults (تاجر / صفقة).
  const productPlatforms =
    normalizePlatforms(map.get("product_platforms")) ??
    DEFAULT_SETTINGS.productPlatforms.map((platform) => ({ ...platform }));

  return {
    maintenanceMode: bool("maintenance_mode", DEFAULT_SETTINGS.maintenanceMode),
    maintenanceMessage: str(
      "maintenance_message",
      DEFAULT_SETTINGS.maintenanceMessage
    ),
    announcement: nullableStr("announcement"),
    storePhone: nullableStr("store_phone"),
    storeEmail: nullableStr("store_email"),
    whatsapp: nullableStr("whatsapp"),
    facebookUrl: nullableStr("facebook_url"),
    instagramUrl: nullableStr("instagram_url"),
    shippingNote: str("shipping_note", DEFAULT_SETTINGS.shippingNote),
    homeSections,
    bannerImages,
    homeCategoriesCount,
    offersEnabled: bool("offers_enabled", DEFAULT_SETTINGS.offersEnabled),
    offersImage: nullableStr("offers_image"),
    metaPixelId,
    shipping,
    productPlatforms,
  };
}

/**
 * Reads store settings. NEVER throws: if the settings table is
 * unreachable, defaults are returned so the storefront keeps
 * working (fail-open by design — settings are enhancements, not
 * dependencies).
 */
export const getStoreSettings = cache(async (): Promise<StoreSettings> => {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("settings")
      .select("key, value");

    if (error) throw new Error(error.message);
    return mergeSettings((data ?? []) as SettingsRow[]);
  } catch (err) {
    console.error("[settings] falling back to defaults:", err);
    return DEFAULT_SETTINGS;
  }
});

/**
 * Admin-only health check: is the settings table present and
 * readable? Used to show a proactive warning on /admin/settings
 * instead of failing at save time.
 */
export async function checkSettingsTableAdmin(): Promise<{
  ok: boolean;
  error?: string;
}> {
  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.from("settings").select("key").limit(1);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "unknown error",
    };
  }
}
