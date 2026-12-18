import { z } from "zod";
import {
  HOME_SECTION_IDS,
  DEFAULT_HOME_SECTIONS,
  isValidBannerLink,
} from "@/lib/settings-shared";
import {
  MAX_FREE_SHIPPING_THRESHOLD,
  MAX_SHIPPING_FEE,
  SHIPPING_MODES,
} from "@/lib/shipping";
import {
  DEFAULT_PLATFORMS,
  MAX_SUPPLIER_PLATFORMS,
  PLATFORM_LABEL_MAX_LENGTH,
  PLATFORM_VALUE_MAX_LENGTH,
  PLATFORM_VALUE_PATTERN,
} from "@/lib/platforms";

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

/** Banner destination: internal `/path` or external http(s) URL, or null. */
const bannerLink = z
  .string()
  .trim()
  .max(500, "رابط البانر طويل جدًا")
  .refine(
    (value) => value === "" || isValidBannerLink(value),
    "رابط البانر يجب أن يبدأ بـ / أو http:// أو https://"
  )
  .nullable()
  .transform((value) => (value && value.length > 0 ? value : null));

/** Accepts the new `{ image, link }` object and legacy plain URL strings. */
const bannerSlide = z.union([
  imageUrl.transform((image) => ({ image, link: null as string | null })),
  z
    .object({
      image: imageUrl,
      link: bannerLink.optional(),
    })
    .transform((slide) => ({ image: slide.image, link: slide.link ?? null })),
]);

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
    productPlatforms: z
      .array(
        z.object({
          value: z
            .string()
            .trim()
            .toLowerCase()
            .min(1, "أدخل معرّف المنصة")
            .max(PLATFORM_VALUE_MAX_LENGTH, "معرّف المنصة طويل جدًا")
            .regex(
              PLATFORM_VALUE_PATTERN,
              "معرّف المنصة يقبل حروفًا وأرقامًا وشرطة (-) فقط"
            ),
          label: z
            .string()
            .trim()
            .min(1, "أدخل اسم المنصة")
            .max(PLATFORM_LABEL_MAX_LENGTH, "اسم المنصة طويل جدًا"),
        })
      )
      .min(1, "أضف منصة توريد واحدة على الأقل")
      .max(MAX_SUPPLIER_PLATFORMS, `الحد الأقصى ${MAX_SUPPLIER_PLATFORMS} منصة`)
      .refine(
        (items) =>
          new Set(items.map((item) => item.value.toLowerCase())).size ===
          items.length,
        "لا يمكن تكرار نفس معرّف المنصة"
      )
      .default(DEFAULT_PLATFORMS.map((platform) => ({ ...platform }))),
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
      .array(bannerSlide)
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
    shippingMode: z.enum(SHIPPING_MODES).default("flat"),
    shippingFee: z.coerce
      .number()
      .min(0, "رسوم الشحن لا يمكن أن تكون سالبة")
      .max(MAX_SHIPPING_FEE, "رسوم الشحن أكبر من الحد المسموح")
      .default(50),
    freeShippingThreshold: z.coerce
      .number()
      .min(0, "حد الشحن المجاني لا يمكن أن يكون سالبًا")
      .max(MAX_FREE_SHIPPING_THRESHOLD, "حد الشحن المجاني كبير جدًا")
      .default(1000),
    governorateFees: z
      .record(
        z.string().trim().min(1),
        z.coerce
          .number()
          .min(0, "رسوم المحافظة لا يمكن أن تكون سالبة")
          .max(MAX_SHIPPING_FEE, "رسوم المحافظة أكبر من الحد المسموح")
      )
      .default({}),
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
