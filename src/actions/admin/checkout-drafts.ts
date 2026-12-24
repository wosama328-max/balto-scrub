"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/checkout-types";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Removes one saved abandoned cart from the admin dashboard. */
export async function deleteCheckoutDraftAction(
  draftId: string
): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, error: "غير مصرح لك بهذا الإجراء" };

  const id = typeof draftId === "string" ? draftId.trim() : "";
  if (!UUID_REGEX.test(id)) {
    return { ok: false, error: "معرّف السلة غير صحيح" };
  }

  const { error } = await supabase
    .from("checkout_drafts")
    .delete()
    .eq("id", id);

  if (error) {
    return { ok: false, error: "تعذر حذف السلة — حاول مرة أخرى" };
  }

  revalidatePath("/admin/abandoned-carts");
  return { ok: true };
}
