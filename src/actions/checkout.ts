"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";
import {
  cartLineSchema,
  createOrderSchema,
  ORDER_ERROR_MESSAGES,
} from "@/lib/validation/checkout";
import { MAX_CART_LINES } from "@/lib/constants";
import {
  FREE_SHIPPING_THRESHOLD,
  SHIPPING_FEE,
} from "@/lib/constants";
import { sendOrderNotificationEmail } from "@/lib/email/send";
import { getStoreSettings } from "@/lib/db/settings";
import { formatDateTime, formatNumber, formatPrice } from "@/lib/format";
import type {
  CartLineInput,
  CreateOrderInput,
} from "@/lib/validation/checkout";
import type {
  CartQuote,
  CouponValidationResult,
  CreateOrderResult,
  QuoteLine,
  QuoteUnavailableReason,
} from "@/lib/checkout-types";
import { getProductImageUrl } from "@/lib/db/products";

/* ============================================================
   Cart quote — authoritative prices/stock for the checkout page.
   The cart in localStorage is display-only; this action is what
   the customer actually sees and confirms at checkout.
   ============================================================ */

type QuoteProductRow = {
  id: string;
  name: string;
  slug: string;
  price: number | string;
  old_price: number | string | null;
  is_active: boolean;
  product_images: { storage_path: string; sort_order: number; created_at: string }[];
  product_sizes: { size: string; stock: number }[];
  product_colors: { name: string; hex: string }[];
};

