/**
 * Client-safe settings types & constants (no server imports).
 * The server-side data access lives in `src/lib/db/settings.ts`.
 */

export const HOME_SECTION_IDS = [
  "hero",
  "best_sellers",
  "categories",
  "new_arrivals",
  "why_us",
  "cta",
] as const;

export type HomeSectionId = (typeof HOME_SECTION_IDS)[number];

export const HOME_SECTION_LABELS: Record<HomeSectionId, string> = {
  hero: "بانر صور المنتجات",
  best_sellers: "الأكثر مبيعًا",
  categories: "التصنيفات",
  new_arrivals: "وصل حديثًا",
  why_us: "لماذا bitora",
  cta: "دعوة للتسوق (CTA)",
};

export type HomeSectionSetting = { id: HomeSectionId; enabled: boolean };

/** "all" = show every active category; a number caps the homepage grid. */
export type HomeCategoriesCount = number | "all";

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
  bannerImages: string[];
  homeCategoriesCount: HomeCategoriesCount;
  /** بطاقة «العروض» الثابتة في قسم التصنيفات بالصفحة الرئيسية. */
  offersEnabled: boolean;
  /** صورة بطاقة العروض. null = صورة أول منتج عليه خصم. */
  offersImage: string | null;
  /** Meta Pixel ID (غير سري) — يُستخدم مع Meta Pixel و Conversions API. */
  metaPixelId: string | null;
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
  bannerImages: [...DEFAULT_BANNER_IMAGES],
  homeCategoriesCount: "all",
  offersEnabled: true,
  offersImage: null,
  metaPixelId: null,
};
