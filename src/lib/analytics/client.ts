"use client";

import {
  ANALYTICS_EVENT_META_NAME,
  buildMetaCustomData,
  type ClientAnalyticsEventType,
} from "@/lib/meta/events";
import { trackMeta } from "@/lib/meta/pixel";
import {
  buildDataLayerEvent,
  pushDataLayer,
} from "@/lib/analytics/data-layer";

/**
 * Browser-side analytics client.
 *
 * Owns the anonymous visitor/session ids (localStorage + sessionStorage),
 * the first-touch attribution snapshot (UTM / fbclid / gclid / referrer /
 * device) and the small JSON calls to `/api/track`.
 *
 * All functions are fire-and-forget and never throw: tracking must not
 * affect the storefront.
 */

const VISITOR_KEY = "bs_vid"; // persistent visitor id
const VISIT_KEY = "bs_visit"; // browsing session (one visit)
const START_KEY = "bs_visit_start"; // session start timestamp (ms)
const ATTR_KEY = "bs_attr"; // first-touch attribution JSON
const ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

export type AnalyticsSession = {
  visitorId: string;
  visitId: string;
  isNewVisit: boolean;
  startedAt: number;
};

export type SessionAttribution = {
  landingPath: string;
  referrer: string | null;
  source: string | null;
  medium: string | null;
  campaign: string | null;
  content: string | null;
  term: string | null;
  fbclid: string | null;
  gclid: string | null;
  deviceType: "mobile" | "tablet" | "desktop";
  browser: string | null;
  os: string | null;
  screen: string | null;
  language: string | null;
  timezone: string | null;
  referrerHost: string | null;
};

let memoryVisitorId: string | null = null;
let memoryVisitId: string | null = null;
let memoryStartedAt = 0;
let memoryAttribution: SessionAttribution | null = null;

/* ---------------- ids ---------------- */

function newCompactId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().replace(/-/g, "");
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

