"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { STORAGE_BUCKET } from "@/lib/constants";
import { ACCEPTED_IMAGE_TYPES, MAX_IMAGE_SIZE_BYTES } from "@/lib/validation/product";
import { categoryFormSchema } from "@/lib/validation/category";
import type { ActionResult, CategoryFormState } from "@/lib/checkout-types";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const EXT_BY_TYPE: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
};

/** Extracts the storage path from a public bucket URL (null = external). */
function storagePathFromUrl(url: string): string | null {
  const marker = `/storage/v1/object/public/${STORAGE_BUCKET}/`;
  const index = url.indexOf(marker);
  if (index === -1) return null;
  return url.slice(index + marker.length) || null;
}

async function requireAdmin() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { supabase, authorized: false as const };
  return { supabase, authorized: true as const };
}

function revalidateCatalog() {
  revalidatePath("/admin/categories");
  revalidatePath("/admin/products");
  revalidatePath("/products");
  revalidatePath("/");
}

/* ============================================================
   Create / update category
   ============================================================ */

export async function saveCategoryAction(
  _prev: CategoryFormState,
  formData: FormData
): Promise<CategoryFormState> {
  const { supabase, authorized } = await requireAdmin();
  if (!authorized) {
    return { status: "error", message: "غير مصرح لك بهذا الإجراء" };
  }

  const idRaw = String(formData.get("id") ?? "").trim();
  const id = UUID_REGEX.test(idRaw) ? idRaw : null;

  const parsed = categoryFormSchema.safeParse({
    name: String(formData.get("name") ?? ""),
    slug: String(formData.get("slug") ?? ""),
    description: String(formData.get("description") ?? ""),
  });

  if (!parsed.success) {
    const flat = parsed.error.flatten();
    const fieldErrors: Record<string, string> = {};
    for (const [key, messages] of Object.entries(flat.fieldErrors)) {
      const first = messages?.[0];
      if (first) fieldErrors[key] = first;
    }
    return {
      status: "error",
      message: "يرجى مراجعة الحقول المطلوبة",
      fieldErrors,
    };
  }

  const data = parsed.data;

  // Slug uniqueness
  let slugQuery = supabase.from("categories").select("id").eq("slug", data.slug);
  if (id) slugQuery = slugQuery.neq("id", id);
  const { data: existing } = await slugQuery.maybeSingle();
  if (existing) {
    return {
      status: "error",
      message: "يرجى مراجعة الحقول المطلوبة",
      fieldErrors: { slug: "هذا الرابط مستخدم بالفعل لتصنيف آخر" },
    };
  }

  // ---- category card image: new upload wins; otherwise keep/remove current ----
  const imageFile = formData.get("imageFile");
  const imageCurrent = String(formData.get("imageCurrent") ?? "").trim();
  let imageUrl: string | null = imageCurrent.length > 0 ? imageCurrent : null;
  let uploadedPath: string | null = null;

  if (imageFile instanceof File && imageFile.size > 0) {
    if (!(ACCEPTED_IMAGE_TYPES as readonly string[]).includes(imageFile.type)) {
      return {
        status: "error",
        message: "صيغة صورة التصنيف غير مدعومة (JPG / PNG / WebP / AVIF)",
      };
    }
    if (imageFile.size > MAX_IMAGE_SIZE_BYTES) {
      return {
        status: "error",
        message: "حجم صورة التصنيف يتجاوز 4MB",
      };
    }

    const ext = EXT_BY_TYPE[imageFile.type] ?? "jpg";
    uploadedPath = `categories/${Date.now()}-${crypto.randomUUID()}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(uploadedPath, await imageFile.arrayBuffer(), {
        contentType: imageFile.type,
        upsert: false,
      });

    if (uploadError) {
      console.error("[categories] image upload failed:", uploadError.message);
      return {
        status: "error",
        message: `تعذر رفع صورة التصنيف: ${uploadError.message ?? "خطأ غير معروف"}`,
      };
    }

    const { data: publicUrl } = supabase.storage
      .from(STORAGE_BUCKET)
      .getPublicUrl(uploadedPath);
    imageUrl = publicUrl.publicUrl;
  }

  const payload = {
    name: data.name,
    slug: data.slug,
    description: data.description?.trim() ? data.description.trim() : null,
    image_url: imageUrl,
  };

  let error;
  if (id) {
    ({ error } = await supabase
      .from("categories")
      .update(payload)
      .eq("id", id));
  } else {
    // New categories go to the end of the display order.
    const { data: last } = await supabase
      .from("categories")
      .select("sort_order")
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle();
    const sortOrder = (last?.sort_order ?? 0) + 1;

    ({ error } = await supabase
      .from("categories")
      .insert({ ...payload, sort_order: sortOrder }));
  }

  if (error) {
    // Don't leave a just-uploaded file behind when the save fails.
    if (uploadedPath) {
      await supabase.storage.from(STORAGE_BUCKET).remove([uploadedPath]);
    }
    return {
      status: "error",
      message: "تعذر حفظ التصنيف — تحقق من الاتصال وحاول مرة أخرى",
    };
  }

  // Best-effort cleanup: remove the previous image from Storage when
  // it was replaced or cleared (external URLs have no object).
  if (imageCurrent && imageCurrent !== imageUrl) {
    const oldPath = storagePathFromUrl(imageCurrent);
    if (oldPath && oldPath !== uploadedPath) {
      await supabase.storage.from(STORAGE_BUCKET).remove([oldPath]);
    }
  }

  revalidateCatalog();
  return { status: "success" };
}

/* ============================================================
   Delete / toggle / reorder
   ============================================================ */

export async function deleteCategoryAction(
  categoryId: string
): Promise<ActionResult> {
  const { supabase, authorized } = await requireAdmin();
  if (!authorized) return { ok: false, error: "غير مصرح لك بهذا الإجراء" };
  if (!UUID_REGEX.test(categoryId)) {
    return { ok: false, error: "معرّف التصنيف غير صحيح" };
  }

  // Products fall back to "no category" (FK ON DELETE SET NULL).
  const { error } = await supabase
    .from("categories")
    .delete()
    .eq("id", categoryId);

  if (error) {
    return { ok: false, error: "تعذر حذف التصنيف — حاول مرة أخرى" };
  }

  revalidateCatalog();
  return { ok: true };
}

export async function toggleCategoryActiveAction(
  categoryId: string,
  next: boolean
): Promise<ActionResult> {
  const { supabase, authorized } = await requireAdmin();
  if (!authorized) return { ok: false, error: "غير مصرح لك بهذا الإجراء" };
  if (!UUID_REGEX.test(categoryId)) {
    return { ok: false, error: "معرّف التصنيف غير صحيح" };
  }

  const { error } = await supabase
    .from("categories")
    .update({ is_active: next })
    .eq("id", categoryId);

  if (error) return { ok: false, error: "تعذر تحديث حالة التصنيف" };

  revalidateCatalog();
  return { ok: true };
}

export async function moveCategoryAction(
  categoryId: string,
  direction: "up" | "down"
): Promise<ActionResult> {
  const { supabase, authorized } = await requireAdmin();
  if (!authorized) return { ok: false, error: "غير مصرح لك بهذا الإجراء" };
  if (!UUID_REGEX.test(categoryId)) {
    return { ok: false, error: "معرّف التصنيف غير صحيح" };
  }

  const { data: all } = await supabase
    .from("categories")
    .select("id")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  const list = all ?? [];
  const index = list.findIndex((c) => c.id === categoryId);
  if (index === -1) return { ok: false, error: "التصنيف غير موجود" };

  const targetIndex = direction === "up" ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= list.length) return { ok: true };

  const reordered = list.slice();
  const current = reordered[index]!;
  const target = reordered[targetIndex]!;
  reordered[index] = target;
  reordered[targetIndex] = current;

  for (let i = 0; i < reordered.length; i++) {
    const category = reordered[i]!;
    await supabase
      .from("categories")
      .update({ sort_order: i })
      .eq("id", category.id);
  }

  revalidateCatalog();
  return { ok: true };
}
