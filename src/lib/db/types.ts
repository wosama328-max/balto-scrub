/**
 * Database entity types (manual — matches sql/01_schema.sql).
 * Numeric columns are coerced to `number` in the mapper functions
 * (PostgREST may return numerics as strings in some configurations).
 */

import type { QuantityTier } from "@/lib/offers";

export type OrderStatus =
  | "pending"
  | "confirmed"
  | "preparing"
  | "shipped"
  | "delivered"
  | "cancelled";

/**
 * Dropshipping supplier platform key. Defaults are `tajer` / `safqa`,
 * and the admin can add more from /admin/settings (settings.product_platforms).
 */
export type ProductPlatform = string;

export type CategoryRow = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  image_url: string | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
};

export type ProductColorRow = {
  id: string;
  product_id: string;
  name: string;
  hex: string;
};

export type ProductRow = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  category_id: string | null;
  material: string | null;
  gender: string | null;
  fit: string | null;
  usage_note: string | null;
  price: number | string;
  old_price: number | string | null;
  is_active: boolean;
  featured: boolean;
  /** When true, orders containing only free-shipping products ship free. */
  free_shipping: boolean;
  /** Quantity bundle tiers: total price for an exact number of pieces. */
  quantity_tiers: unknown;
  /** Optional complementary product paired with this one at a bundle price. */
  bundle_product_id: string | null;
  bundle_price: number | string | null;
  created_at: string;
  updated_at: string;
};

export type ProductSourcingRow = {
  product_id: string;
  platform: ProductPlatform;
  cost_price: number | string;
  supplier_url: string | null;
  supplier_note: string | null;
};

export type ProductImageRow = {
  id: string;
  product_id: string;
  storage_path: string;
  alt: string | null;
  color: string | null;
  sort_order: number;
  created_at: string;
};

export type ProductVideoRow = {
  id: string;
  product_id: string;
  storage_path: string;
  title: string | null;
  sort_order: number;
  created_at: string;
};

export type ProductSizeRow = {
  id: string;
  product_id: string;
  size: string;
  stock: number;
};

export type SafkaRejectionReasonInfo = {
  key?: string;
  label_ar?: string;
  note?: string;
  type?: string;
};

export type OrderRow = {
  id: string;
  order_number: string;
  customer_name: string;
  phone: string;
  alternate_phone: string | null;
  governorate: string;
  city: string;
  address: string;
  notes: string | null;
  subtotal: number;
  shipping_fee: number;
  /** Actual courier cost snapshot (also set when shipping was waived). */
  shipping_cost: number;
  discount: number;
  coupon_code: string | null;
  total: number;
  status: OrderStatus;
  created_at: string;
  /** Safka order link + latest status pushed by Safka's orderHook. */
  safka_order_id: string | null;
  safka_serial_number: string | null;
  safka_status: string | null;
  safka_status_ar: string | null;
  safka_status_updated_at: string | null;
  safka_rejection_reason: SafkaRejectionReasonInfo | null;
  /** Short-lived claim lock + registration audit (see sql/19). */
  safka_claim_user_id: string | null;
  safka_claim_user_email: string | null;
  safka_claim_started_at: string | null;
  safka_claim_expires_at: string | null;
  safka_registered_by_email: string | null;
  safka_registered_at: string | null;
};

export type OrderItemRow = {
  id: string;
  order_id: string;
  product_id: string | null;
  product_name: string;
  product_slug: string | null;
  image_storage_path: string | null;
  size: string;
  color: string | null;
  quantity: number;
  unit_price: number;
  subtotal: number;
  cost_price?: number;
  platform?: ProductPlatform | null;
  supplier_url?: string | null;
};

/* ---------------- Domain (mapped) types ---------------- */

export type ProductSizeInfo = {
  id: string;
  size: string;
  stock: number;
};

export type ProductImageInfo = {
  id: string;
  url: string;
  storagePath: string;
  alt: string | null;
  /** Related product_colors.name; null = generic image for every color. */
  color: string | null;
  sortOrder: number;
};

export type ProductVideoInfo = {
  id: string;
  url: string;
  storagePath: string;
  title: string | null;
  sortOrder: number;
};

export type ProductColorInfo = {
  id: string;
  name: string;
  hex: string;
};

export type ProductSourcingInfo = {
  platform: ProductPlatform;
  /** Real supplier cost price (admin-only). */
  costPrice: number;
  supplierUrl: string | null;
  supplierNote: string | null;
};

export type CategoryInfo = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  /** Card image (full public URL); null = fall back to a product image. */
  imageUrl: string | null;
};

export type ProductSummary = {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
  price: number;
  oldPrice: number | null;
  hasDiscount: boolean;
  discountPercent: number;
  imageUrl: string | null;
  category: CategoryInfo | null;
  material: string | null;
  gender: string | null;
  fit: string | null;
  usageNote: string | null;
  sizes: { size: string; stock: number }[];
  colors: ProductColorInfo[];
  totalStock: number;
  inStock: boolean;
  isActive: boolean;
  featured: boolean;
  freeShipping: boolean;
  /** Admin-configured "buy N for X" offers. */
  quantityTiers: QuantityTier[];
  /** Recommended complementary product + combined bundle price. */
  bundleProductId: string | null;
  bundlePrice: number | null;
  /** Dropshipping platform/cost — populated in admin queries only. */
  sourcing: ProductSourcingInfo | null;
};

export type ProductDetails = ProductSummary & {
  description: string | null;
  images: ProductImageInfo[];
  videos: ProductVideoInfo[];
  updatedAt: string;
};

export type AdminOrder = OrderRow;

export type CustomerRow = {
  id: string;
  phone: string;
  full_name: string;
  governorate: string;
  city: string;
  address: string;
  orders_count: number;
  total_spent: number | string;
  first_order_at: string | null;
  last_order_at: string | null;
  notes: string | null;
  tags: string[];
  created_at: string;
  updated_at: string;
};

export type CustomerInfo = {
  id: string;
  phone: string;
  fullName: string;
  governorate: string;
  city: string;
  address: string;
  ordersCount: number;
  totalSpent: number;
  firstOrderAt: string | null;
  lastOrderAt: string | null;
  notes: string | null;
  tags: string[];
  createdAt: string;
  updatedAt: string;
};

export type CheckoutDraftItem = {
  productId: string;
  name: string;
  size: string;
  color: string | null;
  quantity: number;
  price: number;
  imageUrl: string | null;
};

/** A saved incomplete checkout (shown under /admin/abandoned-carts). */
export type CheckoutDraftInfo = {
  id: string;
  draftKey: string;
  status: "open" | "converted";
  fullName: string;
  phone: string;
  alternatePhone: string;
  governorate: string;
  city: string;
  address: string;
  notes: string;
  items: CheckoutDraftItem[];
  subtotal: number;
  convertedOrderNumber: string | null;
  convertedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type OrderWithItems = {
  order: OrderRow;
  items: OrderItemRow[];
};

export type DashboardStats = {
  totalOrders: number;
  pendingOrders: number;
  confirmedOrders: number;
  preparingOrders: number;
  shippedOrders: number;
  deliveredOrders: number;
  cancelledOrders: number;
  totalSales: number;
  totalCost: number;
  totalProfit: number;
  recentOrders: {
    id: string;
    order_number: string;
    customer_name: string;
    total: number;
    status: OrderStatus;
    created_at: string;
  }[];
  salesLast7Days: { day: string; total: number }[];
};
