import type { OrderStatus } from "@/lib/db/types";

/** Safka order status -> Arabic label (from Safka Public API docs). */
export const SAFKA_ORDER_STATUS_LABELS: Record<string, string> = {
  pending: "معلق",
  preparing: "جار التحضير",
  printing: "جار الطباعة",
  shipped: "في الشحن",
  available: "تم التوصيل",
  collected: "تم التحصيل",
  skip: "جار الاسترجاع",
  holding: "مؤجل",
  ask_to_exchange: "طلب العميل الإستبدال",
  returned_exchange: "مرتجع الإستبدال",
  ask_to_return: "طلب العميل الإسترجاع",
  returned1: "مرتجع",
  returned2: "مرتجع بعد التسليم",
  declined1: "ملغي",
  declined2: "ملغي بعد التحضير",
};

/**
 * Maps a Safka order status onto bitora's canonical order status.
 * Returns null for transitional states where the bitora status should
 * stay as it is (the detailed Safka label is still stored and shown).
 */
export function mapSafkaStatusToStoreStatus(
  status: string | null | undefined
): OrderStatus | null {
  switch ((status ?? "").trim().toLowerCase()) {
    case "pending":
      return "pending";
    case "preparing":
    case "printing":
      return "preparing";
    case "shipped":
      return "shipped";
    case "available":
    case "collected":
      return "delivered";
    case "declined1":
    case "declined2":
    case "returned1":
    case "returned2":
      return "cancelled";
    case "skip":
    case "ask_to_exchange":
    case "returned_exchange":
    case "ask_to_return":
      return "shipped";
    case "holding":
      return null;
    default:
      return null;
  }
}

export type SafkaRejectionReason = {
  key?: string;
  label_ar?: string;
  note?: string;
  type?: "cancel" | "return" | string;
};

export type SafkaOrderWebhook = {
  event: string;
  order: {
    _id: string;
    status: string;
    status_ar: string | null;
    previous_status: string | null;
    serial_number: string | null;
    client_name: string | null;
    client_phone1: string | null;
    total: number | null;
    created_at: string | null;
    updated_at: string | null;
    customer_rejection_reason: SafkaRejectionReason | null;
  };
};

function asTrimmedString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

/**
 * Parses Safka's orderHook body:
 * `{ event: "order.status.updated", order: { _id, status, ... } }`
 * (also accepts a bare order object for robustness).
 */
export function parseSafkaOrderWebhook(payload: unknown): SafkaOrderWebhook | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return null;
  }
  const outer = payload as Record<string, unknown>;
  const inner =
    outer.order && typeof outer.order === "object" && !Array.isArray(outer.order)
      ? (outer.order as Record<string, unknown>)
      : outer;

  const id = asTrimmedString(inner._id);
  const serial = asTrimmedString(inner.serial_number);
  const status = asTrimmedString(inner.status);
  if ((!id && !serial) || !status) return null;

  const rawReason = inner.customer_rejection_reason;
  const reason =
    rawReason && typeof rawReason === "object" && !Array.isArray(rawReason)
      ? (rawReason as SafkaRejectionReason)
      : null;

  const totalNum = Number(inner.total);

  return {
    event:
      asTrimmedString(outer.event) ??
      (outer === inner ? "order.status.updated" : "order.status.updated"),
    order: {
      _id: id ?? serial ?? "",
      status,
      status_ar:
        asTrimmedString(inner.status_ar) ??
        SAFKA_ORDER_STATUS_LABELS[status.toLowerCase()] ??
        null,
      previous_status: asTrimmedString(inner.previous_status),
      serial_number: serial,
      client_name: asTrimmedString(inner.client_name),
      client_phone1: asTrimmedString(inner.client_phone1),
      total: Number.isFinite(totalNum) ? totalNum : null,
      created_at: asTrimmedString(inner.created_at),
      updated_at: asTrimmedString(inner.updated_at),
      customer_rejection_reason: reason,
    },
  };
}

export function buildSafkaWebhookUrls(siteUrl: string, secret: string) {
  const base = siteUrl.replace(/\/+$/, "");
  const encoded = encodeURIComponent(secret);
  return {
    productHook: `${base}/api/safka/product-hook?secret=${encoded}`,
    orderHook: `${base}/api/safka/order-hook?secret=${encoded}`,
    callbackAPI: `${base}/api/safka/callback?secret=${encoded}`,
    redirectUrl: `${base}/admin/safka?connected=1`,
  };
}

/**
 * Builds the Safka affiliate "connect" URL from the Integration flow docs.
 * Note: Safka's path is spelled `intergations` — kept exactly as documented.
 */
export function buildSafkaConnectUrl(input: {
  appName: string;
  siteUrl: string;
  secret: string;
}): string {
  const urls = buildSafkaWebhookUrls(input.siteUrl, input.secret);
  const url = new URL(
    "https://aff.safka-eg.com/intergations/apiSafkaKeys/connect"
  );
  url.searchParams.set("name", input.appName.trim() || "bitora");
  url.searchParams.set("redirectUrl", urls.redirectUrl);
  url.searchParams.set("productHook", urls.productHook);
  url.searchParams.set("orderHook", urls.orderHook);
  url.searchParams.set("callbackAPI", urls.callbackAPI);
  return url.toString();
}
