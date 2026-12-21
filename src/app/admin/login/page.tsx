import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { AdminLoginForm } from "@/components/admin/login-form";
import { SITE } from "@/lib/constants";

export const metadata: Metadata = {
  title: "تسجيل دخول المسؤول",
  robots: { index: false, follow: false },
};

export default async function AdminLoginPage() {
  // Already signed in? Go straight to the dashboard.
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) redirect("/admin");

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-surface px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <Image
            src="/bitora-mark-v2.png"
            alt={`شعار ${SITE.name}`}
            width={64}
            height={64}
            className="size-16 rounded-lg object-contain"
            priority
          />
          <h1 className="mt-5 text-2xl font-bold">لوحة تحكم {SITE.name}</h1>
          <p className="mt-2 flex items-center gap-1.5 text-sm text-muted">
            <ShieldCheck className="size-4 text-brand-ink" aria-hidden />
            منطقة خاصة بالمشرفين فقط
          </p>
        </div>

        <AdminLoginForm />
      </div>
    </div>
  );
}
