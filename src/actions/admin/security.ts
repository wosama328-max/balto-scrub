"use server";

import { createSupabaseServerClient } from "@/lib/supabase/server";

export type VerifyPasswordResult =
  | { status: "ok" }
  | { status: "wrong" }
  | { status: "not_set" }
  | { status: "error"; message: string };

/**
 * Verifies an operation password against public.admin_passwords
 * (via the SECURITY DEFINER RPC — the password itself never leaves
 * the database; anon has no read access to the table).
 *
 * Requires an authenticated admin session.
 */
export async function verifyOperationPasswordAction(
  purpose: string,
  password: string
): Promise<VerifyPasswordResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { status: "error", message: "غير مصرح لك بهذا الإجراء" };
  }

  const trimmed = password.trim();
  if (trimmed.length === 0) {
    return { status: "wrong" };
  }

  try {
    const { data, error } = await supabase.rpc("verify_admin_password", {
      p_purpose: purpose,
      p_password: trimmed,
    });

    if (error) {
      const raw = `${error.code ?? ""} ${error.message ?? ""}`;
      // RPC missing -> sql/06 not applied yet.
      if (/42P01|42883|does not exist|schema cache/i.test(raw)) {
        return {
          status: "error",
          message:
            "دالة التحقق غير موجودة — شغّل sql/06_visits_and_admin_password.sql في Supabase SQL Editor ثم أعد المحاولة",
        };
      }
      console.error("[security] verify rpc failed:", error.message);
      return { status: "error", message: "حدث خطأ أثناء التحقق — حاول مرة أخرى" };
    }

    if (data === "ok") return { status: "ok" };
    if (data === "not_set") return { status: "not_set" };
    return { status: "wrong" };
  } catch {
    return { status: "error", message: "حدث خطأ أثناء التحقق — حاول مرة أخرى" };
  }
}
