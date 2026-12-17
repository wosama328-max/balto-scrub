import { createHash } from "node:crypto";
import {
  ANALYTICS_EVENT_META_NAME,
  buildMetaCustomData,
  normalizeMetaPixelId,
  type ClientAnalyticsEventType,
  type MetaContentsItem,
  type MetaCustomData,
  type MetaStandardEventName,
} from "@/lib/meta/events";

/**
 * Meta Conversions API (server-side) helpers.
 *
 * SERVER ONLY — reads META_CAPI_ACCESS_TOKEN from the environment. The
 * token is never stored in the public `settings` table nor sent to the
 * browser. All user data is normalized + SHA-256 hashed as Meta requires.
 */

const DEFAULT_API_VERSION = "v23.0";
const API_VERSION_PATTERN = /^v\d+\.\d+$/;

export type MetaCapiConfig = {
  pixelId: string;
  accessToken: string;
  testEventCode: string | null;
  apiVersion: string;
};

/** Returns null when the token/pixel id are missing or invalid. */
export function getMetaCapiConfig(
  pixelId: string | null | undefined
): MetaCapiConfig | null {
  const normalizedPixelId = normalizeMetaPixelId(pixelId);
  const accessToken = process.env.META_CAPI_ACCESS_TOKEN?.trim();
  if (!normalizedPixelId || !accessToken) return null;

  const rawVersion = process.env.META_API_VERSION?.trim() || DEFAULT_API_VERSION;
  return {
    pixelId: normalizedPixelId,
    accessToken,
    testEventCode: process.env.META_TEST_EVENT_CODE?.trim() || null,
    apiVersion: API_VERSION_PATTERN.test(rawVersion)
      ? rawVersion
      : DEFAULT_API_VERSION,
  };
}

/* ---------------- hashing / normalization ---------------- */

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** Meta field normalization: trim, lowercase, collapse whitespace. */
export function hashMetaField(
  value: string | null | undefined
): string | null {
  const normalized = value?.trim().toLowerCase().replace(/\s+/g, " ");
  return normalized ? sha256(normalized) : null;
}

/** Egyptian phone → international digits (20xxxxxxxxxx) then SHA-256. */
export function normalizeMetaPhone(phone: string): string {
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("0020")) digits = digits.slice(2);
  if (digits.startsWith("20")) return digits;
  if (digits.startsWith("0")) return `20${digits.slice(1)}`;
  if (digits.length === 10) return `20${digits}`;
  return digits;
}

export function hashMetaPhone(
  phone: string | null | undefined
): string | null {
  const trimmed = phone?.trim();
  if (!trimmed) return null;
  const normalized = normalizeMetaPhone(trimmed);
  return normalized.length >= 8 ? sha256(normalized) : null;
}

export function splitMetaName(fullName: string): {
  first: string | null;
  last: string | null;
} {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { first: null, last: null };
  if (parts.length === 1) return { first: parts[0]!, last: null };
  return {
    first: parts[0]!,
    last: parts.slice(1).join(" "),
  };
}

/* ---------------- cookies / request context ---------------- */

type HeaderReader = { get(name: string): string | null };

export function readCookie(
  cookieHeader: string | null,
  name: string
): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const [rawKey, ...rest] = part.split("=");
    if (rawKey?.trim() !== name) continue;
    const value = rest.join("=").trim();
    if (!value) return null;
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  return null;
}

/** `_fbc` fallback built from a fresh click id: fb.1.<ms>.<fbclid>. */
export function buildMetaFbc(
  fbclid: string | null | undefined
): string | null {
  const clean = fbclid?.trim().slice(0, 300);
  return clean ? `fb.1.${Date.now()}.${clean}` : null;
}

export type MetaUserData = {
  em?: string[];
  ph?: string[];
  fn?: string[];
  ln?: string[];
  external_id?: string[];
  country?: string[];
  client_ip_address?: string;
  client_user_agent?: string;
  fbp?: string;
  fbc?: string;
};

