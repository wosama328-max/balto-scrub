"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/checkout-types";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MAX_NOTES_LENGTH = 1000;
const MAX_TAGS = 10;
const MAX_TAG_LENGTH = 30;

/** Normalizes a tag list: trimmed, non-empty, deduped, length-capped. */
function normalizeCustomerTags(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const result: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== "string") return null;
    const tag = item.trim();
    if (!tag) continue;
    if (tag.length > MAX_TAG_LENGTH) return null;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(tag);
    if (result.length > MAX_TAGS) return null;
  }
  return result;
}

/** Updates the admin-only CRM fields (notes + tags) for a customer. */
export async function updateCustomerAction(input: {
  customerId: string;
  notes?: string | null;
  tags?: string[];
}): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, error: "غير مصرح لك بهذا الإجراء" };

  const customerId =
    typeof input?.customerId === "string" ? input.customerId.trim() : "";
  if (!UUID_REGEX.test(customerId)) {
    return { ok: false, error: "معرّف العميل غير صحيح" };
  }

  let notes: string | null | undefined;
  if (input.notes !== undefined) {
    if (input.notes !== null && typeof input.notes !== "string") {
      return { ok: false, error: "الملاحظات غير صحيحة" };
    }
    const trimmed = (input.notes ?? "").trim();
    if (trimmed.length > MAX_NOTES_LENGTH) {
      return { ok: false, error: "الملاحظات طويلة جدًا" };
    }
    notes = trimmed.length > 0 ? trimmed : null;
  }

  let tags: string[] | undefined;
  if (input.tags !== undefined) {
    const normalized = normalizeCustomerTags(input.tags);
    if (normalized === null) {
      return {
        ok: false,
        error: `التاجات غير صحيحة — بحد أقصى ${MAX_TAGS} تاجات و${MAX_TAG_LENGTH} حرفًا لكل تاج`,
      };
    }
    tags = normalized;
  }

  if (notes === undefined && tags === undefined) {
    return { ok: false, error: "لا توجد تغييرات للحفظ" };
  }

  const payload: Record<string, unknown> = {};
  if (notes !== undefined) payload.notes = notes;
  if (tags !== undefined) payload.tags = tags;

  const { error } = await supabase
    .from("customers")
    .update(payload)
    .eq("id", customerId);

  if (error) {
    return { ok: false, error: "تعذر حفظ بيانات العميل — حاول مرة أخرى" };
  }

  revalidatePath("/admin/customers");
  revalidatePath(`/admin/customers/${customerId}`);
  return { ok: true };
}
