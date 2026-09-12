"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";
import type { AdminLoginState } from "@/lib/checkout-types";

/**
 * Admin login runs through a server action (not the browser SDK) so we
 * can rate-limit attempts per IP. Supabase Auth sets the session cookies
 * on the server response; the middleware + admin layout enforce access.
 */
export async function adminLoginAction(
  _prev: AdminLoginState,
  formData: FormData
): Promise<AdminLoginState> {
  const headerList = await headers();
  const ip =
    headerList.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headerList.get("x-real-ip") ||
    "unknown";

  const limited = rateLimit(`login:${ip}`, 10, 10 * 60_000);
  if (!limited.ok) {
    return { error: "عدد محاولات كبير — يرجى الانتظار قليلًا ثم المحاولة مجددًا" };
  }

  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) {
    return { error: "يرجى إدخال البريد الإلكتروني وكلمة المرور" };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    // Generic message — never reveal whether the email exists.
    return { error: "بيانات تسجيل الدخول غير صحيحة" };
  }

  redirect("/admin");
}

export async function adminLogoutAction(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect("/admin/login");
}
