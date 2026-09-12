import Link from "next/link";
import { AlertTriangle } from "lucide-react";

/**
 * Shown to ADMIN users only while maintenance mode is enabled,
 * so they can preview the store and remember to turn it off.
 */
export function MaintenanceBanner() {
  return (
    <div className="flex items-center justify-center gap-2 border-b border-warning/30 bg-warning/10 px-4 py-2.5 text-center text-xs font-semibold text-warning sm:text-sm">
      <AlertTriangle className="size-4 shrink-0" aria-hidden />
      وضع الصيانة مفعل — الزوار يشاهدون صفحة الصيانة
      <Link
        href="/admin/settings"
        className="underline underline-offset-4 hover:opacity-80"
      >
        إيقاف من الإعدادات
      </Link>
    </div>
  );
}
