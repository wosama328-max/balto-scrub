import { createSupabaseServerClient } from "@/lib/supabase/server";

export type VisitStats = {
  /** عدد الزوار الفريدين (كل الفترة) */
  uniqueVisitors: number;
  /** إجمالي الزيارات (الجلسات) */
  totalVisits: number;
  /** زيارات اليوم */
  visitsToday: number;
  /** متوسط مدة الزيارة بالثواني (آخر 30 يوم) */
  avgDurationSeconds: number;
};

/**
 * Dashboard visitor numbers via the SECURITY DEFINER RPC
 * (admin-only inside; see sql/06_visits_and_admin_password.sql).
 *
 * Returns null when the table/RPC is missing (SQL file not applied
 * yet) so the dashboard can show "—" instead of crashing.
 */
export async function getVisitStats(): Promise<VisitStats | null> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("admin_visit_stats");
    if (error || !data) {
      console.error("[visits] stats rpc failed:", error?.message);
      return null;
    }

    const raw = data as Record<string, unknown>;
    const num = (key: string): number => {
      const n = Number(raw[key]);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    };

    return {
      uniqueVisitors: num("unique_visitors"),
      totalVisits: num("total_visits"),
      visitsToday: num("visits_today"),
      avgDurationSeconds: num("avg_duration_seconds"),
    };
  } catch (err) {
    console.error("[visits] stats failed:", err);
    return null;
  }
}
