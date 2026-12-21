/**
 * Client-safe settings types & constants (no server imports).
 * The server-side data access lives in `src/lib/db/settings.ts`.
 */

import {
  DEFAULT_SHIPPING_CONFIG,
  type ShippingConfig,
} from "@/lib/shipping";
import {
  DEFAULT_PLATFORMS,
  type SupplierPlatform,
} from "@/lib/platforms";

export const HOME_SECTION_IDS = [
  "hero",
  "categories",
  "deals",
  "best_sellers",
  "category_showcase",
  "new_arrivals",
  "why_us",
  "faq",
  "cta",
] as const;

export type HomeSectionId = (typeof HOME_SECTION_IDS)[number];

export const HOME_SECTION_LABELS: Record<HomeSectionId, string> = {
  hero: "الواجهة الرئيسية (Hero)",
  categories: "التصنيفات",
  deals: "العروض والخصومات",
  best_sellers: "الأكثر مبيعًا",
  category_showcase: "تسوق حسب القسم",
  new_arrivals: "وصل حديثًا",
  why_us: "لماذا Bitora",
  faq: "الأسئلة الشائعة",
  cta: "دعوة للتسوق (CTA)",
};

export type HomeSectionSetting = { id: HomeSectionId; enabled: boolean };

/** "all" = show every active category; a number caps the homepage grid. */
export type HomeCategoriesCount = number | "all";

/** One homepage banner slide: image + optional destination link. */
export type BannerSlide = {
  image: string;
  /** Internal path (`/products/...`) or external `http(s)://` URL. */
  link: string | null;
};

export const BANNER_LINK_MAX_LENGTH = 500;

/** Internal paths or http(s) URLs only — blocks `javascript:` etc. */
export function isValidBannerLink(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > BANNER_LINK_MAX_LENGTH) return false;
  if (trimmed.startsWith("/")) return !trimmed.startsWith("//");
  return /^https?:\/\/\S+$/i.test(trimmed);
}

export function normalizeBannerLink(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return isValidBannerLink(trimmed) ? trimmed : null;
}

/** Accepts the new `{ image, link }` shape and legacy plain URL strings. */
export function normalizeBannerSlide(raw: unknown): BannerSlide | null {
  if (typeof raw === "string") {
    const image = raw.trim();
    return image.length > 0 ? { image, link: null } : null;
  }
  if (raw && typeof raw === "object") {
    const record = raw as { image?: unknown; link?: unknown };
    const image = typeof record.image === "string" ? record.image.trim() : "";
    if (!image) return null;
    return { image, link: normalizeBannerLink(record.link) };
  }
  return null;
}

export function normalizeBannerSlides(value: unknown): BannerSlide[] | null {
  if (!Array.isArray(value)) return null;
  return value
    .map(normalizeBannerSlide)
    .filter((slide): slide is BannerSlide => slide !== null);
}

/** Sample wide banner images shown until the admin uploads their own. */
export const DEFAULT_BANNER_IMAGES = [
  "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?q=80&w=1600&h=640&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1523275335684-37898b6baf30?q=80&w=1600&h=640&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1542291026-7eec264c27ff?q=80&w=1600&h=640&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1556228578-8c89e6adf883?q=80&w=1600&h=640&auto=format&fit=crop",
] as const;

export type StoreSettings = {
  maintenanceMode: boolean;
  maintenanceMessage: string;
  announcement: string | null;
  storePhone: string | null;
  storeEmail: string | null;
  whatsapp: string | null;
  facebookUrl: string | null;
  instagramUrl: string | null;
  shippingNote: string;
  homeSections: HomeSectionSetting[];
  /** صور بانر الصفحة الرئيسية — تُرفع من لوحة التحكم وتظهر بالعرض الكامل. */
  bannerImages: BannerSlide[];
  homeCategoriesCount: HomeCategoriesCount;
  /** بطاقة «العروض» الثابتة في قسم التصنيفات بالصفحة الرئيسية. */
  offersEnabled: boolean;
  /** صورة بطاقة العروض. null = صورة أول منتج عليه خصم. */
  offersImage: string | null;
  /** Meta Pixel ID (غير سري) — يُستخدم مع Meta Pixel و Conversions API. */
  metaPixelId: string | null;
  /** إعدادات الشحن: سعر موحد / حسب المحافظة / مجاني + حد الشحن المجاني. */
  shipping: ShippingConfig;
  /** منصات التوريد المتاحة في نموذج المنتج (قابلة للإضافة/الحذف من الإعدادات). */
  productPlatforms: SupplierPlatform[];
};

export const DEFAULT_HOME_SECTIONS: HomeSectionSetting[] =
  HOME_SECTION_IDS.map((id) => ({ id, enabled: true }));

export const DEFAULT_SETTINGS: StoreSettings = {
  maintenanceMode: false,
  maintenanceMessage:
    "نقوم حاليًا بتحديث المتجر لتقديم تجربة أفضل — هنرجع قريبًا.",
  announcement: null,
  storePhone: null,
  storeEmail: null,
  whatsapp: null,
  facebookUrl: null,
  instagramUrl: null,
  shippingNote: "شحن لكل محافظات مصر خلال 2-5 أيام عمل",
  homeSections: DEFAULT_HOME_SECTIONS,
  bannerImages: DEFAULT_BANNER_IMAGES.map((image) => ({ image, link: null })),
  homeCategoriesCount: "all",
  offersEnabled: true,
  offersImage: null,
  metaPixelId: null,
  shipping: DEFAULT_SHIPPING_CONFIG,
  productPlatforms: DEFAULT_PLATFORMS.map((platform) => ({ ...platform })),
};
