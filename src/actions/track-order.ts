"use server";

import { headers } from "next/headers";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";
import { ORDER_NUMBER_PATTERN } from "@/lib/constants";
import type { OrderStatus } from "@/lib/db/types";

/* ------------------------------------------------------------
   Types (shared with the tracking UI)
   ------------------------------------------------------------ */

export type TrackOrderItem = {
  name: string;
  size: string;
  color: string | null;
  quantity: number;
  unitPrice: number;
  subtotal: number;
};

export type TrackedSafkaRejectionReason = {
  key?: string;
  label_ar?: string;
  note?: string;
  type?: string;
};

export type TrackedOrder = {
  orderNumber: string;
  status: OrderStatus;
  createdAt: string;
  subtotal: number;
  total: number;
  items: TrackOrderItem[];
  /** Detailed Safka shipment status pushed by orderHook (optional). */
  safkaStatus: string | null;
  safkaStatusAr: string | null;
  safkaStatusUpdatedAt: string | null;
  safkaRejectionReason: TrackedSafkaRejectionReason | null;
};

export type TrackOrderState = {
  status: "idle" | "error" | "success";
  message?: string;
  fieldErrors?: Record<string, string>;
  order?: TrackedOrder;
};

const PHONE_REGEX = /^01[0125][0-9]{8}$/;

function toNumber(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

export async function trackOrderAction(
  _prev: TrackOrderState,
  formData: FormData
): Promise<TrackOrderState> {
  // Abuse protection: 20 lookups per IP per 10 minutes.
  const headerList = await headers();
  const ip =
    headerList.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headerList.get("x-real-ip") ||
    "unknown";
  const limited = rateLimit(`track:${ip}`, 20, 10 * 60_000);
  if (!limited.ok) {
    return {
      status: "error",
      message: `عدد كبير من المحاولات — يرجى الانتظار ${Math.ceil(
        limited.retryAfterSeconds / 60
      )} دقيقة ثم المحاولة مجددًا`,
    };
  }

  const orderNumber = String(formData.get("orderNumber") ?? "")
    .trim()
    .toUpperCase();
  const phone = String(formData.get("phone") ?? "").trim();

  const fieldErrors: Record<string, string> = {};
  if (!ORDER_NUMBER_PATTERN.test(orderNumber)) {
    fieldErrors.orderNumber = "رقم الطلب بصيغة BT-XXXXXX (أو BS-XXXXXX للطلبات القديمة) — تجده في صفحة تأكيد الطلب";
  }
  if (!PHONE_REGEX.test(phone)) {
    fieldErrors.phone = "أدخل رقم الموبايل المستخدم في الطلب (11 رقمًا)";
  }
  if (Object.keys(fieldErrors).length > 0) {
    return {
      status: "error",
      message: "يرجى مراجعة البيانات المدخلة",
      fieldErrors,
    };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("track_order", {
    p_order_number: orderNumber,
    p_phone: phone,
  });

  if (error) {
    console.error("[track-order] rpc failed:", error.message);
    // Function missing: 03_functions.sql not (re)run on this database.
    if (/PGRST202|Could not find|does not exist/i.test(error.message)) {
      return {
        status: "error",
        message:
          "خدمة تتبع الطلبات غير مفعّلة بعد — شغّل sql/03_functions.sql مرة أخرى في Supabase SQL Editor ثم أعد المحاولة",
      };
    }
    return {
      status: "error",
      message: "تعذر البحث عن الطلب — حاول مرة أخرى بعد قليل",
    };
  }

  // null = no order matches this number+phone pair (same answer for
  // both cases so the lookup can't be probed).
  if (!data) {
    return {
      status: "error",
      message:
        "لم نجد طلبًا بهذه البيانات — تأكد من رقم الطلب ورقم الموبايل المستخدم في الطلب",
    };
  }

  const raw = data as Record<string, unknown>;
  const rawItems = Array.isArray(raw.items) ? raw.items : [];
  const rawReason = raw.safka_rejection_reason;
  const safkaRejectionReason: TrackedSafkaRejectionReason | null =
    rawReason && typeof rawReason === "object" && !Array.isArray(rawReason)
      ? (rawReason as TrackedSafkaRejectionReason)
      : null;

  const order: TrackedOrder = {
    orderNumber: String(raw.order_number ?? orderNumber),
    status: (raw.status as OrderStatus) ?? "pending",
    createdAt: String(raw.created_at ?? ""),
    subtotal: toNumber(raw.subtotal),
    total: toNumber(raw.total),
    safkaStatus:
      typeof raw.safka_status === "string" && raw.safka_status.trim()
        ? raw.safka_status
        : null,
    safkaStatusAr:
      typeof raw.safka_status_ar === "string" && raw.safka_status_ar.trim()
        ? raw.safka_status_ar
        : null,
    safkaStatusUpdatedAt:
      typeof raw.safka_status_updated_at === "string" &&
      raw.safka_status_updated_at.trim()
        ? raw.safka_status_updated_at
        : null,
    safkaRejectionReason,
    items: rawItems.map((item) => {
      const i = item as Record<string, unknown>;
      return {
        name: String(i.name ?? ""),
        size: String(i.size ?? ""),
        color: (i.color as string | null) ?? null,
        quantity: toNumber(i.quantity),
        unitPrice: toNumber(i.unit_price),
        subtotal: toNumber(i.subtotal),
      };
    }),
  };

  return { status: "success", order };
}
