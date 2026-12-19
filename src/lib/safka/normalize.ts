import { slugify } from "@/lib/slugify";
import type { SafkaProduct, SafkaProductProperty } from "@/lib/safka/client";

/** Normalized product ready for the `safka_upsert_product` RPC. */
export type SafkaNormalizedProperty = {
  propertyId: string | null;
  key: string;
  /** Store option label (<= 10 chars, unique per product). */
  size: string;
  cost: number;
  salePrice: number | null;
  isAvailable: boolean;
};

export type SafkaNormalizedProduct = {
  safka_product_id: string;
  barcode: string | null;
  name: string;
  slug: string;
  description: string | null;
  price: number;
  old_price: number | null;
  is_active: boolean;
  category_id: string | null;
  cost_price: number;
  supplier_url: string | null;
  supplier_note: string | null;
  images: string[];
  sizes: { size: string; stock: number }[];
  properties: SafkaNormalizedProperty[];
  raw_product: SafkaProduct;
};

export type SafkaPricingMode = "suggested" | "margin";

export type SafkaNormalizeOptions = {
  pricingMode?: SafkaPricingMode;
  marginPercent?: number;
  categoryId?: string | null;
};

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

/** Converts Arabic-Indic digits and Arabic decimal/thousands separators to latin. */
export function toLatinNumberString(value: string): string {
  return value
    .split("")
    .map((ch) => {
      const idx = ARABIC_DIGITS.indexOf(ch);
      return idx === -1 ? ch : String(idx);
    })
    .join("")
    .replace(/٫/g, ".")
    .replace(/٬/g, ",");
}

export function parseMoney(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value !== "string") return null;
  let text = toLatinNumberString(value).replace(/\s+/g, "");
  if (!text) return null;
  if (text.includes(",") && text.includes(".")) {
    // "1,250.75" -> commas are thousands separators.
    text = text.replace(/,/g, "");
  } else if (/^\d{1,3}(,\d{3})+$/.test(text)) {
    text = text.replace(/,/g, "");
  } else {
    // Decimal comma: "280,5" -> "280.5".
    text = text.replace(/,/g, ".");
  }
  const cleaned = text.replace(/[^\d.]/g, "");
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Extracts "سعر البيع المقترح 280 عمولتك 100" style hints from Safka's note. */
export function parseSafkaNote(note: unknown): {
  suggestedPrice: number | null;
  commission: number | null;
} {
  if (typeof note !== "string" || !note.trim()) {
    return { suggestedPrice: null, commission: null };
  }
  const text = note;
  const suggestedMatch = text.match(
    /سعر\s*البيع\s*المقترح\s*[:：]?\s*([0-9٠-٩]+(?:[.,٫][0-9٠-٩]+)?)/
  );
  const commissionMatch = text.match(
    /عمولت(?:ك|كم|ك\s*)?\s*[:：]?\s*([0-9٠-٩]+(?:[.,٫][0-9٠-٩]+)?)/
  );
  return {
    suggestedPrice: suggestedMatch ? parseMoney(suggestedMatch[1]) : null,
    commission: commissionMatch ? parseMoney(commissionMatch[1]) : null,
  };
}