export function buildMetaUserData(input: {
  ip?: string | null;
  userAgent?: string | null;
  fbp?: string | null;
  fbc?: string | null;
  visitorId?: string | null;
  email?: string | null;
  phone?: string | null;
  fullName?: string | null;
  country?: string | null;
}): MetaUserData {
  const userData: MetaUserData = {};

  const ip = input.ip?.split(",")[0]?.trim();
  if (ip) userData.client_ip_address = ip.slice(0, 64);
  if (input.userAgent) {
    userData.client_user_agent = input.userAgent.slice(0, 500);
  }
  if (input.fbp?.trim()) userData.fbp = input.fbp.trim().slice(0, 200);
  if (input.fbc?.trim()) userData.fbc = input.fbc.trim().slice(0, 400);

  const externalId = hashMetaField(input.visitorId);
  if (externalId) userData.external_id = [externalId];

  const email = hashMetaField(input.email);
  if (email) userData.em = [email];

  const phone = hashMetaPhone(input.phone);
  if (phone) userData.ph = [phone];

  if (input.fullName) {
    const { first, last } = splitMetaName(input.fullName);
    const hashedFirst = hashMetaField(first);
    const hashedLast = hashMetaField(last);
    if (hashedFirst) userData.fn = [hashedFirst];
    if (hashedLast) userData.ln = [hashedLast];
  }

  const country = hashMetaField(input.country ?? "eg");
  if (country) userData.country = [country];

  return userData;
}

/** Builds user_data from request headers (+ optional checkout fields). */
export function metaUserDataFromHeaders(
  headers: HeaderReader,
  options: {
    visitorId?: string | null;
    fbclid?: string | null;
    email?: string | null;
    phone?: string | null;
    fullName?: string | null;
  } = {}
): MetaUserData {
  const cookieHeader = headers.get("cookie");
  const fbc =
    readCookie(cookieHeader, "_fbc") ?? buildMetaFbc(options.fbclid);

  return buildMetaUserData({
    ip: headers.get("x-forwarded-for") ?? headers.get("x-real-ip"),
    userAgent: headers.get("user-agent"),
    fbp: readCookie(cookieHeader, "_fbp"),
    fbc,
    visitorId: options.visitorId,
    email: options.email,
    phone: options.phone,
    fullName: options.fullName,
    country: "eg",
  });
}

/* ---------------- Conversions API ---------------- */

export type MetaCapiEvent = {
  eventName: MetaStandardEventName;
  eventId: string;
  eventTime?: number;
  eventSourceUrl?: string;
  actionSource?: "website";
  userData: MetaUserData;
  customData?: MetaCustomData;
};

export type MetaCapiResult = { ok: true } | { ok: false; error: string };

/** Sends one event to the Conversions API. Never throws. */
export async function sendMetaCapiEvent(
  config: MetaCapiConfig,
  event: MetaCapiEvent
): Promise<MetaCapiResult> {
  const payload = {
    data: [
      {
        event_name: event.eventName,
        event_time: event.eventTime ?? Math.floor(Date.now() / 1000),
        event_id: event.eventId,
        event_source_url: event.eventSourceUrl,
        action_source: event.actionSource ?? "website",
        user_data: event.userData,
        ...(event.customData ? { custom_data: event.customData } : {}),
      },
    ],
    access_token: config.accessToken,
    ...(config.testEventCode
      ? { test_event_code: config.testEventCode }
      : {}),
  };

  const url = `https://graph.facebook.com/${config.apiVersion}/${config.pixelId}/events`;

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(5_000),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      return {
        ok: false,
        error: `meta ${response.status}: ${text.slice(0, 300)}`,
      };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "meta request failed",
    };
  }
}

/** Custom data for a tracked (non-purchase) analytics event. */
export function buildAnalyticsEventCustomData(input: {
  eventType: ClientAnalyticsEventType;
  productId?: string | null;
  productSlug?: string | null;
  value?: number | null;
  metadata?: Record<string, unknown> | null;
}): MetaCustomData | null {
  if (!ANALYTICS_EVENT_META_NAME[input.eventType]) return null;
  return buildMetaCustomData(input);
}

export function buildPurchaseCustomData(input: {
  orderNumber: string;
  total: number;
  contents: MetaContentsItem[];
}): MetaCustomData {
  const contents = input.contents.slice(0, 50);
  const value = Math.round(Math.max(0, input.total) * 100) / 100;
  return {
    value,
    currency: "EGP",
    content_ids: contents.map((item) => item.id),
    contents,
    content_type: "product",
    num_items: contents.reduce((sum, item) => sum + item.quantity, 0),
    order_id: input.orderNumber,
  };
}
