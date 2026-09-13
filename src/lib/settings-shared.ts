/**
 * Client-safe settings types & constants (no server imports).
 * The server-side data access lives in `src/lib/db/settings.ts`.
 */

export const HOME_SECTION_IDS = [
  "hero",
  "categories",
  "best_sellers",
  "new_arrivals",
  "why_us",
  "cta",
] as const;

export type HomeSectionId = (typeof HOME_SECTION_IDS)[number];

export const HOME_SECTION_LABELS: Record<HomeSectionId, string> = {
  hero: "القسم الرئيسي (Hero)",
  categories: "التصنيفات",
  best_sellers: "الأكثر مبيعًا",
  new_arrivals: "وصل حديثًا",
  why_us: "لماذا بالطو واسكراب",
  cta: "دعوة للتسوق (CTA)",
};

export type HomeSectionSetting = { id: HomeSectionId; enabled: boolean };

/** "all" = show every active category; a number caps the homepage grid. */
export type HomeCategoriesCount = number | "all";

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
  /** Hero image URL (Supabase Storage public URL). null = best-seller fallback. */
  heroImage: string | null;
  homeCategoriesCount: HomeCategoriesCount;
  /** بطاقة «العروض» الثابتة في قسم التصنيفات بالصفحة الرئيسية. */
  offersEnabled: boolean;
  /** صورة بطاقة العروض. null = صورة أول منتج عليه خصم. */
  offersImage: string | null;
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
  heroImage: null,
  homeCategoriesCount: "all",
  offersEnabled: true,
  offersImage: null,
};
