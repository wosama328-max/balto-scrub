import { GOVERNORATES } from "@/lib/constants";
import type { SafkaPriceListItem } from "@/lib/safka/client";

/** Normalizes Arabic names for fuzzy comparison (hamza/ya/ta-marbuta/spaces). */
export function normalizeArabicName(value: string): string {
  return value
    .trim()
    .replace(/[\u064B-\u0652\u0640]/g, "") // diacritics + tatweel
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[^\u0600-\u06FFa-z0-9]/gi, "")
    .toLowerCase();
}

export function matchStoreGovernorate(
  safkaName: string | null | undefined,
  governorates: readonly string[] = GOVERNORATES
): string | null {
  const normalized = normalizeArabicName(safkaName ?? "");
  if (!normalized) return null;

  const exact = governorates.find((g) => normalizeArabicName(g) === normalized);
  if (exact) return exact;

  const partial = governorates.find((g) => {
    const candidate = normalizeArabicName(g);
    return candidate.includes(normalized) || normalized.includes(candidate);
  });
  return partial ?? null;
}

export type SafkaShippingSyncResult = {
  fees: Record<string, number>;
  matched: { safka: string; store: string; price: number }[];
  unmatched: { safka: string; price: number }[];
};

/**
 * Converts Safka's price list into bitora's `governorate_fees` map.
 * Only active items with a valid non-negative price are considered.
 */
export function buildGovernorateFeesFromPriceList(
  items: SafkaPriceListItem[]
): SafkaShippingSyncResult {
  const fees: Record<string, number> = {};
  const matched: SafkaShippingSyncResult["matched"] = [];
  const unmatched: SafkaShippingSyncResult["unmatched"] = [];

  for (const item of items ?? []) {
    if (!item || item.is_active === false) continue;
    const price = Number(item.price);
    if (!Number.isFinite(price) || price < 0) continue;
    const name = item.governorateNameAr || item.governorateName || item._id;
    if (!name) continue;
    const storeName = matchStoreGovernorate(name);
    if (!storeName) {
      unmatched.push({ safka: name, price });
      continue;
    }
    fees[storeName] = price;
    matched.push({ safka: name, store: storeName, price });
  }

  return { fees, matched, unmatched };
}

/** Finds the Safka price-list entry matching the store's governorate name. */
export function findSafkaPriceListItem(
  items: SafkaPriceListItem[] | null | undefined,
  governorateName: string | null | undefined
): SafkaPriceListItem | null {
  if (!Array.isArray(items) || !governorateName) return null;
  const storeGov = matchStoreGovernorate(governorateName);
  if (!storeGov) return null;
  return (
    items.find((item) => {
      if (!item || item.is_active === false) return false;
      const candidate = matchStoreGovernorate(
        item.governorateNameAr || item.governorateName || ""
      );
      return candidate === storeGov;
    }) ?? null
  );
}

/** Finds the Safka city inside a price-list item by Arabic/English name. */
export function findSafkaCity(
  item: SafkaPriceListItem | null | undefined,
  cityName: string | null | undefined
): { id: string; city_name_ar?: string; city_name_en?: string } | null {
  if (!item || !Array.isArray(item.cities) || !cityName) return null;
  const target = normalizeArabicName(cityName);
  if (!target) return null;

  const cities = item.cities.filter(
    (city) => city && (typeof city.id === "string" || typeof city.id === "number")
  );
  const exact = cities.find(
    (city) =>
      normalizeArabicName(city.city_name_ar ?? "") === target ||
      normalizeArabicName(city.city_name_en ?? "") === target
  );
  if (exact) return { ...exact, id: String(exact.id) };

  const partial = cities.find((city) => {
    const ar = normalizeArabicName(city.city_name_ar ?? "");
    const en = normalizeArabicName(city.city_name_en ?? "");
    return (
      (ar.length > 1 && (ar.includes(target) || target.includes(ar))) ||
      (en.length > 1 && (en.includes(target) || target.includes(en)))
    );
  });
  return partial ? { ...partial, id: String(partial.id) } : null;
}
