import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";
import { getStoreSettings } from "@/lib/db/settings";
import { getSiteUrl } from "@/lib/env";
import {
  ANALYTICS_EVENT_META_NAME,
  CLIENT_ANALYTICS_EVENT_TYPES,
  normalizeMetaPixelId,
} from "@/lib/meta/events";
import {
  buildAnalyticsEventCustomData,
  getMetaCapiConfig,
  metaUserDataFromHeaders,
  sendMetaCapiEvent,
} from "@/lib/meta/server";

export const dynamic = "force-dynamic";

const idSchema = z
  .string()
  .min(8)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/);

const optionalText = (max: number) =>
  z.string().trim().max(max).optional();

const trackSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("visit_start"),
    visitId: idSchema,
    visitorId: idSchema,
    landingPath: optionalText(200),
    referrer: optionalText(500),
    source: optionalText(100),
    medium: optionalText(100),
    campaign: optionalText(150),
    content: optionalText(150),
    term: optionalText(150),
    fbclid: optionalText(300),
    gclid: optionalText(300),
    deviceType: z.enum(["mobile", "tablet", "desktop"]).optional(),
    browser: optionalText(40),
    os: optionalText(40),
    screen: optionalText(20),
    language: optionalText(20),
    timezone: optionalText(60),
    referrerHost: optionalText(120),
  }),
  z.object({
    type: z.literal("visit_beat"),
    visitId: idSchema,
    visitorId: idSchema,
    durationSeconds: z.number().int().min(0).max(86_400),
  }),
  z.object({
    type: z.literal("pageview_start"),
    pageviewId: z.string().uuid(),
    visitId: idSchema,
    visitorId: idSchema,
    path: z.string().trim().min(1).max(300),
    title: optionalText(200),
    referrer: optionalText(500),
    productId: z.string().uuid().optional(),
    productSlug: z.string().trim().max(120).optional(),
  }),
  z.object({
    type: z.literal("pageview_update"),
    pageviewId: z.string().uuid(),
    visitId: idSchema,
    visitorId: idSchema,
    durationSeconds: z.number().int().min(0).max(86_400),
    maxScroll: z.number().int().min(0).max(100),
  }),
  z.object({
    type: z.literal("event"),
    eventId: z.string().uuid(),
    visitId: idSchema.optional(),
    visitorId: idSchema.optional(),
    eventType: z.enum(CLIENT_ANALYTICS_EVENT_TYPES),
    productId: z.string().uuid().optional(),
    productSlug: z.string().trim().max(120).optional(),
    path: optionalText(300),
    value: z.number().min(0).max(10_000_000).optional(),
    currency: z.string().trim().length(3).optional(),
    metadata: z.record(z.unknown()).optional(),
    metaEventId: z.string().trim().max(100).optional(),
    fbclid: z.string().trim().max(300).optional(),
  }),
]);

type TrackEventPayload = Extract<
  z.infer<typeof trackSchema>,
  { type: "event" }
>;

/**
 * Forwards a client event to the Meta Conversions API (best-effort).
 * The browser Pixel already fired with the same event id, so Meta
 * deduplicates the pair. Never affects the API response.
 */
async function forwardToMeta(
  data: TrackEventPayload,
  request: Request
): Promise<void> {
  if (!process.env.META_CAPI_ACCESS_TOKEN) return;

  try {
    const settings = await getStoreSettings();
    const pixelId =
      normalizeMetaPixelId(settings.metaPixelId) ??
      normalizeMetaPixelId(process.env.NEXT_PUBLIC_META_PIXEL_ID);
    const config = getMetaCapiConfig(pixelId);
    if (!config) return;

    const eventName = ANALYTICS_EVENT_META_NAME[data.eventType];
    if (!eventName) return;

    const customData = buildAnalyticsEventCustomData({
      eventType: data.eventType,
      productId: data.productId ?? null,
      productSlug: data.productSlug ?? null,
      value: data.value ?? null,
      metadata: data.metadata ?? null,
    });
    if (!customData) return;

    const path = data.path?.startsWith("/") ? data.path : "/";
    const result = await sendMetaCapiEvent(config, {
      eventName,
      eventId: data.metaEventId ?? data.eventId,
      eventSourceUrl: `${getSiteUrl()}${path}`,
      userData: metaUserDataFromHeaders(request.headers, {
        visitorId: data.visitorId,
        fbclid: data.fbclid,
      }),
      customData,
    });

    if (!result.ok) {
      console.error(`[meta] ${eventName} CAPI failed:`, result.error);
    }
  } catch (err) {
    console.error("[meta] CAPI forward failed:", err);
  }
}

