"use server";

import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";
import {
  cartLineSchema,
  createOrderSchema,
  ORDER_ERROR_MESSAGES,
} from "@/lib/validation/checkout";
import { GOVERNORATES, MAX_CART_LINES } from "@/lib/constants";
import { calcShippingFee, isShippingFreeForAll } from "@/lib/shipping";
import { sendOrderNotificationEmail } from "@/lib/email/send";
import { sendOrderTelegramNotification } from "@/lib/telegram/send";
import { getStoreSettings } from "@/lib/db/settings";
import { getSiteUrl } from "@/lib/env";
import { formatDateTime, formatNumber, formatPrice } from "@/lib/format";
import type { MetaContentsItem } from "@/lib/meta/events";
import {
  buildPurchaseCustomData,
  getMetaCapiConfig,
  metaUserDataFromHeaders,
  sendMetaCapiEvent,
} from "@/lib/meta/server";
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
import { pickImageForColor } from "@/lib/product-colors";
import {
  normalizeQuantityTiers,
  priceCartItems,
  roundMoney,
  type OfferProductInput,
} from "@/lib/offers";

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
  free_shipping: boolean;
  quantity_tiers?: unknown;
  bundle_product_id?: string | null;
  bundle_price?: number | string | null;
  product_images: {
    storage_path: string;
    sort_order: number;
    created_at: string;
    color?: string | null;
  }[];
  product_sizes: { size: string; stock: number }[];
  product_colors: { name: string; hex: string }[];
};

