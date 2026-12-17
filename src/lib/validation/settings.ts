import { z } from "zod";
import { HOME_SECTION_IDS, DEFAULT_HOME_SECTIONS } from "@/lib/settings-shared";

const optionalUrl = z
  .string()
  .trim()
  .url("رابط غير صحيح")
  .max(200, "الرابط طويل جدًا")
  .nullable();

const optionalEmail = z
  .string()
  .trim()
  .email("بريد إلكتروني غير صحيح")
  .max(120, "البريد الإلكتروني طويل جدًا")
  .nullable();

const optionalPhone = z
  .string()
  .trim()
  .max(20, "الرقم طويل جدًا")
  .nullable();

/** Full public image URL (Supabase Storage or external). */
const imageUrl = z
  .string()
  .trim()
  .url("رابط الصورة غير صحيح")
  .max(500, "رابط الصورة طويل جدًا");

/** Offers card image: full public URL (Supabase Storage) or null. */
const optionalImageUrl = imageUrl.nullable();

/** "all" shows every active category; otherwise a cap between 1 and 20. */
const homeCategoriesCount = z.union([
  z.literal("all"),
  z.coerce
    .number()
    .int("عدد التصنيفات يجب أن يكون رقمًا صحيحًا")
    .min(1, "الحد الأدنى تصنيف واحد")
    .max(20, "الحد الأقصى 20 تصنيفًا"),
]);

export const settingsSchema = z
  .object({
    maintenanceMode: z.boolean(),
    maintenanceMessage: z
      .string()
      .trim()
      .min(2, "أدخل رسالة الصيانة")
      .max(500, "رسالة الصيانة طويلة جدًا"),
    announcement: z
      .string()
      .trim()
      .max(120, "الإعلان طويل جدًا")
      .nullable(),
    storePhone: optionalPhone,
    storeEmail: optionalEmail,
    whatsapp: optionalPhone,
    facebookUrl: optionalUrl,
    instagramUrl: optionalUrl,
    shippingNote: z
      .string()
      .trim()
      .min(2, "أدخل ملاحظة الشحن")
      .max(120, "ملاحظة الشحن طويلة جدًا"),
    bannerImages: z
      .array(imageUrl)
      .max(12, "الحد الأقصى 12 صورة للبانر"),
    homeCategoriesCount,
    offersEnabled: z.boolean(),
    offersImage: optionalImageUrl,
    metaPixelId: z
      .string()
      .trim()
      .regex(/^\d{10,20}$/, "Meta Pixel ID يجب أن يكون أرقامًا فقط (10 إلى 20 رقمًا)")
      .nullable()
      .optional(),
    homeSections: z
      .array(
        z.object({
          id: z.enum(HOME_SECTION_IDS),
          enabled: z.boolean(),
        })
      )
      .min(1, "يجب إبقاء قسم واحد على الأقل"),
  })
  .refine(
    (data) => {
      const ids = data.homeSections.map((s) => s.id);
      return (
        new Set(ids).size === ids.length &&
        ids.every((id) =>
          (HOME_SECTION_IDS as readonly string[]).includes(id)
        ) &&
        (HOME_SECTION_IDS as readonly string[]).every((id) =>
          ids.includes(id as (typeof HOME_SECTION_IDS)[number])
        )
      );
    },
    { message: "قائمة أقسام الصفحة الرئيسية غير صحيحة" }
  )
  .refine((data) => data.homeSections.some((s) => s.enabled), {
    message: "يجب إبقاء قسم واحد مفعّل على الأقل",
  });

export type SettingsInput = z.infer<typeof settingsSchema>;

export const DEFAULT_HOME_SECTIONS_VALUE = DEFAULT_HOME_SECTIONS;
