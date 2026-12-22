"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getStoreSettings } from "@/lib/db/settings";
import { STORAGE_BUCKET } from "@/lib/constants";
import {
  ACCEPTED_IMAGE_TYPES,
  MAX_IMAGE_SIZE_BYTES,
  MAX_PRODUCT_IMAGES,
  MAX_PRODUCT_VIDEOS,
  MAX_VIDEO_TITLE_LENGTH,
  productFormSchema,
} from "@/lib/validation/product";
import type {
  ActionResult,
  PrepareProductVideoResult,
  ProductFormState,
} from "@/lib/checkout-types";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const EXT_BY_TYPE: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
};

const VIDEO_EXT_BY_TYPE: Record<string, string> = {
  "video/mp4": "mp4",
  "video/webm": "webm",
};

const VIDEO_STORAGE_PATH_PATTERN =
  /^videos\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-z-]+\.(mp4|webm)$/i;

/** Requires an authenticated admin session — called for every action. */
async function requireAdmin() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { supabase, authorized: false as const };
  return { supabase, authorized: true as const };
}

function revalidateStore(productId?: string, slug?: string) {
  revalidatePath("/admin/products");
  revalidatePath("/admin");
  revalidatePath("/products");
  revalidatePath("/");
  if (productId) revalidatePath(`/admin/products/${productId}/edit`);
  if (slug) revalidatePath(`/products/${slug}`);
}

/* ============================================================
   Create / update product (+ sizes + colors + image uploads)
   ============================================================ */

