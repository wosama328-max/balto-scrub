"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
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

function revalidateReviews(productId?: string | null) {
  revalidatePath("/admin/reviews");
  revalidatePath("/admin");
  // The storefront product page re-fetches on each request
  // (force-dynamic), so no per-product revalidation is required.
  void productId;
}

export async function approveReviewAction(
  id: string,
  approved: boolean
): Promise<ActionResult> {
  const { supabase, authorized } = await requireAdmin();
  if (!authorized) return { ok: false, error: "غير مصرح لك بهذا الإجراء" };
  if (!UUID_REGEX.test(id)) return { ok: false, error: "معرّف غير صحيح" };

  const { error } = await supabase
    .from("product_reviews")
    .update({ is_approved: approved })
    .eq("id", id);

  if (error) {
    return { ok: false, error: "تعذر تحديث حالة المراجعة" };
  }

  revalidateReviews(id);
  return { ok: true };
}

export async function deleteReviewAction(id: string): Promise<ActionResult> {
  const { supabase, authorized } = await requireAdmin();
  if (!authorized) return { ok: false, error: "غير مصرح لك بهذا الإجراء" };
  if (!UUID_REGEX.test(id)) return { ok: false, error: "معرّف غير صحيح" };

  const { error } = await supabase
    .from("product_reviews")
    .delete()
    .eq("id", id);

  if (error) return { ok: false, error: "تعذر حذف المراجعة" };

  revalidateReviews(id);
  return { ok: true };
}
