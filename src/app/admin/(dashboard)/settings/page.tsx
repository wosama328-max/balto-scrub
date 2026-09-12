import { AlertTriangle } from "lucide-react";
import { getStoreSettings, checkSettingsTableAdmin } from "@/lib/db/settings";
import { SettingsForm } from "@/components/admin/settings-form";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  const [settings, tableCheck] = await Promise.all([
    getStoreSettings(),
    checkSettingsTableAdmin(),
  ]);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">إعدادات المتجر</h1>
        <p className="mt-1 text-sm text-muted">
          تحكم كامل في الموقع: الصيانة، بيانات التواصل، وأقسام الصفحة الرئيسية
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

      <SettingsForm initial={settings} />
    </div>
  );
}
