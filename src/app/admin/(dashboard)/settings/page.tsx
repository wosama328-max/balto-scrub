import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import { getStoreSettings, checkSettingsTableAdmin } from "@/lib/db/settings";
import { getProductOptionsAdmin } from "@/lib/db/products";
import { SettingsForm } from "@/components/admin/settings-form";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  const [settings, tableCheck, products] = await Promise.all([
    getStoreSettings(),
    checkSettingsTableAdmin(),
    getProductOptionsAdmin().catch(() => []),
  ]);

  const capiEnabled = Boolean(process.env.META_CAPI_ACCESS_TOKEN?.trim());
  const testEventCodeSet = Boolean(
    process.env.META_TEST_EVENT_CODE?.trim()
  );

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">إعدادات المتجر</h1>
        <p className="mt-1 text-sm text-muted">
          تحكم كامل في الموقع: الصيانة، بيانات التواصل، التتبّع، وأقسام الصفحة
          الرئيسية
        </p>
      </header>

      {!tableCheck.ok ? (
        <div className="flex items-start gap-2.5 rounded-lg border border-danger/25 bg-danger/5 px-4 py-3 text-sm text-danger">
          <AlertTriangle className="mt-0.5 size-4.5 shrink-0" aria-hidden />
          <div>
            <p className="font-bold">جدول الإعدادات غير جاهز</p>
            <p className="mt-1 leading-6 text-danger/90">
              شغّل <code dir="ltr" className="font-mono text-xs">sql/01_schema.sql</code>{" "}
              مرة أخرى في Supabase SQL Editor (آمن للتكرار) لإنشاء جدول{" "}
              <code dir="ltr" className="font-mono text-xs">settings</code>{" "}
              وسياساته، ثم أعد تحميل هذه الصفحة.
            </p>
            <p className="mt-1 font-mono text-[11px] opacity-70" dir="ltr">
              {tableCheck.error}
            </p>
          </div>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="card-surface flex items-start gap-3 p-4">
          {capiEnabled ? (
            <CheckCircle2
              className="mt-0.5 size-5 shrink-0 text-success"
              aria-hidden
            />
          ) : (
            <XCircle
              className="mt-0.5 size-5 shrink-0 text-muted"
              aria-hidden
            />
          )}
          <div className="min-w-0">
            <p className="text-sm font-bold">Meta Conversions API (CAPI)</p>
            <p className="mt-1 text-xs leading-6 text-muted">
              {capiEnabled
                ? testEventCodeSet
                  ? "مفعّل + Test Event Code مضبوط — الأحداث تُختبر في Events Manager."
                  : "مفعّل — أحداث الطلبات والأحداث المهمة تُرسل من الخادم."
                : "غير مفعّل — أضف META_CAPI_ACCESS_TOKEN في .env.local ثم أعد تشغيل الخادم."}
            </p>
            <p className="mt-1 text-[11px] text-muted">
              Meta Pixel ID:{" "}
              {settings.metaPixelId ? (
                <span className="font-mono" dir="ltr">
                  {settings.metaPixelId}
                </span>
              ) : (
                "غير مضبوط"
              )}
            </p>
          </div>
        </div>

        <Link
          href="/admin/analytics"
          className="card-surface flex items-start gap-3 p-4 transition-colors hover:border-brand-line"
        >
          <Activity className="mt-0.5 size-5 shrink-0 text-brand-ink" aria-hidden />
          <div className="min-w-0">
            <p className="text-sm font-bold">تحليلات الزوار والإعلانات</p>
            <p className="mt-1 text-xs leading-6 text-muted">
              مدة البقاء، الصفحات، المنتجات الأكثر مشاهدة، السلة، الطلبات،
              والمصادر والحملات الإعلانية.
            </p>
          </div>
        </Link>
      </div>

      <SettingsForm initial={settings} products={products} />
    </div>
  );
}