/**
 * Unified anonymous tracking endpoint:
 * visits (start/beat), pageviews (start/update) and funnel events.
 *
 * Writes go through SECURITY DEFINER RPCs; the anon role never gets
 * direct table access (see migration 20261217200000).
 */
export async function POST(request: Request) {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  // A normal visitor: 1 visit start + a beat/15s + pageview updates.
  const limit = rateLimit(`track:${ip}`, 300, 60_000);
  if (!limit.ok) {
    return NextResponse.json(
      { error: "too many requests" },
      {
        status: 429,
        headers: { "retry-after": String(limit.retryAfterSeconds) },
      }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const parsed = trackSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid payload" }, { status: 400 });
  }

  const data = parsed.data;
  const supabase = await createSupabaseServerClient();

  if (data.type === "visit_start") {
    const { error } = await supabase.rpc("track_visit_start", {
      p_visit_id: data.visitId,
      p_visitor_id: data.visitorId,
      p_landing_path: data.landingPath ?? null,
      p_referrer: data.referrer ?? null,
      p_source: data.source ?? null,
      p_medium: data.medium ?? null,
      p_campaign: data.campaign ?? null,
      p_content: data.content ?? null,
      p_term: data.term ?? null,
      p_fbclid: data.fbclid ?? null,
      p_gclid: data.gclid ?? null,
      p_device_type: data.deviceType ?? null,
      p_browser: data.browser ?? null,
      p_os: data.os ?? null,
      p_screen: data.screen ?? null,
      p_language: data.language ?? null,
      p_timezone: data.timezone ?? null,
      p_referrer_host: data.referrerHost ?? null,
    });

    if (error) {
      console.error("[track] visit_start failed:", error.message);
      return NextResponse.json({ error: "db error" }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  if (data.type === "visit_beat") {
    const { error } = await supabase.rpc("track_visit_beat", {
      p_visit_id: data.visitId,
      p_visitor_id: data.visitorId,
      p_duration_seconds: data.durationSeconds,
    });

    if (error) {
      console.error("[track] visit_beat failed:", error.message);
      return NextResponse.json({ error: "db error" }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  if (data.type === "pageview_start") {
    const { error } = await supabase.rpc("track_pageview", {
      p_event: "start",
      p_pageview_id: data.pageviewId,
      p_visit_id: data.visitId,
      p_visitor_id: data.visitorId,
      p_path: data.path,
      p_title: data.title ?? null,
      p_referrer: data.referrer ?? null,
      p_product_id: data.productId ?? null,
      p_product_slug: data.productSlug ?? null,
      p_duration_seconds: 0,
      p_max_scroll: 0,
    });

    if (error) {
      console.error("[track] pageview_start failed:", error.message);
      return NextResponse.json({ error: "db error" }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  if (data.type === "pageview_update") {
    const { error } = await supabase.rpc("track_pageview", {
      p_event: "update",
      p_pageview_id: data.pageviewId,
      p_visit_id: data.visitId,
      p_visitor_id: data.visitorId,
      p_path: null,
      p_title: null,
      p_referrer: null,
      p_product_id: null,
      p_product_slug: null,
      p_duration_seconds: data.durationSeconds,
      p_max_scroll: data.maxScroll,
    });

    if (error) {
      console.error("[track] pageview_update failed:", error.message);
      return NextResponse.json({ error: "db error" }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  // Behaviour / funnel event.
  const { error } = await supabase.rpc("track_analytics_event", {
    p_event_id: data.eventId,
    p_visit_id: data.visitId ?? null,
    p_visitor_id: data.visitorId ?? null,
    p_event_type: data.eventType,
    p_product_id: data.productId ?? null,
    p_product_slug: data.productSlug ?? null,
    p_path: data.path ?? null,
    p_value: data.value ?? null,
    p_currency: data.currency ?? "EGP",
    p_metadata: data.metadata ?? {},
    p_meta_event_id:
      ANALYTICS_EVENT_META_NAME[data.eventType] !== undefined
        ? (data.metaEventId ?? data.eventId)
        : null,
  });

  if (error) {
    console.error("[track] event failed:", error.message);
    return NextResponse.json({ error: "db error" }, { status: 500 });
  }

  await forwardToMeta(data, request);
  return NextResponse.json({ ok: true });
}
