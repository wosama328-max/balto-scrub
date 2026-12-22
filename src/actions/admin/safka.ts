"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { readOrderRegistrationState } from "@/lib/db/orders";
import { ensureSafkaIntegration } from "@/lib/db/safka";
import { ORDER_REGISTRATION_LEASE_SECONDS } from "@/lib/constants";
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
  SafkaRegistrationActionResult,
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
  if (!user) return { supabase, authorized: false as const, user: null };
  return { supabase, authorized: true as const, user };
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

function registrationMigrationMessage(raw: string): string | null {
  if (
    /42P01|42P02|PGRST202|42703|does not exist|schema cache|Could not find/i.test(
      raw
    )
  ) {
    return "أعمدة ودوال قفل تسجيل صفقة غير جاهزة — شغّل sql/19_safka_order_registration_lock.sql في Supabase SQL Editor ثم أعد المحاولة";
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
   Orders: real-time registration lock on Safka + serial linking
   ============================================================ */

export async function claimSafkaOrderRegistrationAction(
  orderId: string,
  options: { allowRegistered?: boolean } = {}
): Promise<SafkaRegistrationActionResult> {
  const { supabase, authorized, user } = await requireAdmin();
  if (!authorized) return { ok: false, error: "غير مصرح لك بهذا الإجراء" };
  if (!UUID_REGEX.test(orderId)) {
    return { ok: false, error: "معرّف الطلب غير صحيح" };
  }

  const allowRegistered = options?.allowRegistered === true;

  try {
    const { data, error } = await supabase.rpc(
      "safka_claim_order_registration",
      {
        p_order_id: orderId,
        p_allow_registered: allowRegistered,
        p_lease_seconds: ORDER_REGISTRATION_LEASE_SECONDS,
      }
    );
    const state = await readOrderRegistrationState(
      supabase,
      orderId,
      user.id
    );

    if (error) {
      return {
        ok: false,
        error:
          registrationMigrationMessage(error.message) ??
          "تعذر بدء التسجيل — حاول مرة أخرى",
        state,
      };
    }

    const result = (data ?? {}) as Record<string, unknown>;
    if (result.ok !== true) {
      const code = String(result.code ?? "");
      const lockedEmail =
        typeof result.locked_by_email === "string"
          ? result.locked_by_email
          : "";
      if (code === "already_registered") {
        return {
          ok: false,
          error: "تم تسجيل هذا الطلب على صفقة بالفعل",
          state,
        };
      }
      if (code === "locked") {
        const actionLabel = allowRegistered
          ? "تعديل الربط"
          : "التسجيل";
        return {
          ok: false,
          error: lockedEmail
            ? `جاري ${actionLabel} بواسطة ${lockedEmail}`
            : `جاري ${actionLabel} بواسطة حساب آخر`,
          state,
        };
      }
      if (code === "not_found") {
        return { ok: false, error: "الطلب غير موجود", state };
      }
      if (code === "unauthorized") {
        return { ok: false, error: "غير مصرح لك بهذا الإجراء", state };
      }
      return {
        ok: false,
        error: "تعذر بدء التسجيل — حاول مرة أخرى",
        state,
      };
    }

    revalidatePath("/admin/orders");
    revalidatePath(`/admin/orders/${orderId}`);
    return {
      ok: true,
      message: allowRegistered
        ? "تم قفل الطلب للتعديل — التعديل محجوز لحسابك"
        : "تم بدء التسجيل — الطلب محجوز لحسابك",
      state,
    };
  } catch (err) {
    const raw = errorMessage(err);
    return {
      ok: false,
      error: registrationMigrationMessage(raw) ?? raw,
      state: null,
    };
  }
}

export async function heartbeatSafkaOrderRegistrationAction(
  orderId: string
): Promise<{ ok: boolean }> {
  const { supabase, authorized } = await requireAdmin();
  if (!authorized) return { ok: false };
  if (!UUID_REGEX.test(orderId)) return { ok: false };

  try {
    const { data, error } = await supabase.rpc(
      "safka_heartbeat_order_registration",
      {
        p_order_id: orderId,
        p_lease_seconds: ORDER_REGISTRATION_LEASE_SECONDS,
      }
    );
    if (error) return { ok: false };
    return { ok: Boolean((data as Record<string, unknown> | null)?.ok) };
  } catch {
    return { ok: false };
  }
}

export async function releaseSafkaOrderRegistrationAction(
  orderId: string
): Promise<SafkaRegistrationActionResult> {
  const { supabase, authorized, user } = await requireAdmin();
  if (!authorized) return { ok: false, error: "غير مصرح لك بهذا الإجراء" };
  if (!UUID_REGEX.test(orderId)) {
    return { ok: false, error: "معرّف الطلب غير صحيح" };
  }

  try {
    const { data, error } = await supabase.rpc(
      "safka_release_order_registration",
      { p_order_id: orderId }
    );
    const state = await readOrderRegistrationState(
      supabase,
      orderId,
      user.id
    );

    if (error) {
      return {
        ok: false,
        error:
          registrationMigrationMessage(error.message) ??
          "تعذر إلغاء التسجيل — حاول مرة أخرى",
        state,
      };
    }

    const result = (data ?? {}) as Record<string, unknown>;
    if (result.ok !== true) {
      const code = String(result.code ?? "");
      if (code === "unauthorized") {
        return { ok: false, error: "غير مصرح لك بهذا الإجراء", state };
      }
      return {
        ok: false,
        error: "تعذر إلغاء التسجيل — حاول مرة أخرى",
        state,
      };
    }

    revalidatePath("/admin/orders");
    revalidatePath(`/admin/orders/${orderId}`);
    return { ok: true, message: "تم إلغاء التسجيل", state };
  } catch (err) {
    const raw = errorMessage(err);
    return {
      ok: false,
      error: registrationMigrationMessage(raw) ?? raw,
      state: null,
    };
  }
}

export async function linkSafkaOrderAction(
  orderId: string,
  serialNumber: string
): Promise<SafkaRegistrationActionResult> {
  const { supabase, authorized, user } = await requireAdmin();
  if (!authorized) return { ok: false, error: "غير مصرح لك بهذا الإجراء" };
  if (!UUID_REGEX.test(orderId)) {
    return { ok: false, error: "معرّف الطلب غير صحيح" };
  }

  const raw = String(serialNumber ?? "").trim();
  if (raw.length > 80) {
    return { ok: false, error: "رقم طلب صفقة طويل جدًا" };
  }
  const value = raw.length > 0 ? raw : null;

  try {
    const { data, error } = await supabase.rpc(
      "safka_complete_order_registration",
      {
        p_order_id: orderId,
        p_serial: value,
      }
    );
    const state = await readOrderRegistrationState(
      supabase,
      orderId,
      user.id
    );

    if (error) {
      return {
        ok: false,
        error:
          registrationMigrationMessage(error.message) ??
          (/23505|duplicate/i.test(`${error.code ?? ""} ${error.message}`)
            ? "رقم طلب صفقة هذا مرتبط بطلب آخر بالفعل"
            : "تعذر حفظ رقم طلب صفقة"),
        state,
      };
    }

    const result = (data ?? {}) as Record<string, unknown>;
    if (result.ok !== true) {
      const code = String(result.code ?? "");
      const lockedEmail =
        typeof result.locked_by_email === "string"
          ? result.locked_by_email
          : "";
      if (code === "duplicate_serial") {
        return {
          ok: false,
          error: "رقم طلب صفقة هذا مرتبط بطلب آخر بالفعل",
          state,
        };
      }
      if (code === "already_registered") {
        return {
          ok: false,
          error: "تم تسجيل هذا الطلب على صفقة بالفعل",
          state,
        };
      }
      if (code === "locked") {
        return {
          ok: false,
          error: lockedEmail
            ? `جاري التسجيل بواسطة ${lockedEmail}`
            : "جاري التسجيل بواسطة حساب آخر",
          state,
        };
      }
      if (code === "claim_required") {
        return {
          ok: false,
          error:
            "انتهت مهلة التسجيل أو لم تبدأه — اضغط «بدء التسجيل» أولًا",
          state,
        };
      }
      if (code === "not_found") {
        return { ok: false, error: "الطلب غير موجود", state };
      }
      if (code === "unauthorized") {
        return { ok: false, error: "غير مصرح لك بهذا الإجراء", state };
      }
      if (code === "invalid_serial") {
        return { ok: false, error: "رقم طلب صفقة غير صحيح", state };
      }
      return { ok: false, error: "تعذر حفظ رقم طلب صفقة", state };
    }

    revalidatePath("/admin/orders");
    revalidatePath(`/admin/orders/${orderId}`);
    return {
      ok: true,
      state,
      message: value
        ? "تم تسجيل الطلب على صفقة — هيتحدّث تلقائيًا مع تغيّر حالته"
        : "تم تأكيد التسجيل على صفقة",
    };
  } catch (err) {
    const rawErr = errorMessage(err);
    return {
      ok: false,
      error: registrationMigrationMessage(rawErr) ?? rawErr,
      state: null,
    };
  }
}

/** Explicitly undo a confirmed registration (clears serial + statuses). */
export async function unlinkSafkaOrderRegistrationAction(
  orderId: string
): Promise<SafkaRegistrationActionResult> {
  const { supabase, authorized, user } = await requireAdmin();
  if (!authorized) return { ok: false, error: "غير مصرح لك بهذا الإجراء" };
  if (!UUID_REGEX.test(orderId)) {
    return { ok: false, error: "معرّف الطلب غير صحيح" };
  }

  try {
    const { data, error } = await supabase.rpc(
      "safka_unlink_order_registration",
      { p_order_id: orderId }
    );
    const state = await readOrderRegistrationState(
      supabase,
      orderId,
      user.id
    );

    if (error) {
      return {
        ok: false,
        error:
          registrationMigrationMessage(error.message) ??
          "تعذر إلغاء الربط — حاول مرة أخرى",
        state,
      };
    }

    const result = (data ?? {}) as Record<string, unknown>;
    if (result.ok !== true) {
      const code = String(result.code ?? "");
      const lockedEmail =
        typeof result.locked_by_email === "string"
          ? result.locked_by_email
          : "";
      if (code === "locked") {
        return {
          ok: false,
          error: lockedEmail
            ? `جاري تعديل الربط بواسطة ${lockedEmail}`
            : "جاري تعديل الربط بواسطة حساب آخر",
          state,
        };
      }
      if (code === "claim_required") {
        return {
          ok: false,
          error:
            "انتهت مهلة التعديل أو لم تبدأه — اضغط «تعديل رقم صفقة» أولًا",
          state,
        };
      }
      if (code === "not_found") {
        return { ok: false, error: "الطلب غير موجود", state };
      }
      if (code === "unauthorized") {
        return { ok: false, error: "غير مصرح لك بهذا الإجراء", state };
      }
      return { ok: false, error: "تعذر إلغاء الربط — حاول مرة أخرى", state };
    }

    revalidatePath("/admin/orders");
    revalidatePath(`/admin/orders/${orderId}`);
    return { ok: true, message: "تم إلغاء الربط بصفقة", state };
  } catch (err) {
    const rawErr = errorMessage(err);
    return {
      ok: false,
      error: registrationMigrationMessage(rawErr) ?? rawErr,
      state: null,
    };
  }
}
