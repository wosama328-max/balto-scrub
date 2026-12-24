"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getStoreDayRange } from "@/lib/format";
import type { ActionResult } from "@/lib/checkout-types";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function requireAdmin() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, authorized: Boolean(user) };
}

function revalidateCoupons() {
  revalidatePath("/admin/coupons");
}

export type CouponFormState = {
  status: "idle" | "error" | "success";
  message?: string;
  fieldErrors?: Record<string, string>;
};

const couponSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .min(3, "الكود 3 أحرف على الأقل")
      .max(40, "الكود طويل جدًا")
      .regex(/^[A-Z0-9_-]+$/, "الكود يقبل حروفًا إنجليزية وأرقامًا فقط"),
    type: z.enum(["fixed", "percent"]),
    value: z.coerce
      .number({ invalid_type_error: "أدخل قيمة الخصم" })
      .positive("قيمة الخصم يجب أن تكون أكبر من صفر")
      .max(1_000_000, "القيمة كبيرة جدًا"),
    minSubtotal: z.coerce.number().min(0).max(1_000_000).default(0),
    maxUses: z
      .union([z.coerce.number().int().min(1).max(100000), z.literal("")])
      .default(""),
    expiresAt: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal("")]).default(""),
  })
  .refine((data) => data.type !== "percent" || data.value <= 100, {
    message: "نسبة الخصم لا تتجاوز 100%",
    path: ["value"],
  });

export async function saveCouponAction(
  _prev: CouponFormState,
  formData: FormData
): Promise<CouponFormState> {
  const { supabase, authorized } = await requireAdmin();
  if (!authorized) {
    return { status: "error", message: "غير مصرح لك بهذا الإجراء" };
  }

  const parsed = couponSchema.safeParse({
    code: String(formData.get("code") ?? ""),
    type: String(formData.get("type") ?? "fixed"),
    value: String(formData.get("value") ?? ""),
    minSubtotal: String(formData.get("minSubtotal") ?? "0") || "0",
    maxUses: String(formData.get("maxUses") ?? ""),
    expiresAt: String(formData.get("expiresAt") ?? ""),
  });

  if (!parsed.success) {
    const flat = parsed.error.flatten().fieldErrors;
    const fieldErrors: Record<string, string> = {};
    for (const [key, messages] of Object.entries(flat)) {
      const first = messages?.[0];
      if (first) fieldErrors[key] = first;
    }
    return { status: "error", message: "يرجى مراجعة الحقول", fieldErrors };
  }

  const d = parsed.data;
  const expiresRange =
    d.expiresAt === "" ? null : getStoreDayRange(d.expiresAt);
  const payload = {
    code: d.code,
    type: d.type,
    value: d.value,
    min_subtotal: d.minSubtotal,
    max_uses: d.maxUses === "" ? null : d.maxUses,
    expires_at:
      expiresRange === null
        ? null
        : new Date(expiresRange.end.getTime() - 1000).toISOString(),
  };

  const { error } = await supabase.from("coupons").insert(payload);
  if (error) {
    const raw = `${error.code ?? ""} ${error.message ?? ""}`;
    if (/duplicate|unique/i.test(raw)) {
      return {
        status: "error",
        message: "يرجى مراجعة الحقول",
        fieldErrors: { code: "هذا الكود مستخدم بالفعل" },
      };
    }
    console.error("[coupons] insert failed:", error.message);
    return { status: "error", message: "تعذر حفظ الكوبون — حاول مرة أخرى" };
  }

  revalidateCoupons();
  return { status: "success" };
}

export async function deleteCouponAction(id: string): Promise<ActionResult> {
  const { supabase, authorized } = await requireAdmin();
  if (!authorized) return { ok: false, error: "غير مصرح لك بهذا الإجراء" };
  if (!UUID_REGEX.test(id)) return { ok: false, error: "معرّف غير صحيح" };

  const { error } = await supabase.from("coupons").delete().eq("id", id);
  if (error) return { ok: false, error: "تعذر حذف الكوبون" };

  revalidateCoupons();
  return { ok: true };
}

export async function toggleCouponActiveAction(
  id: string,
  next: boolean
): Promise<ActionResult> {
  const { supabase, authorized } = await requireAdmin();
  if (!authorized) return { ok: false, error: "غير مصرح لك بهذا الإجراء" };
  if (!UUID_REGEX.test(id)) return { ok: false, error: "معرّف غير صحيح" };

  const { error } = await supabase
    .from("coupons")
    .update({ is_active: next })
    .eq("id", id);
  if (error) return { ok: false, error: "تعذر تحديث حالة الكوبون" };

  revalidateCoupons();
  return { ok: true };
}
