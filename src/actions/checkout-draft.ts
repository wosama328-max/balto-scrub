"use server";

import { headers } from "next/headers";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";
import {
  checkoutDraftOrderNumberSchema,
  saveCheckoutDraftSchema,
  type SaveCheckoutDraftInput,
} from "@/lib/validation/checkout-draft";
import type { ActionResult } from "@/lib/checkout-types";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function clientIp(): Promise<string> {
  const headerList = await headers();
  return (
    headerList.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headerList.get("x-real-ip") ||
    "unknown"
  );
}

/**
 * Best-effort auto-save of an incomplete checkout form (customer data +
 * cart snapshot). Anonymous visitors can only write through the
 * save_checkout_draft SECURITY DEFINER RPC — they can never read drafts.
 */
export async function saveCheckoutDraftAction(
  input: SaveCheckoutDraftInput
): Promise<ActionResult> {
  const limited = rateLimit(`draft-save:${await clientIp()}`, 60, 60_000);
  if (!limited.ok) {
    return { ok: false, error: "عدد كبير من المحاولات — انتظر قليلًا" };
  }

  const parsed = saveCheckoutDraftSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "بيانات السلة غير صحيحة" };
  }

  const { draftKey, form, items, subtotal } = parsed.data;
  const hasCustomerData = [
    form.fullName,
    form.phone,
    form.alternatePhone,
    form.governorate,
    form.city,
    form.address,
    form.notes,
  ].some((value) => value.length > 0);

  if (!hasCustomerData) {
    return { ok: false, error: "لا توجد بيانات عميل لحفظها" };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("save_checkout_draft", {
    p_draft_key: draftKey,
    p_full_name: form.fullName,
    p_phone: form.phone,
    p_alternate_phone: form.alternatePhone,
    p_governorate: form.governorate,
    p_city: form.city,
    p_address: form.address,
    p_notes: form.notes,
    p_items: items.map((item) => ({
      productId: item.productId,
      name: item.name,
      size: item.size,
      color: item.color ?? null,
      quantity: item.quantity,
      price: item.price,
      imageUrl: item.imageUrl ?? null,
    })),
    p_subtotal: subtotal,
  });

  if (error) {
    return { ok: false, error: "تعذر حفظ بيانات السلة — حاول مرة أخرى" };
  }

  return { ok: true };
}

/**
 * Marks a saved draft as converted once its order is created so it no
 * longer appears under abandoned carts in the admin dashboard.
 */
export async function convertCheckoutDraftAction(
  draftKey: string,
  orderNumber?: string
): Promise<ActionResult> {
  const limited = rateLimit(`draft-convert:${await clientIp()}`, 30, 60_000);
  if (!limited.ok) {
    return { ok: false, error: "عدد كبير من المحاولات — انتظر قليلًا" };
  }

  const key = typeof draftKey === "string" ? draftKey.trim() : "";
  if (!UUID_REGEX.test(key)) {
    return { ok: false, error: "معرّف السلة غير صحيح" };
  }

  const parsedOrderNumber = checkoutDraftOrderNumberSchema.safeParse(
    orderNumber ?? ""
  );
  const orderNumberValue = parsedOrderNumber.success
    ? parsedOrderNumber.data
    : "";

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("convert_checkout_draft", {
    p_draft_key: key,
    p_order_number: orderNumberValue || null,
  });

  if (error) {
    return { ok: false, error: "تعذر تحديث حالة السلة" };
  }

  return { ok: true };
}
