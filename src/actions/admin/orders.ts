"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ORDER_STATUSES } from "@/lib/constants";
import type { ActionResult } from "@/lib/checkout-types";
import type { OrderStatus } from "@/lib/db/types";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function updateOrderStatusAction(
  orderId: string,
  status: OrderStatus
): Promise<ActionResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, error: "غير مصرح لك بهذا الإجراء" };
  if (!UUID_REGEX.test(orderId)) {
    return { ok: false, error: "معرّف الطلب غير صحيح" };
  }
  if (!ORDER_STATUSES.includes(status)) {
    return { ok: false, error: "حالة الطلب غير صحيحة" };
  }

  const { error } = await supabase
    .from("orders")
    .update({ status })
    .eq("id", orderId);

  if (error) {
    return { ok: false, error: "تعذر تحديث حالة الطلب" };
  }

  revalidatePath("/admin/orders");
  revalidatePath(`/admin/orders/${orderId}`);
  revalidatePath("/admin");
  return { ok: true };
}
