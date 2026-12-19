"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ensureSafkaIntegration } from "@/lib/db/safka";
import {
  SafkaApiError,
  fetchAllSafkaPriceList,
  getSafkaProductById,
  listSafkaProducts,
} from "@/lib/safka/client";
import {
  normalizeSafkaProduct,
  type SafkaPricingMode,
} from "@/lib/safka/normalize";
import { toSafkaProductListItems } from "@/lib/safka/product-list";
import { buildGovernorateFeesFromPriceList } from "@/lib/safka/price-list";
import type {
  SafkaImportResult,
  SafkaPriceListSyncResult,
  SafkaProductListResult,
  SafkaShippingApplyResult,
  SafkaSimpleResult,
  SafkaTestResult,
} from "@/lib/safka/admin-types";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function requireAdmin() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { supabase, authorized: false as const };
  return { supabase, authorized: true as const };
}

function errorMessage(err: unknown): string {
  if (err instanceof SafkaApiError) return err.message;
  if (err instanceof Error) return err.message;
  return "خطأ غير معروف";
}

function dbMigrationMessage(raw: string): string | null {
  if (
    /42P01|42P02|PGRST202|does not exist|schema cache|Could not find/i.test(raw)
  ) {
    return "جداول ودوال تكامل صفقة غير جاهزة — شغّل sql/14_safka_integration.sql في Supabase SQL Editor ثم أعد المحاولة";
  }
  return null;
}

/* ============================================================
   Connection: API key + webhook secret
   ============================================================ */