export async function saveProductAction(
  _prev: ProductFormState,
  formData: FormData
): Promise<ProductFormState> {
  const { supabase, authorized } = await requireAdmin();
  if (!authorized) {
    return { status: "error", message: "غير مصرح لك بهذا الإجراء" };
  }

  const idRaw = String(formData.get("id") ?? "").trim();
  const id = UUID_REGEX.test(idRaw) ? idRaw : null;

  // ---- parse & validate ----
  let sizesParsed: unknown;
  let colorsParsed: unknown;
  try {
    sizesParsed = JSON.parse(String(formData.get("sizes") ?? "[]"));
  } catch {
    sizesParsed = [];
  }
  try {
    colorsParsed = JSON.parse(String(formData.get("colors") ?? "[]"));
  } catch {
    colorsParsed = [];
  }

  let imageColorsParsed: unknown;
  try {
    imageColorsParsed = JSON.parse(String(formData.get("imageColors") ?? "[]"));
  } catch {
    imageColorsParsed = [];
  }
  const imageColors: unknown[] = Array.isArray(imageColorsParsed)
    ? imageColorsParsed
    : [];

  let quantityTiersParsed: unknown;
  try {
    quantityTiersParsed = JSON.parse(
      String(formData.get("quantityTiers") ?? "[]")
    );
  } catch {
    quantityTiersParsed = [];
  }

  const oldPriceRaw = String(formData.get("oldPrice") ?? "").trim();
  const categoryRaw = String(formData.get("categoryId") ?? "").trim();
  const bundleProductIdRaw = String(
    formData.get("bundleProductId") ?? ""
  ).trim();
  const bundlePriceRaw = String(formData.get("bundlePrice") ?? "").trim();

  const parsed = productFormSchema.safeParse({
    name: String(formData.get("name") ?? ""),
    slug: String(formData.get("slug") ?? ""),
    description: String(formData.get("description") ?? ""),
    categoryId: UUID_REGEX.test(categoryRaw) ? categoryRaw : null,
    material: String(formData.get("material") ?? ""),
    gender: String(formData.get("gender") ?? ""),
    fit: String(formData.get("fit") ?? ""),
    usageNote: String(formData.get("usageNote") ?? ""),
    price: String(formData.get("price") ?? ""),
    platform: String(formData.get("platform") ?? ""),
    costPrice: String(formData.get("costPrice") ?? ""),
    supplierUrl: String(formData.get("supplierUrl") ?? ""),
    supplierNote: String(formData.get("supplierNote") ?? ""),
    oldPrice: oldPriceRaw === "" ? null : oldPriceRaw,
    isActive: formData.get("isActive") === "true",
    featured: formData.get("featured") === "true",
    freeShipping: formData.get("freeShipping") === "true",
    sizes: sizesParsed,
    colors: colorsParsed,
    quantityTiers: quantityTiersParsed,
    bundleProductId: bundleProductIdRaw === "" ? null : bundleProductIdRaw,
    bundlePrice: bundlePriceRaw === "" ? null : bundlePriceRaw,
  });

  if (!parsed.success) {
    const flat = parsed.error.flatten();
    const fieldErrors: Record<string, string> = {};
    for (const [key, messages] of Object.entries(flat.fieldErrors)) {
      const first = messages?.[0];
      if (first) fieldErrors[key] = first;
    }
    const firstFormError = flat.formErrors[0];
    return {
      status: "error",
      message: firstFormError ?? "يرجى تصحيح الحقول المطلوبة",
      fieldErrors,
    };
  }

  const data = parsed.data;

  // ---- platform must be one of the admin-configured supplier platforms ----
  // The product's current platform stays valid even after it is removed
  // from settings, so editing an old product does not force a change.
  const settings = await getStoreSettings();
  const allowedPlatforms = new Set(
    settings.productPlatforms.map((platform) => platform.value.toLowerCase())
  );
  if (id) {
    const { data: currentSourcing } = await supabase
      .from("product_sourcing")
      .select("platform")
      .eq("product_id", id)
      .maybeSingle();
    const currentPlatform = (
      currentSourcing as { platform?: unknown } | null
    )?.platform;
    if (typeof currentPlatform === "string" && currentPlatform.trim()) {
      allowedPlatforms.add(currentPlatform.trim().toLowerCase());
    }
  }
  if (!allowedPlatforms.has(data.platform.toLowerCase())) {
    return {
      status: "error",
      message: "يرجى تصحيح الحقول المطلوبة",
      fieldErrors: {
        platform: "منصة التوريد غير متاحة — اختر منصة من الإعدادات",
      },
    };
  }

  // ---- complementary bundle partner validation ----
  if (data.bundleProductId) {
    if (id && data.bundleProductId === id) {
      return {
        status: "error",
        message: "يرجى تصحيح الحقول المطلوبة",
        fieldErrors: { bundleProductId: "لا يمكن ربط المنتج بنفسه" },
      };
    }
    const { data: partner, error: partnerError } = await supabase
      .from("products")
      .select("id, price")
      .eq("id", data.bundleProductId)
      .maybeSingle();
    if (partnerError || !partner) {
      return {
        status: "error",
        message: "يرجى تصحيح الحقول المطلوبة",
        fieldErrors: { bundleProductId: "المنتج المرافق غير موجود" },
      };
    }
    const partnerPrice = Number(
      (partner as { price?: number | string }).price ?? 0
    );
    if (
      Number.isFinite(partnerPrice) &&
      partnerPrice > 0 &&
      data.bundlePrice !== null &&
      data.bundlePrice >= data.price + partnerPrice
    ) {
      return {
        status: "error",
        message: "يرجى تصحيح الحقول المطلوبة",
        fieldErrors: {
          bundlePrice:
            "سعر الباقة يجب أن يكون أقل من سعر المنتجين معًا",
        },
      };
    }
  }

  // ---- slug uniqueness ----
  let slugQuery = supabase.from("products").select("id").eq("slug", data.slug);
  if (id) slugQuery = slugQuery.neq("id", id);
  const { data: existingSlug } = await slugQuery.maybeSingle();
  if (existingSlug) {
    return {
      status: "error",
      message: "يرجى تصحيح الحقول المطلوبة",
      fieldErrors: { slug: "هذا الرابط مستخدم بالفعل لمنتج آخر" },
    };
  }

  // ---- validate uploaded files before writing anything ----
  const files = formData
    .getAll("images")
    .filter((f): f is File => f instanceof File && f.size > 0);

  if (files.length > MAX_PRODUCT_IMAGES) {
    return {
      status: "error",
      message: `الحد الأقصى ${MAX_PRODUCT_IMAGES} صور لكل منتج`,
    };
  }

  for (const file of files) {
    if (
      !ACCEPTED_IMAGE_TYPES.includes(file.type as (typeof ACCEPTED_IMAGE_TYPES)[number])
    ) {
      return {
        status: "error",
        message: `صيغة الملف «${file.name}» غير مدعومة — المسموح: JPG / PNG / WebP / AVIF`,
      };
    }
    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      return {
        status: "error",
        message: `حجم الصورة «${file.name}» يتجاوز 4MB`,
      };
    }
  }

  const payload = {
    name: data.name,
    slug: data.slug,
    description: data.description?.trim() ? data.description.trim() : null,
    category_id: data.categoryId,
    material: data.material?.trim() ? data.material.trim() : null,
    gender: data.gender?.trim() ? data.gender.trim() : null,
    fit: data.fit?.trim() ? data.fit.trim() : null,
    usage_note: data.usageNote?.trim() ? data.usageNote.trim() : null,
    price: data.price,
    old_price: data.oldPrice,
    is_active: data.isActive,
    featured: data.featured,
    free_shipping: data.freeShipping,
    quantity_tiers: data.quantityTiers,
    bundle_product_id: data.bundleProductId,
    bundle_price: data.bundlePrice,
  };

  // ---- create or update ----
  let productId: string;

  if (id) {
    const { data: updated, error } = await supabase
      .from("products")
      .update(payload)
      .eq("id", id)
      .select("id")
      .single();
    if (error || !updated) {
      return {
        status: "error",
        message: "تعذر تحديث المنتج — تحقق من الاتصال وحاول مرة أخرى",
      };
    }
    productId = updated.id;
  } else {
    const { data: created, error } = await supabase
      .from("products")
      .insert(payload)
      .select("id")
      .single();
    if (error || !created) {
      return {
        status: "error",
        message: "تعذر إنشاء المنتج — تحقق من الاتصال وحاول مرة أخرى",
      };
    }
    productId = created.id;
  }

  // ---- upsert sourcing info (platform + real cost, admin-only) ----
  const { error: sourcingError } = await supabase
    .from("product_sourcing")
    .upsert(
      {
        product_id: productId,
        platform: data.platform,
        cost_price: data.costPrice,
        supplier_url: data.supplierUrl?.trim() ? data.supplierUrl.trim() : null,
        supplier_note: data.supplierNote?.trim()
          ? data.supplierNote.trim()
          : null,
      },
      { onConflict: "product_id" }
    );

  if (sourcingError) {
    console.error("[products] sourcing upsert failed:", sourcingError.message);
    return {
      status: "error",
      message:
        "تم حفظ بيانات المنتج الأساسية، لكن تعذر حفظ بيانات التوريد (المنصة/التكلفة) — تأكد من تشغيل ملف SQL الخاص بالتحديث وحاول مرة أخرى",
    };
  }

  // ---- replace sizes (order_items store text snapshots, so deleting
  //      size rows never breaks historical orders) ----
  const { error: sizesDeleteError } = await supabase
    .from("product_sizes")
    .delete()
    .eq("product_id", productId);

  if (!sizesDeleteError && data.sizes.length > 0) {
    await supabase.from("product_sizes").insert(
      data.sizes.map((s) => ({
        product_id: productId,
        size: s.size,
        stock: s.stock,
      }))
    );
  }

  // ---- replace colors ----
  const { error: colorsDeleteError } = await supabase
    .from("product_colors")
    .delete()
    .eq("product_id", productId);

  if (!colorsDeleteError && data.colors.length > 0) {
    await supabase.from("product_colors").insert(
      data.colors.map((c) => ({
        product_id: productId,
        name: c.name,
        hex: c.hex,
      }))
    );
  }

  // ---- upload images (best-effort: product stays saved on failure) ----
  let warning: string | undefined;

  if (files.length > 0) {
    const { data: existingImages } = await supabase
      .from("product_images")
      .select("sort_order")
      .eq("product_id", productId)
      .order("sort_order", { ascending: false })
      .limit(1);

    let sortOrder = (existingImages?.[0]?.sort_order ?? -1) + 1;
    let uploadFailures = 0;
    const colorByName = new Map(
      data.colors.map((c) => [c.name.trim().toLowerCase(), c.name.trim()])
    );

    for (let fileIndex = 0; fileIndex < files.length; fileIndex++) {
      const file = files[fileIndex]!;
      const ext = EXT_BY_TYPE[file.type] ?? "jpg";
      const path = `products/${productId}/${Date.now()}-${crypto.randomUUID()}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from(STORAGE_BUCKET)
        .upload(path, await file.arrayBuffer(), {
          contentType: file.type,
          upsert: false,
        });

      if (uploadError) {
        uploadFailures += 1;
        console.error("[products] image upload failed:", uploadError.message);
        continue;
      }

      const rawColor =
        typeof imageColors[fileIndex] === "string"
          ? (imageColors[fileIndex] as string).trim().toLowerCase()
          : "";
      const color = rawColor ? colorByName.get(rawColor) ?? null : null;

      await supabase.from("product_images").insert({
        product_id: productId,
        storage_path: path,
        alt: data.name,
        color,
        sort_order: sortOrder,
      });
      sortOrder += 1;
    }

    if (uploadFailures > 0) {
      warning = `تم حفظ المنتج، لكن تعذر رفع ${uploadFailures} صورة — حاول رفعها مرة أخرى من صفحة التعديل`;
    }
  }

  revalidateStore(productId, data.slug);
  redirect(`/admin/products/${productId}/edit?saved=1${warning ? "&warning=1" : ""}`);
}

/* ============================================================
   Delete product (removes images from storage too)
   ============================================================ */

export async function deleteProductAction(
  productId: string
): Promise<ActionResult> {
  const { supabase, authorized } = await requireAdmin();
  if (!authorized) return { ok: false, error: "غير مصرح لك بهذا الإجراء" };
  if (!UUID_REGEX.test(productId)) {
    return { ok: false, error: "معرّف المنتج غير صحيح" };
  }

  const [{ data: images }, { data: videos }] = await Promise.all([
    supabase
      .from("product_images")
      .select("storage_path")
      .eq("product_id", productId),
    supabase
      .from("product_videos")
      .select("storage_path")
      .eq("product_id", productId),
  ]);

  // External URLs (demo seed photos) have nothing in Storage to remove.
  const paths = [...(images ?? []), ...(videos ?? [])]
    .map((item: { storage_path: string }) => item.storage_path)
    .filter((path) => !/^https?:\/\//i.test(path));
  if (paths.length > 0) {
    const { error: removeError } = await supabase.storage
      .from(STORAGE_BUCKET)
      .remove(paths);
    if (removeError) {
      console.error("[products] storage remove failed:", removeError.message);
    }
  }

  const { error } = await supabase
    .from("products")
    .delete()
    .eq("id", productId);

  if (error) {
    return { ok: false, error: "تعذر حذف المنتج — حاول مرة أخرى" };
  }

  revalidateStore();
  return { ok: true };
}

/* ============================================================
   Toggles
   ============================================================ */

export async function toggleProductActiveAction(
  productId: string,
  next: boolean
): Promise<ActionResult> {
  const { supabase, authorized } = await requireAdmin();
  if (!authorized) return { ok: false, error: "غير مصرح لك بهذا الإجراء" };
  if (!UUID_REGEX.test(productId)) {
    return { ok: false, error: "معرّف المنتج غير صحيح" };
  }

  const { error } = await supabase
    .from("products")
    .update({ is_active: next })
    .eq("id", productId);

  if (error) return { ok: false, error: "تعذر تحديث حالة المنتج" };

  revalidateStore(productId);
  return { ok: true };
}

export async function toggleProductFeaturedAction(
  productId: string,
  next: boolean
): Promise<ActionResult> {
  const { supabase, authorized } = await requireAdmin();
  if (!authorized) return { ok: false, error: "غير مصرح لك بهذا الإجراء" };
  if (!UUID_REGEX.test(productId)) {
    return { ok: false, error: "معرّف المنتج غير صحيح" };
  }

  const { error } = await supabase
    .from("products")
    .update({ featured: next })
    .eq("id", productId);

  if (error) return { ok: false, error: "تعذر تحديث تمييز المنتج" };

  revalidateStore(productId);
  return { ok: true };
}

/* ============================================================
   Display order (manual ordering shown in the storefront)
   ============================================================ */

export async function moveProductAction(
  productId: string,
  direction: "up" | "down"
): Promise<ActionResult> {
  const { supabase, authorized } = await requireAdmin();
  if (!authorized) return { ok: false, error: "غير مصرح لك بهذا الإجراء" };
  if (!UUID_REGEX.test(productId)) {
    return { ok: false, error: "معرّف المنتج غير صحيح" };
  }

  const { data: all } = await supabase
    .from("products")
    .select("id")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: false });

  const list = all ?? [];
  const index = list.findIndex((p) => p.id === productId);
  if (index === -1) return { ok: false, error: "المنتج غير موجود" };

  const targetIndex = direction === "up" ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= list.length) return { ok: true };

  const reordered = list.slice();
  const current = reordered[index]!;
  const target = reordered[targetIndex]!;
  reordered[index] = target;
  reordered[targetIndex] = current;

  for (let i = 0; i < reordered.length; i++) {
    const product = reordered[i]!;
    await supabase
      .from("products")
      .update({ sort_order: i })
      .eq("id", product.id);
  }

  revalidateStore();
  return { ok: true };
}

/* ============================================================
   Image management (delete / reorder)
   ============================================================ */

export async function deleteProductImageAction(
  imageId: string
): Promise<ActionResult> {
  const { supabase, authorized } = await requireAdmin();
  if (!authorized) return { ok: false, error: "غير مصرح لك بهذا الإجراء" };
  if (!UUID_REGEX.test(imageId)) {
    return { ok: false, error: "معرّف الصورة غير صحيح" };
  }

  const { data: image } = await supabase
    .from("product_images")
    .select("id, product_id, storage_path")
    .eq("id", imageId)
    .maybeSingle();

  if (!image) return { ok: false, error: "الصورة غير موجودة" };

  // External URLs (demo seed photos) have nothing in Storage to remove.
  if (image.storage_path && !/^https?:\/\//i.test(image.storage_path)) {
    await supabase.storage.from(STORAGE_BUCKET).remove([image.storage_path]);
  }

  const { error } = await supabase
    .from("product_images")
    .delete()
    .eq("id", imageId);

  if (error) return { ok: false, error: "تعذر حذف الصورة" };

  revalidatePath(`/admin/products/${image.product_id}/edit`);
  revalidatePath("/products");
  return { ok: true };
}

/** Links/unlinks an existing product image to one of the product colors. */
export async function setProductImageColorAction(
  imageId: string,
  color: string | null
): Promise<ActionResult> {
  const { supabase, authorized } = await requireAdmin();
  if (!authorized) return { ok: false, error: "غير مصرح لك بهذا الإجراء" };
  if (!UUID_REGEX.test(imageId)) {
    return { ok: false, error: "معرّف الصورة غير صحيح" };
  }

  const { data: image } = await supabase
    .from("product_images")
    .select("id, product_id")
    .eq("id", imageId)
    .maybeSingle();
  if (!image) return { ok: false, error: "الصورة غير موجودة" };

  const raw = typeof color === "string" ? color.trim() : "";
  let storedColor: string | null = null;
  if (raw) {
    const { data: colors } = await supabase
      .from("product_colors")
      .select("name")
      .eq("product_id", image.product_id);
    const match = (colors ?? []).find(
      (c: { name: string }) => c.name.trim().toLowerCase() === raw.toLowerCase()
    ) as { name: string } | undefined;
    if (!match) {
      return { ok: false, error: "اللون غير مرتبط بهذا المنتج" };
    }
    storedColor = match.name.trim();
  }

  const { error } = await supabase
    .from("product_images")
    .update({ color: storedColor })
    .eq("id", imageId);

  if (error) return { ok: false, error: "تعذر تحديث لون الصورة" };

  revalidatePath(`/admin/products/${image.product_id}/edit`);
  revalidatePath("/products");
  return { ok: true };
}

export async function moveProductImageAction(
  imageId: string,
  direction: "up" | "down"
): Promise<ActionResult> {
  const { supabase, authorized } = await requireAdmin();
  if (!authorized) return { ok: false, error: "غير مصرح لك بهذا الإجراء" };
  if (!UUID_REGEX.test(imageId)) {
    return { ok: false, error: "معرّف الصورة غير صحيح" };
  }

  const { data: image } = await supabase
    .from("product_images")
    .select("id, product_id")
    .eq("id", imageId)
    .maybeSingle();

  if (!image) return { ok: false, error: "الصورة غير موجودة" };

  const { data: allImages } = await supabase
    .from("product_images")
    .select("id")
    .eq("product_id", image.product_id)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  const list = allImages ?? [];
  const index = list.findIndex((img) => img.id === imageId);
  if (index === -1) return { ok: false, error: "الصورة غير موجودة" };

  const targetIndex = direction === "up" ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= list.length) return { ok: true };

  const reordered = list.slice();
  const current = reordered[index]!;
  const target = reordered[targetIndex]!;
  reordered[index] = target;
  reordered[targetIndex] = current;

  for (let i = 0; i < reordered.length; i++) {
    const img = reordered[i]!;
    await supabase
      .from("product_images")
      .update({ sort_order: i })
      .eq("id", img.id);
  }

  revalidatePath(`/admin/products/${image.product_id}/edit`);
  revalidatePath("/products");
  return { ok: true };
}

/* ============================================================
   Product videos (direct-to-storage upload via signed URL)
   ============================================================ */

export async function prepareProductVideoUploadAction(
  productId: string,
  mimeType: string
): Promise<PrepareProductVideoResult> {
  const { supabase, authorized } = await requireAdmin();
  if (!authorized) return { ok: false, error: "غير مصرح لك بهذا الإجراء" };
  if (!UUID_REGEX.test(productId)) {
    return { ok: false, error: "معرّف المنتج غير صحيح" };
  }

  const ext = VIDEO_EXT_BY_TYPE[String(mimeType ?? "").trim().toLowerCase()];
  if (!ext) {
    return {
      ok: false,
      error: "صيغة الفيديو غير مدعومة — المسموح: MP4 أو WebM",
    };
  }

  const { data: product } = await supabase
    .from("products")
    .select("id")
    .eq("id", productId)
    .maybeSingle();
  if (!product) return { ok: false, error: "المنتج غير موجود" };

  const { data: existingVideos } = await supabase
    .from("product_videos")
    .select("id")
    .eq("product_id", productId);
  if ((existingVideos?.length ?? 0) >= MAX_PRODUCT_VIDEOS) {
    return {
      ok: false,
      error: `الحد الأقصى ${MAX_PRODUCT_VIDEOS} فيديوهات لكل منتج`,
    };
  }

  const path = `videos/${productId}/${Date.now()}-${crypto.randomUUID()}.${ext}`;
  const { data: signed, error } = await supabase.storage
    .from(STORAGE_BUCKET)
    .createSignedUploadUrl(path);
  if (error || !signed) {
    console.error("[products] signed video upload failed:", error?.message);
    return {
      ok: false,
      error: "تعذر تجهيز رفع الفيديو — تحقق من الاتصال وحاول مرة أخرى",
    };
  }

  return { ok: true, path: signed.path || path, token: signed.token };
}

export async function addProductVideoAction(input: {
  productId: string;
  storagePath: string;
  title?: string;
}): Promise<ActionResult> {
  const { supabase, authorized } = await requireAdmin();
  if (!authorized) return { ok: false, error: "غير مصرح لك بهذا الإجراء" };

  const productId =
    typeof input?.productId === "string" ? input.productId.trim() : "";
  const storagePath =
    typeof input?.storagePath === "string" ? input.storagePath.trim() : "";

  if (!UUID_REGEX.test(productId)) {
    return { ok: false, error: "معرّف المنتج غير صحيح" };
  }
  if (
    !VIDEO_STORAGE_PATH_PATTERN.test(storagePath) ||
    !storagePath.startsWith(`videos/${productId}/`)
  ) {
    return { ok: false, error: "مسار الفيديو غير صحيح" };
  }

  const rawTitle = typeof input?.title === "string" ? input.title.trim() : "";
  const title = rawTitle ? rawTitle.slice(0, MAX_VIDEO_TITLE_LENGTH) : null;

  const { data: existingVideos } = await supabase
    .from("product_videos")
    .select("id, sort_order")
    .eq("product_id", productId)
    .order("sort_order", { ascending: true });

  const list = existingVideos ?? [];
  if (list.length >= MAX_PRODUCT_VIDEOS) {
    await supabase.storage.from(STORAGE_BUCKET).remove([storagePath]);
    return {
      ok: false,
      error: `الحد الأقصى ${MAX_PRODUCT_VIDEOS} فيديوهات لكل منتج`,
    };
  }

  const lastOrder = list.reduce(
    (max: number, row: { sort_order?: number | null }) =>
      Math.max(max, Number(row.sort_order) || 0),
    -1
  );

  const { error } = await supabase.from("product_videos").insert({
    product_id: productId,
    storage_path: storagePath,
    title,
    sort_order: lastOrder + 1,
  });

  if (error) {
    console.error("[products] video insert failed:", error.message);
    // Don't leave an orphaned file in Storage.
    await supabase.storage.from(STORAGE_BUCKET).remove([storagePath]);
    return { ok: false, error: "تعذر حفظ الفيديو — حاول مرة أخرى" };
  }

  revalidateStore(productId);
  return { ok: true };
}

export async function deleteProductVideoAction(
  videoId: string
): Promise<ActionResult> {
  const { supabase, authorized } = await requireAdmin();
  if (!authorized) return { ok: false, error: "غير مصرح لك بهذا الإجراء" };
  if (!UUID_REGEX.test(videoId)) {
    return { ok: false, error: "معرّف الفيديو غير صحيح" };
  }

  const { data: video } = await supabase
    .from("product_videos")
    .select("id, product_id, storage_path")
    .eq("id", videoId)
    .maybeSingle();

  if (!video) return { ok: false, error: "الفيديو غير موجود" };

  if (video.storage_path && !/^https?:\/\//i.test(video.storage_path)) {
    await supabase.storage.from(STORAGE_BUCKET).remove([video.storage_path]);
  }

  const { error } = await supabase
    .from("product_videos")
    .delete()
    .eq("id", videoId);

  if (error) return { ok: false, error: "تعذر حذف الفيديو" };

  revalidateStore(video.product_id);
  return { ok: true };
}

export async function moveProductVideoAction(
  videoId: string,
  direction: "up" | "down"
): Promise<ActionResult> {
  const { supabase, authorized } = await requireAdmin();
  if (!authorized) return { ok: false, error: "غير مصرح لك بهذا الإجراء" };
  if (!UUID_REGEX.test(videoId)) {
    return { ok: false, error: "معرّف الفيديو غير صحيح" };
  }
  if (direction !== "up" && direction !== "down") {
    return { ok: false, error: "اتجاه غير صحيح" };
  }

  const { data: video } = await supabase
    .from("product_videos")
    .select("id, product_id")
    .eq("id", videoId)
    .maybeSingle();

  if (!video) return { ok: false, error: "الفيديو غير موجود" };

  const { data: allVideos } = await supabase
    .from("product_videos")
    .select("id")
    .eq("product_id", video.product_id)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  const list = allVideos ?? [];
  const index = list.findIndex((v: { id: string }) => v.id === videoId);
  if (index === -1) return { ok: false, error: "الفيديو غير موجود" };

  const targetIndex = direction === "up" ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= list.length) return { ok: true };

  const reordered = list.slice();
  const current = reordered[index]!;
  const target = reordered[targetIndex]!;
  reordered[index] = target;
  reordered[targetIndex] = current;

  for (let i = 0; i < reordered.length; i++) {
    const item = reordered[i]!;
    await supabase
      .from("product_videos")
      .update({ sort_order: i })
      .eq("id", item.id);
  }

  revalidateStore(video.product_id);
  return { ok: true };
}