/** RFC 4122 v4 UUID (used for pageview/event ids). */
export function newUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function storage(kind: "local" | "session"): Storage | null {
  try {
    return kind === "local" ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

function readRaw(kind: "local" | "session", key: string): string | null {
  const store = storage(kind);
  if (!store) return null;
  try {
    return store.getItem(key);
  } catch {
    return null;
  }
}

function writeRaw(kind: "local" | "session", key: string, value: string): void {
  const store = storage(kind);
  if (!store) return;
  try {
    store.setItem(key, value);
  } catch {
    /* private mode / quota — keep the in-memory fallback */
  }
}

function readStoredId(kind: "local" | "session", key: string): string | null {
  const value = readRaw(kind, key);
  return value && ID_PATTERN.test(value) ? value : null;
}

/* ---------------- session ---------------- */

export function ensureAnalyticsSession(): AnalyticsSession | null {
  if (typeof window === "undefined") return null;

  let visitorId = readStoredId("local", VISITOR_KEY) ?? memoryVisitorId;
  if (!visitorId) {
    visitorId = newCompactId();
    memoryVisitorId = visitorId;
    writeRaw("local", VISITOR_KEY, visitorId);
  }

  let visitId = readStoredId("session", VISIT_KEY) ?? memoryVisitId;
  let startedAt = memoryStartedAt;
  let isNewVisit = false;

  if (!visitId) {
    visitId = newCompactId();
    isNewVisit = true;
    startedAt = Date.now();
    memoryVisitId = visitId;
    writeRaw("session", VISIT_KEY, visitId);
    writeRaw("session", START_KEY, String(startedAt));
  } else {
    const storedStart = Number(readRaw("session", START_KEY));
    if (Number.isFinite(storedStart) && storedStart > 0) {
      startedAt = storedStart;
    } else if (!startedAt) {
      startedAt = Date.now();
      writeRaw("session", START_KEY, String(startedAt));
    }
    memoryStartedAt = startedAt;
  }

  return { visitorId, visitId, isNewVisit, startedAt };
}

/* ---------------- attribution ---------------- */

function clean(value: string | null | undefined, max: number): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function detectDevice(ua: string): SessionAttribution["deviceType"] {
  if (/ipad|tablet|playbook|silk/i.test(ua)) return "tablet";
  if (/mobi|iphone|ipod|android.*mobile|windows phone/i.test(ua)) {
    return "mobile";
  }
  return "desktop";
}

function detectBrowser(ua: string): string | null {
  if (/edg\//i.test(ua)) return "Edge";
  if (/opr\/|opera/i.test(ua)) return "Opera";
  if (/samsungbrowser/i.test(ua)) return "Samsung Internet";
  if (/firefox\//i.test(ua)) return "Firefox";
  if (/chrome\/|crios\//i.test(ua)) return "Chrome";
  if (/safari\//i.test(ua)) return "Safari";
  return null;
}

function detectOs(ua: string): string | null {
  if (/android/i.test(ua)) return "Android";
  if (/iphone|ipad|ipod/i.test(ua)) return "iOS";
  if (/windows/i.test(ua)) return "Windows";
  if (/mac os x|macintosh/i.test(ua)) return "macOS";
  if (/linux/i.test(ua)) return "Linux";
  return null;
}

function hostOf(referrer: string | null): string | null {
  if (!referrer) return null;
  try {
    return new URL(referrer).hostname.replace(/^www\./i, "").slice(0, 120);
  } catch {
    return null;
  }
}

function safeTimezone(): string | null {
  try {
    return clean(Intl.DateTimeFormat().resolvedOptions().timeZone, 60);
  } catch {
    return null;
  }
}

/** Builds the first-touch attribution snapshot from the landing page. */
export function buildSessionAttribution(): SessionAttribution | null {
  if (typeof window === "undefined") return null;

  const url = new URL(window.location.href);
  const params = url.searchParams;
  const referrer = clean(document.referrer, 500);
  const referrerHost = hostOf(referrer);

  const fbclid = clean(params.get("fbclid"), 300);
  const gclid = clean(params.get("gclid"), 300);

  let source = clean(params.get("utm_source"), 100);
  let medium = clean(params.get("utm_medium"), 100);
  if (!source && fbclid) {
    source = "meta";
    medium = medium ?? "paid_social";
  }
  if (!source && gclid) {
    source = "google";
    medium = medium ?? "cpc";
  }
  if (!source && referrerHost) {
    source = referrerHost;
    medium = medium ?? "referral";
  }
  if (!source) source = "direct";

  const ua = navigator.userAgent;
  const screen =
    typeof window.screen !== "undefined"
      ? `${window.screen.width}x${window.screen.height}`.slice(0, 20)
      : null;

  return {
    landingPath: `${url.pathname}${url.search}`.slice(0, 200),
    referrer,
    source,
    medium,
    campaign: clean(params.get("utm_campaign"), 150),
    content: clean(params.get("utm_content"), 150),
    term: clean(params.get("utm_term"), 150),
    fbclid,
    gclid,
    deviceType: detectDevice(ua),
    browser: detectBrowser(ua),
    os: detectOs(ua),
    screen,
    language: clean(navigator.language, 20),
    timezone: safeTimezone(),
    referrerHost,
  };
}

function readAttribution(): SessionAttribution | null {
  if (memoryAttribution) return memoryAttribution;
  const raw = readRaw("session", ATTR_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SessionAttribution>;
    if (typeof parsed !== "object" || parsed === null) return null;
    const attr: SessionAttribution = {
      landingPath:
        typeof parsed.landingPath === "string"
          ? parsed.landingPath.slice(0, 200)
          : "/",
      referrer: clean(parsed.referrer, 500),
      source: clean(parsed.source, 100),
      medium: clean(parsed.medium, 100),
      campaign: clean(parsed.campaign, 150),
      content: clean(parsed.content, 150),
      term: clean(parsed.term, 150),
      fbclid: clean(parsed.fbclid, 300),
      gclid: clean(parsed.gclid, 300),
      deviceType:
        parsed.deviceType === "mobile" || parsed.deviceType === "tablet"
          ? parsed.deviceType
          : "desktop",
      browser: clean(parsed.browser, 40),
      os: clean(parsed.os, 40),
      screen: clean(parsed.screen, 20),
      language: clean(parsed.language, 20),
      timezone: clean(parsed.timezone, 60),
      referrerHost: clean(parsed.referrerHost, 120),
    };
    memoryAttribution = attr;
    return attr;
  } catch {
    return null;
  }
}

function writeAttribution(attr: SessionAttribution): void {
  memoryAttribution = attr;
  try {
    writeRaw("session", ATTR_KEY, JSON.stringify(attr));
  } catch {
    /* ignore */
  }
}

/** Returns the stored attribution, capturing it on the first call. */
export function captureSessionAttribution(): SessionAttribution | null {
  const existing = readAttribution();
  if (existing) return existing;
  const built = buildSessionAttribution();
  if (built) writeAttribution(built);
  return built;
}

export function getStoredAttribution(): SessionAttribution | null {
  return readAttribution();
}

/* ---------------- transport ---------------- */

function postTrack(payload: Record<string, unknown>, beacon = false): void {
  if (typeof window === "undefined") return;
  try {
    const body = JSON.stringify(payload);
    if (beacon && typeof navigator.sendBeacon === "function") {
      const sent = navigator.sendBeacon(
        "/api/track",
        new Blob([body], { type: "application/json" })
      );
      if (sent) return;
    }
    void fetch("/api/track", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* tracking must never break the page */
  }
}

export function currentPath(): string {
  if (typeof window === "undefined") return "/";
  return `${window.location.pathname}${window.location.search}`.slice(0, 300);
}

/* ---------------- visits ---------------- */

export function sendVisitStart(
  session: AnalyticsSession,
  attr: SessionAttribution | null
): void {
  postTrack({
    type: "visit_start",
    visitId: session.visitId,
    visitorId: session.visitorId,
    landingPath: attr?.landingPath ?? undefined,
    referrer: attr?.referrer ?? undefined,
    source: attr?.source ?? undefined,
    medium: attr?.medium ?? undefined,
    campaign: attr?.campaign ?? undefined,
    content: attr?.content ?? undefined,
    term: attr?.term ?? undefined,
    fbclid: attr?.fbclid ?? undefined,
    gclid: attr?.gclid ?? undefined,
    deviceType: attr?.deviceType ?? undefined,
    browser: attr?.browser ?? undefined,
    os: attr?.os ?? undefined,
    screen: attr?.screen ?? undefined,
    language: attr?.language ?? undefined,
    timezone: attr?.timezone ?? undefined,
    referrerHost: attr?.referrerHost ?? undefined,
  });
}

export function sendVisitBeat(
  session: AnalyticsSession,
  durationSeconds: number,
  beacon = false
): void {
  const duration = Math.max(
    0,
    Math.min(86_400, Math.floor(durationSeconds))
  );
  postTrack(
    {
      type: "visit_beat",
      visitId: session.visitId,
      visitorId: session.visitorId,
      durationSeconds: duration,
    },
    beacon
  );
}

/* ---------------- pageviews ---------------- */

export function sendPageViewStart(input: {
  pageviewId: string;
  path: string;
  title?: string | null;
  productSlug?: string | null;
  productId?: string | null;
}): void {
  const session = ensureAnalyticsSession();
  if (!session) return;
  postTrack({
    type: "pageview_start",
    pageviewId: input.pageviewId,
    visitId: session.visitId,
    visitorId: session.visitorId,
    path: input.path.slice(0, 300),
    title: input.title?.slice(0, 200) || undefined,
    referrer: document.referrer
      ? document.referrer.slice(0, 500)
      : undefined,
    productSlug: input.productSlug ?? undefined,
    productId: input.productId ?? undefined,
  });
}

export function sendPageViewUpdate(
  input: {
    pageviewId: string;
    durationSeconds: number;
    maxScroll: number;
  },
  beacon = false
): void {
  const session = ensureAnalyticsSession();
  if (!session) return;
  postTrack(
    {
      type: "pageview_update",
      pageviewId: input.pageviewId,
      visitId: session.visitId,
      visitorId: session.visitorId,
      durationSeconds: Math.max(
        0,
        Math.min(86_400, Math.floor(input.durationSeconds))
      ),
      maxScroll: Math.max(0, Math.min(100, Math.round(input.maxScroll))),
    },
    beacon
  );
}

/* ---------------- behaviour events ---------------- */

export type TrackEventInput = {
  eventType: ClientAnalyticsEventType;
  productId?: string | null;
  productSlug?: string | null;
  path?: string | null;
  value?: number | null;
  metadata?: Record<string, unknown>;
};

/**
 * Records a funnel/behaviour event, firing the matching Meta Pixel event
 * with the same event id the server forwards to the Conversions API.
 */
export function trackAnalyticsEvent(input: TrackEventInput): void {
  if (typeof window === "undefined") return;

  const session = ensureAnalyticsSession();
  const eventId = newUuid();
  const metaName = ANALYTICS_EVENT_META_NAME[input.eventType];
  const metaData = buildMetaCustomData({
    eventType: input.eventType,
    productId: input.productId,
    productSlug: input.productSlug,
    value: input.value,
    metadata: input.metadata,
  });
  const attr = getStoredAttribution();

  if (metaName) {
    trackMeta(metaName, metaData ?? {}, eventId);
  }

  pushDataLayer(
    buildDataLayerEvent({
      eventType: input.eventType,
      productId: input.productId,
      productSlug: input.productSlug,
      value: input.value,
      metadata: input.metadata,
    })
  );

  postTrack({
    type: "event",
    eventId,
    visitId: session?.visitId,
    visitorId: session?.visitorId,
    eventType: input.eventType,
    productId: input.productId ?? undefined,
    productSlug: input.productSlug ?? undefined,
    path: (input.path ?? currentPath()).slice(0, 300),
    value:
      typeof input.value === "number" && Number.isFinite(input.value)
        ? Math.round(Math.max(0, input.value) * 100) / 100
        : undefined,
    currency: "EGP",
    metadata: input.metadata ?? {},
    metaEventId: metaName ? eventId : undefined,
    fbclid: attr?.fbclid ?? undefined,
  });
}
