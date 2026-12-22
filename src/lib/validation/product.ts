import { z } from "zod";
import {
  PLATFORM_VALUE_MAX_LENGTH,
  PLATFORM_VALUE_PATTERN,
} from "@/lib/platforms";
import {
  MAX_QUANTITY_TIERS,
  MAX_TIER_QUANTITY,
  MIN_TIER_QUANTITY,
} from "@/lib/offers";

export const SLUG_REGEX = /^[a-z0-9\u0600-\u06FF]+(?:-[a-z0-9\u0600-\u06FF]+)*$/;

const HEX_REGEX = /^#[0-9A-Fa-f]{6}$/;

export const productColorSchema = z.object({
  name: z.string().trim().min(1, "أدخل اسم اللون").max(40, "اسم اللون طويل جدًا"),
  hex: z
    .string()
    .trim()
    .regex(HEX_REGEX, "اللون يجب أن يكون بصيغة HEX مثل #FFFFFF"),
});

export const productSizeSchema = z.object({
  size: z.string().trim().min(1, "أدخل المقاس").max(10, "المقاس طويل جدًا"),
  stock: z.coerce
    .number({ invalid_type_error: "أدخل كمية المخزون" })
    .int("المخزون يجب أن يكون رقمًا صحيحًا")
    .min(0, "المخزون لا يمكن أن يكون سالبًا")
    .max(100_000, "المخزون كبير جدًا"),
});

export const productQuantityTierSchema = z.object({
  quantity: z.coerce
    .number({ invalid_type_error: "أدخل عدد القطع" })
    .int("عدد القطع يجب أن يكون رقمًا صحيحًا")
    .min(MIN_TIER_QUANTITY, `أقل عدد للعرض ${MIN_TIER_QUANTITY} قطع`)
    .max(MAX_TIER_QUANTITY, `أقصى عدد للعرض ${MAX_TIER_QUANTITY} قطع`),
  totalPrice: z.coerce
    .number({ invalid_type_error: "أدخل سعر العرض" })
    .positive("سعر العرض يجب أن يكون أكبر من صفر")
    .max(1_000_000, "سعر العرض كبير جدًا"),
});