function toNumber(value: number | string | null | undefined): number {
  if (value === null || value === undefined) return 0;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function normalizeColor(color: string | null | undefined): string | null {
  const trimmed = (color ?? "").trim();
  return trimmed.length > 0 ? trimmed : null;
}

export async function getCartQuoteAction(
  lines: CartLineInput[]
): Promise<CartQuote> {
  const parsed = z
    .array(cartLineSchema)
    .min(1)
    .max(MAX_CART_LINES)
    .safeParse(lines);

  if (!parsed.success) {
    return {
      lines: [],
      subtotal: 0,
      shippingFee: 0,
      total: 0,
      allAvailable: false,
    };
  }

  const supabase = await createSupabaseServerClient();
  const ids = [...new Set(parsed.data.map((l) => l.productId))];

  const { data, error } = await supabase
    .from("products")
    .select(
      "id, name, slug, price, old_price, is_active, product_images(storage_path, sort_order, created_at), product_sizes(size, stock), product_colors(name, hex)"
    )
    .in("id", ids);

  if (error || !data) {
    throw new Error(`Failed to quote cart: ${error?.message ?? "no data"}`);
  }

  const products = new Map<string, QuoteProductRow>();
  for (const row of data as QuoteProductRow[]) {
    products.set(row.id, row);
  }

  const unavailable = (
    base: { productId: string; size: string; color: string | null; quantity: number },
    reason: QuoteUnavailableReason
  ): QuoteLine => ({
    ...base,
    name: "",
    slug: "",
    price: 0,
    oldPrice: null,
    imageUrl: null,
    stock: 0,
    available: false,
    reason,
    lineSubtotal: null,
  });

  const quoteLines: QuoteLine[] = parsed.data.map((line) => {
    const color = normalizeColor(line.color);
    const base = {
      productId: line.productId,
      size: line.size,
      color,
      quantity: line.quantity,
    };

    const product = products.get(line.productId);
    if (!product || !product.is_active) {
      return unavailable(base, "PRODUCT_NOT_FOUND");
    }

    if (color !== null) {
      const hasColor = product.product_colors.some(
        (c) => c.name.trim().toLowerCase() === color.toLowerCase()
      );
      if (!hasColor) {
        return unavailable(base, "COLOR_NOT_FOUND");
      }
    }

    const sizeRow = product.product_sizes.find((s) => s.size === line.size);
    if (!sizeRow) {
      return unavailable(base, "SIZE_NOT_FOUND");
    }

    const price = toNumber(product.price);
    const image =
      product.product_images
        ?.slice()
        .sort(
          (a, b) =>
            a.sort_order - b.sort_order ||
            a.created_at.localeCompare(b.created_at)
        )[0] ?? null;

    if (sizeRow.stock < line.quantity) {
      return {
        ...base,
        name: product.name,
        slug: product.slug,
        price,
        oldPrice: product.old_price === null ? null : toNumber(product.old_price),
        imageUrl: image ? getProductImageUrl(image.storage_path) : null,
        stock: sizeRow.stock,
        available: false,
        reason: "OUT_OF_STOCK",
        lineSubtotal: null,
      };
    }

    return {
      ...base,
      name: product.name,
      slug: product.slug,
      price,
      oldPrice: product.old_price === null ? null : toNumber(product.old_price),
      imageUrl: image ? getProductImageUrl(image.storage_path) : null,
      stock: sizeRow.stock,
      available: true,
      lineSubtotal: Math.round(price * line.quantity * 100) / 100,
    };
  });

  const allAvailable = quoteLines.every((l) => l.available);
  const subtotal = quoteLines.reduce(
    (sum, l) => sum + (l.lineSubtotal ?? 0),
    0
  );
  // Must mirror the create_order RPC (sql/07_features.sql).
  const shippingFee = subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : SHIPPING_FEE;

  return {
    lines: quoteLines,
    subtotal,
    shippingFee,
    total: subtotal + shippingFee,
    allAvailable,
  };
}

/* ============================================================
   Coupon validation — thin wrapper over the apply_coupon RPC
   (authoritative rules live in the database; see sql/07).
   ============================================================ */

export async function validateCouponAction(
  code: string,
  subtotal: number
): Promise<CouponValidationResult> {
  const headerList = await headers();
  const ip =
    headerList.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const limited = rateLimit(`coupon:${ip}`, 10, 60_000);
  if (!limited.ok) {
    return { ok: false, error: "عدد كبير من المحاولات — انتظر قليلًا ثم حاول مجددًا" };
  }

  const trimmed = String(code ?? "").trim().toUpperCase();
  if (trimmed.length < 3 || trimmed.length > 40 || !Number.isFinite(subtotal) || subtotal <= 0) {
    return { ok: false, error: "أدخل كود خصم صحيحًا" };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("apply_coupon", {
    p_code: trimmed,
    p_subtotal: subtotal,
  });

  if (error || !data) {
    const raw = error?.message ?? "";
    const [errorCode, detail] = raw.split(":");
    if (errorCode === "COUPON_MIN_SUBTOTAL") {
      const min = Number(detail);
      return {
        ok: false,
        error: Number.isFinite(min)
          ? `هذا الكود يحتاج سلة بقيمة ${formatPrice(min)} على الأقل`
          : "قيمة السلة أقل من الحد المطلوب لهذا الكود",
      };
    }
    const map: Record<string, string> = {
      COUPON_INVALID: "كود الخصم غير صحيح",
      COUPON_EXPIRED: "انتهت صلاحية كود الخصم",
      COUPON_EXHAUSTED: "كود الخصم استُخدم بالكامل",
    };
    return { ok: false, error: map[errorCode] ?? "تعذر تطبيق كود الخصم — حاول مرة أخرى" };
  }

  const raw = data as { code: string; type: string; value: number; discount: number };
  const label =
    raw.type === "percent"
      ? `خصم ${formatNumber(raw.value)}%`
      : `خصم ${formatPrice(raw.discount)}`;

  return {
    ok: true,
    coupon: {
      code: raw.code,
      discount: Number(raw.discount),
      label,
    },
  };
}

/* ============================================================
   Order creation.
   Flow: rate limit -> zod validation -> create_order RPC
   (server-side prices, row locks, stock decrement, all atomic)
   -> best-effort Resend email (never fails the order).
   ============================================================ */

type CreateOrderRpcResult = {
  order_id: string;
  order_number: string;
  subtotal: number;
  total: number;
  items: {
    name: string;
    size: string;
    color: string | null;
    quantity: number;
    unit_price: number;
    subtotal: number;
  }[];
};

function firstFieldErrors(error: z.ZodError): Record<string, string> {
  const flat = error.flatten().fieldErrors;
  const result: Record<string, string> = {};
  for (const [key, messages] of Object.entries(flat)) {
    const first = messages?.[0];
    if (first) result[key] = first;
  }
  return result;
}

export async function createOrderAction(
  input: CreateOrderInput & { website?: string; couponCode?: string | null }
): Promise<CreateOrderResult> {
  // Honeypot — humans never fill this hidden field.
  if (typeof input === "object" && input !== null && input.website) {
    return { ok: false, error: ORDER_ERROR_MESSAGES.ORDER_FAILED! };
  }

  // Maintenance mode — no new orders while the store is closed.
  const settings = await getStoreSettings();
  if (settings.maintenanceMode) {
    return {
      ok: false,
      error: "المتجر تحت الصيانة حاليًا — يرجى المحاولة لاحقًا",
    };
  }

  // Abuse protection: 5 order submissions per IP per 10 minutes.
  const headerList = await headers();
  const ip =
    headerList.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headerList.get("x-real-ip") ||
    "unknown";
  const limited = rateLimit(`order:${ip}`, 5, 10 * 60_000);
  if (!limited.ok) {
    return {
      ok: false,
      error: `عدد كبير من المحاولات — يرجى الانتظار ${Math.ceil(
        limited.retryAfterSeconds / 60
      )} دقيقة ثم المحاولة مجددًا`,
    };
  }

  const parsed = createOrderSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "يرجى التأكد من صحة البيانات المدخلة",
      fieldErrors: firstFieldErrors(parsed.error),
    };
  }

  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase.rpc("create_order", {
    p_customer_name: parsed.data.fullName,
    p_phone: parsed.data.phone,
    p_governorate: parsed.data.governorate,
    p_city: parsed.data.city,
    p_address: parsed.data.address,
    p_notes: parsed.data.notes?.trim() ? parsed.data.notes.trim() : null,
    p_items: parsed.data.items.map((i) => ({
      product_id: i.productId,
      size: i.size,
      color: normalizeColor(i.color),
      quantity: i.quantity,
    })),
    p_coupon_code:
      typeof input === "object" && input !== null
        ? String(input.couponCode ?? "").trim().toUpperCase() || null
        : null,
  });

  if (error || !data) {
    const raw = error?.message ?? "ORDER_FAILED";
    const [code, detail] = raw.split(":");
    const trimmedCode = (code ?? "").trim();

    if (trimmedCode === "OUT_OF_STOCK" && detail) {
      const [name, size] = detail.split("|");
      return {
        ok: false,
        error:
          name && size
            ? `الكمية المطلوبة من «${name.trim()}» بمقاس ${size.trim()} غير متوفرة حاليًا — يرجى تعديل السلة`
            : ORDER_ERROR_MESSAGES.OUT_OF_STOCK!,
      };
    }

    if (trimmedCode === "COUPON_MIN_SUBTOTAL") {
      return {
        ok: false,
        error:
          "الكود يحتاج سلة بقيمة أكبر — أزل الكوبون أو أضف منتجات ثم أعد المحاولة",
      };
    }

    return {
      ok: false,
      error:
        ORDER_ERROR_MESSAGES[trimmedCode] ?? ORDER_ERROR_MESSAGES.ORDER_FAILED!,
    };
  }

  const result = data as CreateOrderRpcResult;

  // Email is best-effort: a failure is logged but NEVER deletes/rolls
  // back the saved order.
  const emailResult = await sendOrderNotificationEmail({
    orderNumber: result.order_number,
    createdAtLabel: formatDateTime(new Date().toISOString()),
    customerName: parsed.data.fullName,
    phone: parsed.data.phone,
    governorate: parsed.data.governorate,
    city: parsed.data.city,
    address: parsed.data.address,
    notes: parsed.data.notes?.trim() || null,
    items: result.items.map((i) => ({
      name: i.name,
      size: i.size,
      color: i.color,
      quantity: i.quantity,
      unitPrice: toNumber(i.unit_price),
      subtotal: toNumber(i.subtotal),
    })),
    subtotal: toNumber(result.subtotal),
    total: toNumber(result.total),
  });

  if (!emailResult.ok) {
    console.error(
      `[order ${result.order_number}] saved successfully, but the notification email failed:`,
      emailResult.error
    );
  }

  return {
    ok: true,
    orderNumber: result.order_number,
    total: toNumber(result.total),
  };
}
