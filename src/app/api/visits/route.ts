import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const visitSchema = z.object({
  event: z.enum(["start", "beat"]),
  visitId: z.string().min(8).max(64).regex(/^[A-Za-z0-9_-]+$/),
  visitorId: z.string().min(8).max(64).regex(/^[A-Za-z0-9_-]+$/),
  durationSeconds: z.number().int().min(0).max(86400),
  landingPath: z.string().max(200).optional(),
  referrer: z.string().max(500).optional(),
});

/**
 * Visit tracker endpoint for anonymous storefront visitors.
 * Backed by public.site_visits with anon insert/update RLS policies
 * (see sql/06_visits_and_admin_password.sql).
 *
 * "start" inserts the visit row (first page of a browsing session);
 * "beat" refreshes duration/last_seen while the visitor stays. A
 * visit that never sends a beat keeps duration 0.
 */
export async function POST(request: Request) {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  // Generous: a normal visitor sends one "start" + a beat every 15s.
  const limit = rateLimit(`visits:${ip}`, 120, 60_000);
  if (!limit.ok) {
    return NextResponse.json(
      { error: "too many requests" },
      { status: 429, headers: { "retry-after": String(limit.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const parsed = visitSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid payload" }, { status: 400 });
  }
  const data = parsed.data;

  const supabase = await createSupabaseServerClient();

  if (data.event === "start") {
    const { error } = await supabase.from("site_visits").upsert(
      {
        visit_id: data.visitId,
        visitor_id: data.visitorId,
        landing_path: data.landingPath ?? null,
        referrer: data.referrer ?? null,
        duration_seconds: 0,
        entered_at: new Date().toISOString(),
        last_seen_at: new Date().toISOString(),
      },
      { onConflict: "visit_id", ignoreDuplicates: true }
    );
    if (error) {
      console.error("[visits] start failed:", error.message);
      return NextResponse.json({ error: "db error" }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  // "beat": only ever moves duration forward (client retries / clock
  // skew must not shrink a stored duration).
  const { error } = await supabase
    .from("site_visits")
    .update({
      duration_seconds: data.durationSeconds,
      last_seen_at: new Date().toISOString(),
    })
    .eq("visit_id", data.visitId)
    .lt("duration_seconds", data.durationSeconds);

  if (error) {
    console.error("[visits] beat failed:", error.message);
    return NextResponse.json({ error: "db error" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
