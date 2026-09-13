import type { OrderStatus } from "@/lib/db/types";

export const SITE = {
  name: "بالطو واسكراب",
  nameLatin: "BALTO & SCRUB",
  tagline: "ملابس طبية تجمع بين الراحة والمظهر الاحترافي",
  description:
    "بالطو واسكراب — متجر متخصص في الملابس الطبية: بالطو أطباء، اسكراب، ويونيفورمات طبية بخامات مريحة وجودة تناسب يوم العمل. دفع عند الاستلام وشحن لكل محافظات مصر.",
  contactEmail: "info@baltoscrub.com",
} as const;

export const ORDER_STATUSES: OrderStatus[] = [
  "pending",
  "confirmed",
  "preparing",
  "shipped",
  "delivered",
  "cancelled",
];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: "جديد",
  confirmed: "مؤكد",
  preparing: "قيد التجهيز",
  shipped: "تم الشحن",
  delivered: "مكتمل",
  cancelled: "ملغي",
};

/** Order numbers look like BS-100001 */
export const ORDER_NUMBER_PATTERN = /^BS-\d{6}$/;

/** Egyptian governorates (27) */
export const GOVERNORATES = [
  "القاهرة",
  "الجيزة",
  "الإسكندرية",
  "القليوبية",
  "الدقهلية",
  "الشرقية",
  "الغربية",
  "المنوفية",
  "البحيرة",
  "كفر الشيخ",
  "دمياط",
  "بورسعيد",
  "الإسماعيلية",
  "السويس",
  "الفيوم",
  "بني سويف",
  "المنيا",
  "أسيوط",
  "سوهاج",
  "قنا",
  "الأقصر",
  "أسوان",
  "البحر الأحمر",
  "مطروح",
  "شمال سيناء",
  "جنوب سيناء",
  "الوادي الجديد",
] as const;

/** Standard medical-clothing sizes offered as quick presets in the admin form */
export const STANDARD_SIZES = ["XS", "S", "M", "L", "XL", "XXL"] as const;

/** Common medical clothing colors (presets in the admin form) */
export const COLOR_PRESETS = [
  { name: "أبيض", hex: "#FFFFFF" },
  { name: "كحلي", hex: "#1F3A5F" },
  { name: "أخضر", hex: "#2F9E77" },
  { name: "رمادي", hex: "#9CA3AF" },
  { name: "أسود", hex: "#1A1A1A" },
  { name: "وردي", hex: "#E8A0B4" },
  { name: "بنفسجي", hex: "#8B7BC7" },
  { name: "سماوي", hex: "#7FB3D5" },
] as const;

/** Suggested values for the product attribute fields (admin datalists) */
export const MATERIAL_PRESETS = [
  "قطن 100%",
  "بوليستر",
  "قطن / بوليستر",
  "ليكرا",
  "خامة ميديكال كومفورت",
] as const;

export const GENDER_PRESETS = ["رجالي", "نسائي", "يونيسكس"] as const;

export const FIT_PRESETS = ["Regular", "Slim", "Relaxed"] as const;

export const USAGE_PRESETS = [
  "مستشفيات",
  "معامل وتحاليل",
  "عيادات",
  "طب أسنان",
  "صيدليات",
  "جامعات طبية",
] as const;

export const MAX_QTY_PER_LINE = 10;
export const MAX_CART_LINES = 20;

/**
 * Shipping model (KEEP IN SYNC with sql/07_features.sql):
 * orders below the threshold pay a flat fee; above it, shipping is free.
 */
export const FREE_SHIPPING_THRESHOLD = 1000; // ج.م
export const SHIPPING_FEE = 50; // ج.م

/** Products at/below this total stock show the low-stock warning. */
export const LOW_STOCK_THRESHOLD = 5;

/** How often the admin dashboard re-checks for new orders (ms). */
export const ADMIN_PENDING_POLL_MS = 60_000;

export const STORAGE_BUCKET = "product-images";