function offerFieldsForProduct(product: QuoteProductRow) {
  const quantityTiers = normalizeQuantityTiers(product.quantity_tiers);
  const bundleProductId =
    typeof product.bundle_product_id === "string" &&
    product.bundle_product_id.trim().length > 0 &&
    product.bundle_product_id.trim() !== product.id
      ? product.bundle_product_id.trim()
      : null;
  const rawBundlePrice =
    product.bundle_price === null || product.bundle_price === undefined
      ? null
      : Number(product.bundle_price);
  const bundlePrice =
    rawBundlePrice !== null &&
    Number.isFinite(rawBundlePrice) &&
    rawBundlePrice > 0
      ? roundMoney(rawBundlePrice)
      : null;
  return { quantityTiers, bundleProductId, bundlePrice };
}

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
  lines: CartLineInput[],
  governorate?: string | null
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
      shippingMode: "flat",
      governorate: null,
      shippingPending: false,
    };
  }

  const supabase = await createSupabaseServerClient();
  const ids = [...new Set(parsed.data.map((l) => l.productId))];

  const { data, error } = await supabase
    .from("products")
    .select(
      "id, name, slug, price, old_price, is_active, free_shipping, quantity_tiers, bundle_product_id, bundle_price, product_images(storage_path, sort_order, created_at, color), product_sizes(size, stock), product_colors(name, hex)"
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
    regularSubtotal: null,
    discount: 0,
    quantityTiers: [],
    bundleProductId: null,
    bundlePrice: null,
    freeShipping: false,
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
    const sortedImages = (product.product_images ?? [])
      .slice()
      .sort(
        (a, b) =>
          a.sort_order - b.sort_order ||
          a.created_at.localeCompare(b.created_at)
      );
    const image = pickImageForColor(sortedImages, color);
    const offers = offerFieldsForProduct(product);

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
        regularSubtotal: null,
        discount: 0,
        ...offers,
        freeShipping: Boolean(product.free_shipping),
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
      lineSubtotal: null,
      regularSubtotal: null,
      discount: 0,
      ...offers,
      freeShipping: Boolean(product.free_shipping),
    };
  });

  // Apply quantity tiers + complementary pair bundles across available lines.
  const availableIndexes: number[] = [];
  const pricingInputs: OfferProductInput[] = [];
  quoteLines.forEach((line, index) => {
    if (!line.available) return;
    availableIndexes.push(index);
    pricingInputs.push({
      productId: line.productId,
      quantity: line.quantity,
      unitPrice: line.price,
      quantityTiers: line.quantityTiers,
      bundleProductId: line.bundleProductId,
      bundlePrice: line.bundlePrice,
    });
  });
  const pricing = priceCartItems(pricingInputs);
  availableIndexes.forEach((lineIndex, pricingIndex) => {
    const priced = pricing.lines[pricingIndex]!;
    const line = quoteLines[lineIndex]!;
    quoteLines[lineIndex] = {
      ...line,
      lineSubtotal: priced.lineSubtotal,
      regularSubtotal: priced.regularSubtotal,
      discount: priced.discount,
    };
  });

  const allAvailable = quoteLines.every((l) => l.available);
  const subtotal = pricing.subtotal;

  // Shipping comes from the admin settings (must mirror create_order RPC
  // in sql/11_shipping_settings.sql).
  const settings = await getStoreSettings();
  const validGovernorate =
    typeof governorate === "string" &&
    (GOVERNORATES as readonly string[]).includes(governorate)
      ? governorate
      : null;
  // Whole order ships free only when EVERY line is a free-shipping product
  // (mirrored in create_order RPC — sql/15_free_shipping_profit_crm.sql).
  const allFreeShipping =
    allAvailable &&
    quoteLines.length > 0 &&
    quoteLines.every((l) => l.freeShipping);
  const shippingFee = allAvailable
    ? calcShippingFee(
        settings.shipping,
        subtotal,
        validGovernorate,
        allFreeShipping
      )
    : 0;
  const shippingPending =
    allAvailable &&
    settings.shipping.mode === "governorates" &&
    validGovernorate === null &&
    !isShippingFreeForAll(settings.shipping, subtotal, allFreeShipping);

  return {
    lines: quoteLines,
    subtotal,
    shippingFee,
    total: subtotal + shippingFee,
    allAvailable,
    shippingMode: settings.shipping.mode,
    governorate: validGovernorate,
    shippingPending,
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
  shipping_fee?: number;
  discount?: number;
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
  input: CreateOrderInput & {
    website?: string;
    couponCode?: string | null;
    /** Client analytics ids (optional, validated separately). */
    analytics?: {
      visitId?: string;
      visitorId?: string;
      fbclid?: string | null;
    };
  }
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
    p_alternate_phone: parsed.data.alternatePhone ?? null,
  });

  if (error || !data) {
    const raw = error?.message ?? "ORDER_FAILED";
    const [code, detail] = raw.split(":");
    const trimmedCode = (code ?? "").trim();

    if (trimmedCode === "OUT_OF_STOCK" && detail) {
      const [name, size] = detail.split("|");
      return {
        ok: false,
        errorCode: trimmedCode,
        error:
          name && size
            ? `الكمية المطلوبة من «${name.trim()}» بمقاس ${size.trim()} غير متوفرة حاليًا — يرجى تعديل السلة`
            : ORDER_ERROR_MESSAGES.OUT_OF_STOCK!,
      };
    }

    if (trimmedCode === "COUPON_MIN_SUBTOTAL") {
      return {
        ok: false,
        errorCode: trimmedCode,
        error:
          "الكود يحتاج سلة بقيمة أكبر — أزل الكوبون أو أضف منتجات ثم أعد المحاولة",
      };
    }

    return {
      ok: false,
      errorCode: trimmedCode || undefined,
      error:
        ORDER_ERROR_MESSAGES[trimmedCode] ?? ORDER_ERROR_MESSAGES.ORDER_FAILED!,
    };
  }

  const result = data as CreateOrderRpcResult;

  // Analytics identities are optional — invalid values are ignored.
  const analyticsParsed = orderAnalyticsSchema.safeParse(
    input.analytics ?? {}
  );
  const analytics = analyticsParsed.success ? analyticsParsed.data : {};
  const metaEventId = randomUUID();
  const total = toNumber(result.total);

  // The RPC returns items sorted by product/size/color, not input order.
  // Match each submitted line back to its RPC row (size + color + quantity)
  // so analytics/Meta content ids line up with the right prices and names.
  const rpcItems = Array.isArray(result.items) ? result.items : [];
  const usedRpcIndexes = new Set<number>();
  const matchedRpcItems = parsed.data.items.map((item) => {
    const color = normalizeColor(item.color);
    const index = rpcItems.findIndex(
      (rpcItem, rpcIndex) =>
        !usedRpcIndexes.has(rpcIndex) &&
        rpcItem.size === item.size &&
        (rpcItem.color ?? null) === color &&
        Number(rpcItem.quantity) === item.quantity
    );
    if (index === -1) return undefined;
    usedRpcIndexes.add(index);
    return rpcItems[index];
  });

  // Meta contents keep the submitted line order and prices from the RPC.
  const purchaseContents: MetaContentsItem[] = parsed.data.items.map(
    (item, index) => {
      const rpcItem = matchedRpcItems[index];
      return {
        id: item.productId,
        quantity: item.quantity,
        item_price:
          Math.round(Math.max(0, toNumber(rpcItem?.unit_price)) * 100) / 100,
      };
    }
  );

  // Best-effort analytics: purchase event row + Conversions API.
  const purchaseTracking = Promise.resolve(
    supabase.rpc("track_analytics_event", {
      p_event_id: metaEventId,
      p_visit_id: analytics.visitId ?? null,
      p_visitor_id: analytics.visitorId ?? null,
      p_event_type: "purchase",
      p_product_id:
        parsed.data.items.length === 1
          ? parsed.data.items[0]!.productId
          : null,
      p_product_slug: null,
      p_path: "/checkout",
      p_value: total,
      p_currency: "EGP",
      p_metadata: {
        orderNumber: result.order_number,
        orderId: result.order_id,
        items: parsed.data.items.map((item, index) => ({
          productId: item.productId,
          name: matchedRpcItems[index]?.name ?? null,
          size: item.size,
          color: item.color ?? null,
          quantity: item.quantity,
          unitPrice: purchaseContents[index]?.item_price ?? 0,
        })),
      },
      p_meta_event_id: metaEventId,
    })
  ).then(
    (res) => {
      if (res.error) {
        console.error(
          `[order ${result.order_number}] purchase analytics event failed:`,
          res.error.message
        );
      }
    },
    (err: unknown) => {
      console.error(
        `[order ${result.order_number}] purchase analytics event failed:`,
        err
      );
    }
  );

  const metaConfig = getMetaCapiConfig(
    settings.metaPixelId ?? process.env.NEXT_PUBLIC_META_PIXEL_ID
  );
  const metaPurchase = metaConfig
    ? sendMetaCapiEvent(metaConfig, {
        eventName: "Purchase",
        eventId: metaEventId,
        eventSourceUrl: `${getSiteUrl()}/checkout`,
        userData: metaUserDataFromHeaders(headerList, {
          visitorId: analytics.visitorId,
          fbclid: analytics.fbclid,
          phone: parsed.data.phone,
          fullName: parsed.data.fullName,
        }),
        customData: buildPurchaseCustomData({
          orderNumber: result.order_number,
          total,
          contents: purchaseContents,
        }),
      }).then((res) => {
        if (!res.ok) {
          console.error(
            `[order ${result.order_number}] Meta CAPI Purchase failed:`,
            res.error
          );
        }
      })
    : Promise.resolve();

  // Notifications (email + Telegram) are best-effort: a failure is
  // logged but NEVER deletes/rolls back the saved order.
  const notificationData = {
    orderNumber: result.order_number,
    createdAtLabel: formatDateTime(new Date().toISOString()),
    customerName: parsed.data.fullName,
    phone: parsed.data.phone,
    alternatePhone: parsed.data.alternatePhone ?? null,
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
    shippingFee:
      result.shipping_fee === undefined
        ? undefined
        : toNumber(result.shipping_fee),
    discount:
      result.discount === undefined ? undefined : toNumber(result.discount),
    total,
  };

  const [emailResult, telegramResult] = await Promise.all([
    sendOrderNotificationEmail(notificationData),
    sendOrderTelegramNotification(notificationData),
  ]);

  if (!emailResult.ok) {
    console.error(
      `[order ${result.order_number}] saved successfully, but the notification email failed:`,
      emailResult.error
    );
  }

  if (!telegramResult.ok && telegramResult.error !== "missing_telegram_config") {
    console.error(
      `[order ${result.order_number}] saved successfully, but the Telegram notification failed:`,
      telegramResult.error
    );
  }

  // Let best-effort tracking settle, but never fail the order because of it.
  await Promise.allSettled([purchaseTracking, metaPurchase]);

  return {
    ok: true,
    orderNumber: result.order_number,
    total,
    metaEventId,
  };
}

const orderAnalyticsSchema = z.object({
  visitId: z
    .string()
    .min(8)
    .max(64)
    .regex(/^[A-Za-z0-9_-]+$/)
    .optional(),
  visitorId: z
    .string()
    .min(8)
    .max(64)
    .regex(/^[A-Za-z0-9_-]+$/)
    .optional(),
  fbclid: z.string().trim().max(300).nullable().optional(),
});
