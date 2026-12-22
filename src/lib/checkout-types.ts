import type { ShippingMode } from "@/lib/shipping";
import type { BannerSlide } from "@/lib/settings-shared";
import type { QuantityTier } from "@/lib/offers";

export type QuoteUnavailableReason =
  | "PRODUCT_NOT_FOUND"
  | "PRODUCT_INACTIVE"
  | "SIZE_NOT_FOUND"
  | "OUT_OF_STOCK"
  | "COLOR_NOT_FOUND";

/** Server-authoritative line for the checkout summary. */
export type QuoteLine = {
  productId: string;
  size: string;
  color: string | null;
  quantity: number;
  name: string;
  slug: string;
  price: number;
  oldPrice: number | null;
  imageUrl: string | null;
  stock: number;
  available: boolean;
  reason?: QuoteUnavailableReason;
  lineSubtotal: number | null;
  /** Price before offer discounts (unitPrice × quantity). */
  regularSubtotal?: number | null;
  /** regularSubtotal − lineSubtotal. */
  discount?: number;
  /** Offer info echoed back so the local cart display stays in sync. */
  quantityTiers?: QuantityTier[];
  bundleProductId?: string | null;
  bundlePrice?: number | null;
  /** true when the product is marked as free shipping by the admin. */
  freeShipping: boolean;
};

export type CartQuote = {
  lines: QuoteLine[];
  subtotal: number;
  /** رسوم الشحن المحسوبة (0 = شحن مجاني / بدون شحن / فوق الحد). */
  shippingFee: number;
  /** الإجمالي النهائي قبل الكوبون. */
  total: number;
  allAvailable: boolean;
  /** وضع الشحن الحالي (من إعدادات الأدمن) — للتوضيح في صفحة الدفع. */
  shippingMode: ShippingMode;
  /** المحافظة المستخدمة في حساب الشحن (null = لم تُحدد بعد). */
  governorate: string | null;
  /** true عندما يتوقف إظهار الشحن على اختيار المحافظة في صفحة الدفع. */
  shippingPending: boolean;
};

/** نتيجة التحقق من كوبون خصم. */
export type AppliedCoupon = {
  code: string;
  discount: number;
  label: string;
};

export type CouponValidationResult =
  | { ok: true; coupon: AppliedCoupon }
  | { ok: false; error: string };

export type CreateOrderResult =
  | { ok: true; orderNumber: string; total: number; metaEventId: string }
  | {
      ok: false;
      error: string;
      fieldErrors?: Record<string, string>;
      /** Server error code (e.g. OUT_OF_STOCK, COUPON_INVALID) for UI recovery. */
      errorCode?: string;
    };

export type AdminLoginState = { error?: string };

export type ProductFormState = {
  status: "idle" | "error" | "success";
  message?: string;
  warning?: string;
  fieldErrors?: Record<string, string>;
};

export type ActionResult = { ok: true } | { ok: false; error: string };

/** Signed direct upload ticket for a new product video. */
export type PrepareProductVideoResult =
  | { ok: true; path: string; token: string }
  | { ok: false; error: string };

export type SettingsFormState = {
  status: "idle" | "error" | "success";
  message?: string;
  fieldErrors?: Record<string, string>;
  /** Saved banner slides — echoed back so the form stays in sync. */
  bannerImages?: BannerSlide[];
  /** Saved offers-card image URL — echoed back so the form stays in sync. */
  offersImage?: string | null;
};

export type CategoryFormState = {
  status: "idle" | "error" | "success";
  message?: string;
  fieldErrors?: Record<string, string>;
};
