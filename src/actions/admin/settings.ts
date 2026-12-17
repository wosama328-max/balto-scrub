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

type SettingsSupabase = Awaited<
  ReturnType<typeof createSupabaseServerClient>
>;

/**
 * Validates + uploads a settings image to Storage and returns its
 * public URL. Throws Error with an Arabic message on failure.
 */
async function uploadSettingsImage(
  supabase: SettingsSupabase,
  file: File,
  folder: string
): Promise<{ url: string; path: string }> {
  if (!(ACCEPTED_IMAGE_TYPES as readonly string[]).includes(file.type)) {
    throw new Error("صيغة الصورة غير مدعومة (JPG / PNG / WebP / AVIF)");
  }
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    throw new Error("حجم الصورة يتجاوز 4MB");
  }

  const ext = EXT_BY_TYPE[file.type] ?? "jpg";
  const path = `settings/${folder}/${Date.now()}-${crypto.randomUUID()}.${ext}`;

  const { error } = await supabase.storage
    .from(STORAGE_BUCKET)
    .upload(path, await file.arrayBuffer(), {
      contentType: file.type,
      upsert: false,
    });
  if (error) {
    console.error("[settings] image upload failed:", error.message);
    throw new Error(`تعذر رفع الصورة: ${error.message ?? "خطأ غير معروف"}`);
  }

  const { data: publicUrl } = supabase.storage
    .from(STORAGE_BUCKET)
    .getPublicUrl(path);
  return { url: publicUrl.publicUrl, path };
}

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

  let bannerImagesParsed: unknown;
  try {
    bannerImagesParsed = JSON.parse(
      String(formData.get("bannerImagesCurrent") ?? "[]")
    );
  } catch {
    bannerImagesParsed = [];
  }
  const keptBannerImages = Array.isArray(bannerImagesParsed)
    ? bannerImagesParsed
        .filter((v): v is string => typeof v === "string")
        .map((v) => v.trim())
        .filter((v) => v.length > 0)
    : [];

  // ---- offers card image: new upload wins; otherwise keep/remove current ----
  const uploadedPaths: string[] = [];
  const offersFile = formData.get("offersImageFile");
  const offersCurrent = String(formData.get("offersImageCurrent") ?? "").trim();
  let offersImage: string | null =
    offersCurrent.length > 0 ? offersCurrent : null;

  if (offersFile instanceof File && offersFile.size > 0) {
    try {
      const { url, path } = await uploadSettingsImage(
        supabase,
        offersFile,
        "offers"
      );
      offersImage = url;
      uploadedPaths.push(path);
    } catch (err) {
      if (uploadedPaths.length > 0) {
        await supabase.storage.from(STORAGE_BUCKET).remove(uploadedPaths);
      }
      return {
        status: "error",
        message: err instanceof Error ? err.message : "تعذر رفع الصورة",
      };
    }
  }

  // ---- homepage banner images: kept existing + newly uploaded ----
  const uploadedBannerUrls: string[] = [];
  const bannerFiles = formData.getAll("bannerImagesFiles");
  for (const entry of bannerFiles) {
    if (!(entry instanceof File) || entry.size === 0) continue;
    try {
      const { url, path } = await uploadSettingsImage(
        supabase,
        entry,
        "banners"
      );
      uploadedBannerUrls.push(url);
      uploadedPaths.push(path);
    } catch (err) {
      if (uploadedPaths.length > 0) {
        await supabase.storage.from(STORAGE_BUCKET).remove(uploadedPaths);
      }
      return {
        status: "error",
        message: err instanceof Error ? err.message : "تعذر رفع الصورة",
      };
    }
  }
  const bannerImages = [...keptBannerImages, ...uploadedBannerUrls];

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
    bannerImages,
    homeCategoriesCount: String(formData.get("homeCategoriesCount") ?? "all"),
    homeSections: homeSectionsParsed,
    offersEnabled: formData.get("offersEnabled") === "true",
    offersImage,
    metaPixelId: nullable("metaPixelId"),
  });

  if (!parsed.success) {
    // Don't leave just-uploaded files behind when validation fails.
    if (uploadedPaths.length > 0) {
      await supabase.storage.from(STORAGE_BUCKET).remove(uploadedPaths);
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

  // Previous banner images (to clean up removed Storage files afterwards).
  let oldBannerImages: string[] = [];
  const { data: oldBannerRow } = await supabase
    .from("settings")
    .select("value")
    .eq("key", "banner_images")
    .maybeSingle();
  const oldBannerRaw = (oldBannerRow as { value?: unknown } | null)?.value;
  if (Array.isArray(oldBannerRaw)) {
    oldBannerImages = oldBannerRaw.filter(
      (v): v is string => typeof v === "string"
    );
  }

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
    { key: "banner_images", value: data.bannerImages },
    { key: "home_categories_count", value: data.homeCategoriesCount },
    { key: "home_sections", value: data.homeSections },
    { key: "offers_enabled", value: data.offersEnabled },
    { key: "offers_image", value: data.offersImage ?? "" },
    { key: "meta_pixel_id", value: data.metaPixelId ?? "" },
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

  // Best-effort cleanup: remove previous offers/banner images from
  // Storage when they were replaced or cleared (external URLs have no
  // object).
  const replacedPaths: string[] = [];
  if (offersCurrent && offersCurrent !== data.offersImage) {
    const oldPath = storagePathFromUrl(offersCurrent);
    if (oldPath && !uploadedPaths.includes(oldPath) && !replacedPaths.includes(oldPath)) {
      replacedPaths.push(oldPath);
    }
  }
  for (const oldUrl of oldBannerImages) {
    if (data.bannerImages.includes(oldUrl)) continue;
    const oldPath = storagePathFromUrl(oldUrl);
    if (
      oldPath &&
      !uploadedPaths.includes(oldPath) &&
      !replacedPaths.includes(oldPath)
    ) {
      replacedPaths.push(oldPath);
    }
  }
  if (replacedPaths.length > 0) {
    await supabase.storage.from(STORAGE_BUCKET).remove(replacedPaths);
  }

  // The storefront is force-dynamic, but revalidate anyway so any
  // cached shell (e.g. client router cache) picks the new settings up.
  revalidatePath("/", "layout");
  revalidatePath("/admin/settings");

  return {
    status: "success",
    bannerImages: data.bannerImages,
    offersImage: data.offersImage,
  };
}