export const productFormSchema = z
  .object({
    name: z.string().trim().min(2, "اسم المنتج مطلوب").max(120, "الاسم طويل جدًا"),
    slug: z
      .string()
      .trim()
      .min(1, "الرابط (slug) مطلوب")
      .max(90, "الرابط طويل جدًا")
      .regex(SLUG_REGEX, "الرابط يقبل حروفًا وأرقامًا وشرطة (-) فقط"),
    description: z.string().trim().max(2000, "الوصف طويل جدًا").optional(),
    categoryId: z
      .string()
      .trim()
      .uuid("يرجى اختيار التصنيف")
      .nullable()
      .refine((v) => v !== null, { message: "يرجى اختيار التصنيف" }),
    material: z.string().trim().max(60, "الخامة طويلة جدًا").optional(),
    gender: z.string().trim().max(20, "قيمة الجنس طويلة").optional(),
    fit: z.string().trim().max(40, "القصّة طويلة جدًا").optional(),
    usageNote: z.string().trim().max(120, "الاستخدام طويل جدًا").optional(),
    price: z.coerce
      .number({ invalid_type_error: "أدخل السعر" })
      .positive("السعر يجب أن يكون أكبر من صفر")
      .max(1_000_000, "السعر كبير جدًا"),
    platform: z
      .string()
      .trim()
      .toLowerCase()
      .min(1, "يرجى اختيار منصة التوريد للمنتج")
      .max(PLATFORM_VALUE_MAX_LENGTH, "معرّف منصة التوريد طويل جدًا")
      .regex(
        PLATFORM_VALUE_PATTERN,
        "منصة التوريد غير صحيحة — اختر منصة من الإعدادات"
      ),
    costPrice: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
      z.coerce
        .number({ invalid_type_error: "أدخل سعر التكلفة الحقيقي" })
        .min(0, "سعر التكلفة لا يمكن أن يكون سالبًا")
        .max(1_000_000, "سعر التكلفة كبير جدًا")
    ),
    supplierUrl: z
      .string()
      .trim()
      .max(500, "رابط المورد طويل جدًا")
      .optional()
      .refine(
        (v) => !v || /^https?:\/\/\S+$/i.test(v),
        "رابط المورد يجب أن يبدأ بـ http:// أو https://"
      ),
    supplierNote: z.string().trim().max(300, "ملاحظات المورد طويلة جدًا").optional(),
    oldPrice: z.coerce
      .number({ invalid_type_error: "أدخل السعر القديم" })
      .positive("السعر القديم يجب أن يكون أكبر من صفر")
      .max(1_000_000, "السعر القديم كبير جدًا")
      .nullable(),
    isActive: z.boolean(),
    featured: z.boolean(),
    freeShipping: z.boolean().default(false),
    sizes: z
      .array(productSizeSchema)
      .min(1, "أضف مقاسًا واحدًا على الأقل")
      .max(20, "عدد المقاسات كبير جدًا"),
    colors: z
      .array(productColorSchema)
      .max(12, "عدد الألوان كبير جدًا")
      .default([]),
    quantityTiers: z
      .array(productQuantityTierSchema)
      .max(MAX_QUANTITY_TIERS, `الحد الأقصى ${MAX_QUANTITY_TIERS} عروض كمية`)
      .default([]),
    bundleProductId: z
      .string()
      .trim()
      .uuid("المنتج المرافق غير صحيح")
      .nullable()
      .default(null),
    bundlePrice: z
      .preprocess(
        (v) => (typeof v === "string" && v.trim() === "" ? null : v),
        z.coerce
          .number({ invalid_type_error: "أدخل سعر الباقة" })
          .positive("سعر الباقة يجب أن يكون أكبر من صفر")
          .max(1_000_000, "سعر الباقة كبير جدًا")
          .nullable()
      )
      .default(null),
  })
  .superRefine((data, ctx) => {
    const seenQuantities = new Set<number>();
    data.quantityTiers.forEach((tier, index) => {
      if (seenQuantities.has(tier.quantity)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "لا يمكن تكرار نفس عدد القطع في أكثر من عرض",
          path: ["quantityTiers", index, "quantity"],
        });
      } else {
        seenQuantities.add(tier.quantity);
      }
      const regularTotal = Math.round(data.price * tier.quantity * 100) / 100;
      if (tier.totalPrice >= regularTotal) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "سعر العرض يجب أن يكون أقل من السعر العادي",
          path: ["quantityTiers", index, "totalPrice"],
        });
      }
    });

    if (data.bundleProductId && data.bundlePrice === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "أدخل سعر الباقة مع المنتج المرافق",
        path: ["bundlePrice"],
      });
    }
    if (!data.bundleProductId && data.bundlePrice !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "اختر المنتج المرافق أولًا",
        path: ["bundleProductId"],
      });
    }
  })
  .refine((data) => data.oldPrice === null || data.oldPrice > data.price, {
    message: "السعر القديم يجب أن يكون أكبر من السعر الحالي",
    path: ["oldPrice"],
  });

export type ProductFormInput = z.infer<typeof productFormSchema>;

export const ACCEPTED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
] as const;

export const MAX_IMAGE_SIZE_BYTES = 4 * 1024 * 1024; // 4MB
export const MAX_PRODUCT_IMAGES = 8;

export const ACCEPTED_VIDEO_TYPES = ["video/mp4", "video/webm"] as const;
export const MAX_VIDEO_SIZE_BYTES = 50 * 1024 * 1024; // 50MB
export const MAX_PRODUCT_VIDEOS = 3;
export const MAX_VIDEO_TITLE_LENGTH = 80;
