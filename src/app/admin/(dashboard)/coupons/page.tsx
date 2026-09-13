import { createSupabaseServerClient } from "@/lib/supabase/server";
import { CouponsManager, type CouponRow } from "@/components/admin/coupons-manager";

export const dynamic = "force-dynamic";

type CouponDbRow = {
  id: string;
  code: string;
  type: string;
  value: number | string;
  min_subtotal: number | string;
  max_uses: number | null;
  used_count: number | string;
  is_active: boolean;
  expires_at: string | null;
};

function toNumber(v: number | string | null | undefined): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

export default async function AdminCouponsPage() {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("coupons")
    .select("*")
    .order("created_at", { ascending: false });

  const coupons: CouponRow[] = ((data ?? []) as CouponDbRow[]).map((row) => ({
    id: String(row.id),
    code: String(row.code),
    type: row.type === "percent" ? "percent" : "fixed",
    value: toNumber(row.value),
    minSubtotal: toNumber(row.min_subtotal),
    maxUses: row.max_uses === null ? null : Number(row.max_uses),
    usedCount: toNumber(row.used_count),
    isActive: Boolean(row.is_active),
    expiresAt: row.expires_at,
  }));

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">أكواد الخصم</h1>
        <p className="mt-1 text-sm text-muted">
          كوبونات يستخدمها العملاء في صفحة إتمام الطلب — الخصم يُحسب تلقائيًا
          ويُثبت على الطلب
        </p>
      </header>

      <CouponsManager coupons={coupons} />
    </div>
  );
}