function toStringOrEmpty(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function propertyLabel(
  property: SafkaProductProperty,
  index: number,
  used: Set<string>
): { size: string; key: string } {
  const key = toStringOrEmpty(property.key) || `خيار ${index + 1}`;
  const base = (key || `خيار ${index + 1}`).replace(/\s+/g, " ").slice(0, 10);
  let candidate = base;
  let counter = 2;
  while (used.has(candidate)) {
    const suffix = `-${counter}`;
    candidate = `${base.slice(0, Math.max(1, 10 - suffix.length))}${suffix}`;
    counter += 1;
  }
  used.add(candidate);
  return { size: candidate, key };
}

function mapProperties(
  raw: SafkaProduct
): { sizes: { size: string; stock: number }[]; properties: SafkaNormalizedProperty[] } {
  const list = Array.isArray(raw.properties) ? raw.properties : [];
  const used = new Set<string>();
  const properties: SafkaNormalizedProperty[] = [];
  const sizes: { size: string; stock: number }[] = [];

  list.forEach((property, index) => {
    if (!property || typeof property !== "object") return;
    const { size, key } = propertyLabel(property, index, used);
    const isAvailable = property.is_available !== false;
    const cost = Math.max(0, parseMoney(property.value) ?? 0);
    const sale = parseMoney(property.sale_price);
    properties.push({
      propertyId: toStringOrEmpty(property._id) || null,
      key,
      size,
      cost,
      salePrice: sale !== null && sale >= 0 ? round2(sale) : null,
      isAvailable,
    });
    sizes.push({ size, stock: isAvailable ? 100 : 0 });
  });

  if (sizes.length === 0) {
    sizes.push({ size: "قياسي", stock: raw.is_active === false ? 0 : 100 });
  }

  return { sizes, properties };
}

function collectImages(raw: SafkaProduct): string[] {
  const candidates: string[] = [];
  if (Array.isArray(raw.images)) candidates.push(...raw.images);
  if (typeof raw.image === "string") candidates.push(raw.image);
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of candidates) {
    if (typeof entry !== "string") continue;
    const url = entry.trim();
    if (!/^https?:\/\//i.test(url) || url.length > 500) continue;
    if (seen.has(url)) continue;
    seen.add(url);
    result.push(url);
    if (result.length >= 8) break;
  }
  return result;
}

function calcPrice(
  raw: SafkaProduct,
  cost: number,
  properties: SafkaNormalizedProperty[],
  options: SafkaNormalizeOptions
): number {
  const note = parseSafkaNote(raw.note);

  if (options.pricingMode === "margin") {
    const margin = Number(options.marginPercent);
    const percent = Number.isFinite(margin) && margin >= 0 ? margin : 0;
    const priced = round2(cost * (1 + percent / 100));
    return Math.max(0.01, cost > 0 ? Math.max(priced, cost) : priced || 0.01);
  }

  // "suggested" (default): prefer the suggested price in the note, then a
  // variant sale price, then cost + commission, then the raw cost.
  if (note.suggestedPrice !== null && note.suggestedPrice > 0) {
    return round2(note.suggestedPrice);
  }
  const variantPrices = properties
    .map((p) => p.salePrice)
    .filter((p): p is number => p !== null && p > 0);
  if (variantPrices.length > 0) {
    return round2(Math.min(...variantPrices));
  }
  const rawCommission = parseMoney(raw.commission);
  const commission =
    note.commission !== null && note.commission >= 0
      ? note.commission
      : rawCommission !== null && rawCommission >= 0
        ? rawCommission
        : 0;
  const withCommission = cost > 0 ? cost + commission : commission;
  if (withCommission > 0) return round2(withCommission);
  if (cost > 0) return round2(cost);
  return 0.01;
}

/**
 * Maps a Safka product payload to bitora's product shape.
 * Used by both the admin import action and the productHook webhook.
 */
export function normalizeSafkaProduct(
  raw: SafkaProduct,
  options: SafkaNormalizeOptions = {}
): SafkaNormalizedProduct {
  const id = toStringOrEmpty(raw._id);
  if (!id) throw new Error("Safka product is missing _id");

  const name = (toStringOrEmpty(raw.name) || id).slice(0, 120);
  const idSuffix = id.toLowerCase().replace(/[^a-z0-9]/g, "").slice(-6) || "item";
  const baseSlug = slugify(name).slice(0, 70);
  const slug = baseSlug ? `${baseSlug}-${idSuffix}` : `safka-${idSuffix}`;

  const cost = Math.max(0, parseMoney(raw.sale_price) ?? 0);
  const { sizes, properties } = mapProperties(raw);
  const price = calcPrice(raw, cost, properties, options);
  const descriptionRaw = toStringOrEmpty(raw.description).slice(0, 2000);
  const noteRaw = toStringOrEmpty(raw.note).slice(0, 300);
  const barcode = toStringOrEmpty(raw.barcode).slice(0, 100) || null;

  const categoryId =
    typeof options.categoryId === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      options.categoryId
    )
      ? options.categoryId
      : null;

  return {
    safka_product_id: id,
    barcode,
    name,
    slug,
    description: descriptionRaw || null,
    price,
    old_price: null,
    is_active: raw.is_active !== false,
    category_id: categoryId,
    cost_price: round2(cost),
    supplier_url: null,
    supplier_note: noteRaw || `كود صفقة: ${id}`,
    images: collectImages(raw),
    sizes,
    properties,
    raw_product: raw,
  };
}