export async function saveSafkaKeyAction(
  apiKeyInput: string
): Promise<SafkaSimpleResult> {
  const { supabase, authorized } = await requireAdmin();
  if (!authorized) return { ok: false, error: "غير مصرح لك بهذا الإجراء" };

  const apiKey = String(apiKeyInput ?? "").trim();
  if (!apiKey) return { ok: false, error: "أدخل مفتاح API الخاص بصفقة" };
  if (apiKey.length > 300) return { ok: false, error: "مفتاح API طويل جدًا" };

  try {
    await ensureSafkaIntegration(supabase);
    const { error } = await supabase
      .from("safka_integration")
      .update({
        api_key: apiKey,
        api_key_id: null,
        key_name: null,
        connected_at: null,
        last_verified_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", true);

    if (error) {
      return {
        ok: false,
        error: dbMigrationMessage(error.message) ?? "تعذر حفظ مفتاح API",
      };
    }
    revalidatePath("/admin/safka");
    return { ok: true, message: "تم حفظ مفتاح API" };
  } catch (err) {
    const raw = errorMessage(err);
    return { ok: false, error: dbMigrationMessage(raw) ?? raw };
  }
}

export async function clearSafkaKeyAction(): Promise<SafkaSimpleResult> {
  const { supabase, authorized } = await requireAdmin();
  if (!authorized) return { ok: false, error: "غير مصرح لك بهذا الإجراء" };

  try {
    await ensureSafkaIntegration(supabase);
    const { error } = await supabase
      .from("safka_integration")
      .update({
        api_key: null,
        api_key_id: null,
        key_name: null,
        connected_at: null,
        last_verified_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", true);

    if (error) return { ok: false, error: "تعذر حذف مفتاح API" };
    revalidatePath("/admin/safka");
    return { ok: true, message: "تم حذف مفتاح API" };
  } catch (err) {
    const raw = errorMessage(err);
    return { ok: false, error: dbMigrationMessage(raw) ?? raw };
  }
}

export async function rotateSafkaWebhookSecretAction(): Promise<SafkaSimpleResult> {
  const { supabase, authorized } = await requireAdmin();
  if (!authorized) return { ok: false, error: "غير مصرح لك بهذا الإجراء" };

  try {
    await ensureSafkaIntegration(supabase);
    const secret = randomBytes(24).toString("hex");
    const { error } = await supabase
      .from("safka_integration")
      .update({ webhook_secret: secret, updated_at: new Date().toISOString() })
      .eq("id", true);
    if (error) return { ok: false, error: "تعذر تجديد الكود السري" };
    revalidatePath("/admin/safka");
    return {
      ok: true,
      message: "تم تجديد الكود السري — حدّث روابط الويبهوك في صفقة",
    };
  } catch (err) {
    const raw = errorMessage(err);
    return { ok: false, error: dbMigrationMessage(raw) ?? raw };
  }
}

export async function testSafkaConnectionAction(
  apiKeyOverride?: string
): Promise<SafkaTestResult> {
  const { supabase, authorized } = await requireAdmin();
  if (!authorized) return { ok: false, error: "غير مصرح لك بهذا الإجراء" };

  try {
    const integration = await ensureSafkaIntegration(supabase);
    const override = String(apiKeyOverride ?? "").trim();
    const apiKey = override || integration.api_key || "";
    if (!apiKey) {
      return { ok: false, error: "أدخل مفتاح API أولًا ثم اختبر الاتصال" };
    }

    const result = await listSafkaProducts(apiKey, { page: 1, size: 1 });
    if (!override) {
      await supabase
        .from("safka_integration")
        .update({
          last_verified_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", true);
    }
    return {
      ok: true,
      totalItems: result.totalItems,
      sampleName: result.data[0]?.name ?? null,
      message: `الاتصال ناجح — ${result.totalItems} منتج متاح على صفقة`,
    };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/* ============================================================
   Products: browse + import / sync a Safka product into the store
   ============================================================ */

export async function listSafkaProductsAction(
  input: { query?: string; page?: number } = {}
): Promise<SafkaProductListResult> {
  const { supabase, authorized } = await requireAdmin();
  if (!authorized) return { ok: false, error: "غير مصرح لك بهذا الإجراء" };

  const query = String(input.query ?? "").trim().slice(0, 80);
  const pageRaw = Number(input.page);
  const page = Number.isFinite(pageRaw)
    ? Math.min(100, Math.max(1, Math.floor(pageRaw)))
    : 1;

  try {
    const integration = await ensureSafkaIntegration(supabase);
    if (!integration.api_key) {
      return { ok: false, error: "أضف مفتاح API الخاص بصفقة أولًا" };
    }
    const result = await listSafkaProducts(integration.api_key, {
      page,
      size: 12,
      query,
    });
    return {
      ok: true,
      items: toSafkaProductListItems(result.data),
      totalItems: result.totalItems,
      pages: result.pages,
      currentPage: result.currentPage,
    };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export type ImportSafkaOptions = {
  categoryId?: string | null;
  pricingMode?: SafkaPricingMode;
  marginPercent?: number;
};

export async function importSafkaProductAction(
  safkaProductId: string,
  options: ImportSafkaOptions = {}
): Promise<SafkaImportResult> {
  const { supabase, authorized } = await requireAdmin();
  if (!authorized) return { ok: false, error: "غير مصرح لك بهذا الإجراء" };

  const id = String(safkaProductId ?? "").trim();
  if (!id || id.length > 80) {
    return { ok: false, error: "معرّف منتج صفقة غير صحيح" };
  }

  const categoryId =
    typeof options.categoryId === "string" &&
    UUID_REGEX.test(options.categoryId.trim())
      ? options.categoryId.trim()
      : null;
  const pricingMode: SafkaPricingMode =
    options.pricingMode === "margin" ? "margin" : "suggested";
  const marginRaw = Number(options.marginPercent);
  const marginPercent = Number.isFinite(marginRaw)
    ? Math.min(1000, Math.max(0, marginRaw))
    : 0;

  try {
    const integration = await ensureSafkaIntegration(supabase);
    if (!integration.api_key) {
      return { ok: false, error: "أضف مفتاح API الخاص بصفقة أولًا" };
    }

    const product = await getSafkaProductById(integration.api_key, id);
    const normalized = normalizeSafkaProduct(product, {
      categoryId,
      pricingMode,
      marginPercent,
    });

    const { data, error } = await supabase.rpc("safka_upsert_product", {
      p_secret: integration.webhook_secret,
      p_data: normalized,
    });
    if (error) {
      return {
        ok: false,
        error: dbMigrationMessage(error.message) ?? "تعذر استيراد المنتج",
      };
    }

    const result = (data ?? {}) as Record<string, unknown>;
    const productId = String(result.product_id ?? "");
    const slug = String(result.slug ?? normalized.slug);
    const created = Boolean(result.created);

    revalidatePath("/admin/safka");
    revalidatePath("/admin/products");
    revalidatePath("/admin");
    revalidatePath("/products");
    revalidatePath("/");
    if (slug) revalidatePath(`/products/${slug}`);
    if (productId) revalidatePath(`/admin/products/${productId}/edit`);

    return {
      ok: true,
      productId,
      slug,
      created,
      message: created
        ? `تم استيراد «${normalized.name}» إلى المتجر`
        : `تم تحديث «${normalized.name}» من صفقة`,
    };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/* ============================================================
   Price list: shipping governorates/prices + apply to settings
   ============================================================ */

export async function syncSafkaPriceListAction(): Promise<SafkaPriceListSyncResult> {
  const { supabase, authorized } = await requireAdmin();
  if (!authorized) return { ok: false, error: "غير مصرح لك بهذا الإجراء" };

  try {
    const integration = await ensureSafkaIntegration(supabase);
    if (!integration.api_key) {
      return { ok: false, error: "أضف مفتاح API الخاص بصفقة أولًا" };
    }
    const items = await fetchAllSafkaPriceList(integration.api_key);
    const now = new Date().toISOString();
    const { error } = await supabase
      .from("safka_integration")
      .update({
        price_list: items,
        price_list_synced_at: now,
        last_price_sync_at: now,
        updated_at: now,
      })
      .eq("id", true);
    if (error) return { ok: false, error: "تعذر حفظ قائمة الأسعار" };
    revalidatePath("/admin/safka");
    return {
      ok: true,
      count: items.length,
      message: `تم تحديث قائمة الأسعار (${items.length} محافظة/منطقة)`,
    };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

export async function applySafkaShippingFeesAction(): Promise<SafkaShippingApplyResult> {
  const { supabase, authorized } = await requireAdmin();
  if (!authorized) return { ok: false, error: "غير مصرح لك بهذا الإجراء" };

  try {
    const integration = await ensureSafkaIntegration(supabase);
    const { fees, matched, unmatched } = buildGovernorateFeesFromPriceList(
      integration.price_list
    );
    if (matched.length === 0) {
      return {
        ok: false,
        error: "لا توجد أسعار شحن محفوظة — اضغط «تحديث قائمة الأسعار» أولًا",
      };
    }

    const now = new Date().toISOString();
    const { error } = await supabase.from("settings").upsert(
      [
        { key: "shipping_mode", value: "governorates", updated_at: now },
        { key: "governorate_fees", value: fees, updated_at: now },
      ],
      { onConflict: "key" }
    );
    if (error) return { ok: false, error: "تعذر تحديث إعدادات الشحن" };

    revalidatePath("/", "layout");
    revalidatePath("/admin/settings");
    revalidatePath("/admin/safka");
    return {
      ok: true,
      feesCount: matched.length,
      unmatchedCount: unmatched.length,
      message: `تم تطبيق أسعار الشحن على ${matched.length} محافظة${
        unmatched.length > 0 ? ` (${unmatched.length} غير مطابقة)` : ""
      }`,
    };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/* ============================================================
   Orders: link a bitora order to its Safka serial number
   ============================================================ */

export async function linkSafkaOrderAction(
  orderId: string,
  serialNumber: string
): Promise<SafkaSimpleResult> {
  const { supabase, authorized } = await requireAdmin();
  if (!authorized) return { ok: false, error: "غير مصرح لك بهذا الإجراء" };
  if (!UUID_REGEX.test(orderId)) {
    return { ok: false, error: "معرّف الطلب غير صحيح" };
  }

  const raw = String(serialNumber ?? "").trim();
  if (raw.length > 80) {
    return { ok: false, error: "رقم طلب صفقة طويل جدًا" };
  }
  const value = raw.length > 0 ? raw : null;

  const { error } = await supabase
    .from("orders")
    .update(
      value === null
        ? {
            safka_serial_number: null,
            safka_order_id: null,
            safka_status: null,
            safka_status_ar: null,
            safka_status_updated_at: null,
            safka_rejection_reason: null,
          }
        : {
            safka_serial_number: value,
            safka_order_id: null,
            safka_status: null,
            safka_status_ar: null,
            safka_status_updated_at: null,
            safka_rejection_reason: null,
          }
    )
    .eq("id", orderId);

  if (error) {
    const migration = dbMigrationMessage(error.message);
    if (migration) return { ok: false, error: migration };
    if (/23505|duplicate/i.test(`${error.code ?? ""} ${error.message}`)) {
      return {
        ok: false,
        error: "رقم طلب صفقة هذا مرتبط بطلب آخر بالفعل",
      };
    }
    return { ok: false, error: "تعذر حفظ رقم طلب صفقة" };
  }

  revalidatePath("/admin/orders");
  revalidatePath(`/admin/orders/${orderId}`);
  return {
    ok: true,
    message: value
      ? "تم ربط الطلب برقم صفقة — هيتحدّث تلقائيًا مع تغيّر حالته"
      : "تم إلغاء ربط الطلب بصفقة",
  };
}
