"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";

export type SubmitReviewState = {
  status: "idle" | "error" | "success";
  message?: string;
  fieldErrors?: Record<string, string>;
};

const reviewSchema = z.object({
  productSlug: z
    .string()
    .trim()
    .min(1)
    .max(90)
    .regex(/^[a-z0-9؀-ۿ-]+$/, "منتج غير صحيح"),
  name: z
    .string()
    .trim()
    .min(2, "يرجى إدخال اسمك")
    .max(40, "الاسم طويل جدًا"),
  rating: z.coerce
    .number({ invalid_type_error: "يرجى اختيار تقييم" })
    .int()
    .min(1, "يرجى اختيار تقييم")
    .max(5, "يرجى اختيار تقييم"),
  comment: z
    .string()
    .trim()
    .min(5, "اكتب رأيك في 5 أحرف على الأقل")
    .max(500, "التعليق طويل جدًا"),
});

/**
 * Public review submission. The review lands unapproved; it appears
 * on the product page only after the admin approves it (RLS enforces
 * is_approved = false on anon inserts — see sql/07_features.sql).
 */
export async function submitReviewAction(
  _prev: SubmitReviewState,
  formData: FormData
): Promise<SubmitReviewState> {
  const headerList = await headers();
  const ip =
    headerList.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const limited = rateLimit(`review:${ip}`, 5, 10 * 60_000);
  if (!limited.ok) {
    return {
      status: "error",
      message: `عدد كبير من المحاولات — يرجى الانتظار ${Math.ceil(
        limited.retryAfterSeconds / 60
      )} دقيقة ثم المحاولة مجددًا`,
    };
  }

  const parsed = reviewSchema.safeParse({
    productSlug: String(formData.get("productSlug") ?? ""),
    name: String(formData.get("name") ?? ""),
    rating: String(formData.get("rating") ?? ""),
    comment: String(formData.get("comment") ?? ""),
  });

  if (!parsed.success) {
    const flat = parsed.error.flatten().fieldErrors;
    const fieldErrors: Record<string, string> = {};
    for (const [key, messages] of Object.entries(flat)) {
      const first = messages?.[0];
      if (first) fieldErrors[key] = first;
    }
    return { status: "error", message: "يرجى مراجعة البيانات", fieldErrors };
  }

  const supabase = await createSupabaseServerClient();
  const { data: product } = await supabase
    .from("products")
    .select("id")
    .eq("slug", parsed.data.productSlug)
    .eq("is_active", true)
    .maybeSingle();

  if (!product) {
    return { status: "error", message: "المنتج غير متاح حاليًا" };
  }

  const { error } = await supabase.from("product_reviews").insert({
    product_id: String((product as { id: string }).id),
    name: parsed.data.name,
    rating: parsed.data.rating,
    comment: parsed.data.comment,
    is_approved: false,
  });

  if (error) {
    console.error("[reviews] insert failed:", error.message);
    return { status: "error", message: "تعذر إرسال التقييم — حاول مرة أخرى" };
  }

  revalidatePath(`/products/${parsed.data.productSlug}`);
  return {
    status: "success",
    message: "شكرًا لك! تقييمك هيظهر بعد مراجعته من إدارة المتجر",
  };
}
