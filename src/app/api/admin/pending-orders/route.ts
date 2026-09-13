import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Admin-only: how many orders are still pending (the red badge in the
 * sidebar). Uses the admin_dashboard_stats RPC — no raw table reads.
 */
export async function GET() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const { data, error } = await supabase.rpc("admin_dashboard_stats");
  if (error || !data) {
    return NextResponse.json({ error: "stats unavailable" }, { status: 503 });
  }

  const pending = Number((data as Record<string, unknown>).pending_orders);
  return NextResponse.json({
    pending: Number.isFinite(pending) && pending >= 0 ? pending : 0,
  });
}
