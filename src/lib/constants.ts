import type { OrderStatus } from "@/lib/db/types";

export const SITE = {
  name: "Bitora",
  nameLatin: "BITORA",
  tagline: "متجرك الأول للمنتجات المميزة أونلاين",
  description:
    "Bitora — متجر إلكتروني يجمع لك منتجات مختارة بعناية من الإلكترونيات والمنزل والموضة والجمال وأكثر، بأسعار مناسبة ودفع عند الاستلام وشحن لكل محافظات مصر.",
  contactEmail: "info@bitora.com",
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

/** Order numbers look like BT-100001 (legacy orders may start with BS-) */
export const ORDER_NUMBER_PATTERN = /^(BS|BT)-\d{6}$/;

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

/** Quick size/option presets in the admin form */
export const STANDARD_SIZES = [
  "قياسي",
  "XS",
  "S",
  "M",
  "L",
  "XL",
  "XXL",
] as const;

/** Common color presets in the admin form */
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
  "بلاستيك",
  "معدن",
  "قطن",
  "بوليستر",
  "سيليكون",
  "خشب",
] as const;

export const GENDER_PRESETS = ["رجالي", "نسائي", "أطفال", "للجميع", "منزلي"] as const;

export const FIT_PRESETS = ["Regular", "Slim", "Relaxed", "عصري", "رياضي"] as const;

export const USAGE_PRESETS = [
  "الاستخدام اليومي",
  "المنزل والمطبخ",
  "السفر",
  "العمل",
  "الرياضة",
  "الهدايا",
] as const;

export const MAX_QTY_PER_LINE = 10;
export const MAX_CART_LINES = 20;

/**
 * Shipping model (KEEP IN SYNC with sql/07_features.sql + 08):
 * orders below the threshold pay a flat fee; above it, shipping is free.
 */
export const FREE_SHIPPING_THRESHOLD = 1000; // ج.م
export const SHIPPING_FEE = 50; // ج.م

/** Products at/below this total stock show the low-stock warning. */
export const LOW_STOCK_THRESHOLD = 5;

/** How often the admin dashboard re-checks for new orders (ms). */
export const ADMIN_PENDING_POLL_MS = 60_000;

/** Safka order registration lock: lease duration (seconds). */
export const ORDER_REGISTRATION_LEASE_SECONDS = 120;
/** How often an open order page renews the admin's registration lock. */
export const ORDER_REGISTRATION_HEARTBEAT_MS = 30_000;
/** How often an open order page checks for other admins' changes (near real-time). */
export const ORDER_REGISTRATION_POLL_MS = 1_500;

export const STORAGE_BUCKET = "product-images";
