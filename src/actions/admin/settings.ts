"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { STORAGE_BUCKET } from "@/lib/constants";
import { ACCEPTED_IMAGE_TYPES, MAX_IMAGE_SIZE_BYTES } from "@/lib/validation/product";
import { settingsSchema } from "@/lib/validation/settings";
import type { SettingsFormState } from "@/lib/checkout-types";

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

/**
 * Saves the store settings (key/value rows in public.settings).
 * Applies immediately: the storefront is dynamic and reads settings
 * on every request.
 */
export async function saveSettingsAction(
  _prev: SettingsFormState,
  formData: FormData
): Promise<SettingsFormState> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { status: "error", message: "غير مصرح لك بهذا الإجراء" };
  }

  const nullable = (key: string): string | null => {
    const value = String(formData.get(key) ?? "").trim();
    return value.length > 0 ? value : null;
  };

  let homeSectionsParsed: unknown;
  try {
    homeSectionsParsed = JSON.parse(String(formData.get("homeSections") ?? "[]"));
  } catch {
    homeSectionsParsed = [];
  }

  // ---- hero image: new upload wins; otherwise keep/remove current ----
  const heroFile = formData.get("heroImageFile");
  const heroCurrent = String(formData.get("heroImageCurrent") ?? "").trim();
  let heroImage: string | null = heroCurrent.length > 0 ? heroCurrent : null;
  let uploadedPath: string | null = null;

  if (heroFile instanceof File && heroFile.size > 0) {
    if (
      !(ACCEPTED_IMAGE_TYPES as readonly string[]).includes(heroFile.type)
    ) {
      return {
        status: "error",
        message: "صيغة صورة القسم الرئيسي غير مدعومة (JPG / PNG / WebP / AVIF)",
      };
    }
    if (heroFile.size > MAX_IMAGE_SIZE_BYTES) {
      return {
        status: "error",
        message: "حجم صورة القسم الرئيسي يتجاوز 4MB",
      };
    }

    const ext = EXT_BY_TYPE[heroFile.type] ?? "jpg";
    uploadedPath = `settings/hero/${Date.now()}-${crypto.randomUUID()}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(uploadedPath, await heroFile.arrayBuffer(), {
        contentType: heroFile.type,
        upsert: false,
      });

    if (uploadError) {
      console.error("[settings] hero image upload failed:", uploadError.message);
      return {
        status: "error",
        message: `تعذر رفع صورة القسم الرئيسي: ${uploadError.message ?? "خطأ غير معروف"}`,
      };
    }

    const { data: publicUrl } = supabase.storage
      .from(STORAGE_BUCKET)
      .getPublicUrl(uploadedPath);
    heroImage = publicUrl.publicUrl;
  }

  const parsed = settingsSchema.safeParse({
    maintenanceMode: formData.get("maintenanceMode") === "true",
    maintenanceMessage: String(formData.get("maintenanceMessage") ?? ""),
    announcement: nullable("announcement"),
    storePhone: nullable("storePhone"),
    storeEmail: nullable("storeEmail"),
    whatsapp: nullable("whatsapp"),
    facebookUrl: nullable("facebookUrl"),
    instagramUrl: nullable("instagramUrl"),
    shippingNote: String(formData.get("shippingNote") ?? ""),
    heroImage,
    homeCategoriesCount: String(formData.get("homeCategoriesCount") ?? "all"),
    homeSections: homeSectionsParsed,
  });

  if (!parsed.success) {
    // Don't leave a just-uploaded file behind when validation fails.
    if (uploadedPath) {
      await supabase.storage.from(STORAGE_BUCKET).remove([uploadedPath]);
    }
    const flat = parsed.error.flatten();
    const fieldErrors: Record<string, string> = {};
    for (const [key, messages] of Object.entries(flat.fieldErrors)) {
      const first = messages?.[0];
      if (first) fieldErrors[key] = first;
    }
    return {
      status: "error",
      message: flat.formErrors[0] ?? "يرجى مراجعة الحقول المطلوبة",
      fieldErrors,
    };
  }

  const data = parsed.data;
  const now = new Date().toISOString();

  // NOTE: nullable settings are stored as empty strings, NOT SQL NULL —
  // the `value` column is jsonb NOT NULL, and PostgREST converts JSON
  // null to SQL NULL on insert. The reader treats "" as "unset".
  const rows: { key: string; value: unknown; updated_at: string }[] = [
    { key: "maintenance_mode", value: data.maintenanceMode },
    { key: "maintenance_message", value: data.maintenanceMessage },
    { key: "announcement", value: data.announcement ?? "" },
    { key: "store_phone", value: data.storePhone ?? "" },
    { key: "store_email", value: data.storeEmail ?? "" },
    { key: "whatsapp", value: data.whatsapp ?? "" },
    { key: "facebook_url", value: data.facebookUrl ?? "" },
    { key: "instagram_url", value: data.instagramUrl ?? "" },
    { key: "shipping_note", value: data.shippingNote },
    { key: "hero_image", value: data.heroImage ?? "" },
    { key: "home_categories_count", value: data.homeCategoriesCount },
    { key: "home_sections", value: data.homeSections },
  ].map((row) => ({ ...row, updated_at: now }));

  const { error } = await supabase
    .from("settings")
    .upsert(rows, { onConflict: "key" });

  if (error) {
    console.error("[settings] save failed:", {
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
    });

    const raw = `${error.code ?? ""} ${error.message ?? ""}`;

    // Table missing (fresh schema not applied / PostgREST cache miss)
    if (
      /42P01|does not exist|schema cache|Could not find the table/i.test(raw)
    ) {
      return {
        status: "error",
        message:
          "جدول الإعدادات غير موجود في قاعدة البيانات — شغّل sql/01_schema.sql مرة أخرى في Supabase SQL Editor (آمن للتكرار) ثم أعد المحاولة",
      };
    }

    // RLS violation
    if (/42501|row-level security|permission denied/i.test(raw)) {
      return {
        status: "error",
        message:
          "صلاحيات جدول الإعدادات ناقصة — أعد تشغيل sql/01_schema.sql لتطبيق سياسات RLS الخاصة بالجدول",
      };
    }

    return {
      status: "error",
      message: `تعذر حفظ الإعدادات: ${error.message ?? "خطأ غير معروف"}`,
    };
  }

  // Best-effort cleanup: remove the previous hero image from Storage
  // when it was replaced or cleared (external URLs have no object).
  if (heroCurrent && heroCurrent !== data.heroImage) {
    const oldPath = storagePathFromUrl(heroCurrent);
    if (oldPath && oldPath !== uploadedPath) {
      await supabase.storage.from(STORAGE_BUCKET).remove([oldPath]);
    }
  }

  // The storefront is force-dynamic, but revalidate anyway so any
  // cached shell (e.g. client router cache) picks the new settings up.
  revalidatePath("/", "layout");
  revalidatePath("/admin/settings");

  return { status: "success", heroImage: data.heroImage };
}
