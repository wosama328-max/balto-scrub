import { z } from "zod";
import { GOVERNORATES, MAX_QTY_PER_LINE, MAX_CART_LINES } from "@/lib/constants";
import { isValidCityForGovernorate } from "@/lib/locations";

/** Egyptian mobile numbers: 010 / 011 / 012 / 015 + 8 digits. */
export const EGYPT_PHONE_REGEX = /^01[0125][0-9]{8}$/;

const checkoutCustomerBaseSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "يرجى إدخال الاسم بالكامل")
    .max(80, "الاسم طويل جدًا"),
  phone: z
    .string()
    .trim()
    .regex(EGYPT_PHONE_REGEX, "رقم الهاتف غير صحيح — مثال: 01012345678"),
  alternatePhone: z.preprocess(
    (value) =>
      typeof value === "string" && value.trim() === "" ? null : value,
    z
      .string()
      .trim()
      .regex(
        EGYPT_PHONE_REGEX,
        "رقم الهاتف البديل غير صحيح — مثال: 01012345678"
      )
      .nullable()
      .optional()
  ),
  governorate: z
    .string()
    .trim()
    .min(1, "يرجى اختيار المحافظة")
    .refine((g) => (GOVERNORATES as readonly string[]).includes(g), {
      message: "المحافظة غير صحيحة",
    }),
  city: z
    .string()
    .trim()
    .min(1, "يرجى اختيار المدينة")
    .max(60, "اسم المدينة طويل جدًا"),
  address: z
    .string()
    .trim()
    .min(5, "يرجى إدخال العنوان بالتفصيل")
    .max(300, "العنوان طويل جدًا"),
  notes: z.string().trim().max(500, "الملاحظات طويلة جدًا").optional(),
});

function refineCustomerLocation(
  data: { governorate: string; city: string },
  ctx: z.RefinementCtx
) {
  if (!(GOVERNORATES as readonly string[]).includes(data.governorate)) return;
  if (data.city.trim() === "") return;
  if (!isValidCityForGovernorate(data.governorate, data.city)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "يرجى اختيار مدينة تابعة للمحافظة المختارة",
      path: ["city"],
    });
  }
}

export const checkoutCustomerSchema =
  checkoutCustomerBaseSchema.superRefine(refineCustomerLocation);

export const cartLineSchema = z.object({
  productId: z.string().uuid("معرّف المنتج غير صحيح"),
  size: z.string().trim().min(1, "المقاس مطلوب").max(10, "المقاس غير صحيح"),
  color: z
    .string()
    .trim()
    .min(1, "اللون غير صحيح")
    .max(40, "اسم اللون طويل جدًا")
    .nullable()
    .optional(),
  quantity: z
    .number()
    .int()
    .min(1, "الكمية غير صحيحة")
    .max(MAX_QTY_PER_LINE, `الحد الأقصى ${MAX_QTY_PER_LINE} قطع لكل مقاس`),
});

export const createOrderSchema = checkoutCustomerBaseSchema
  .extend({
    items: z
      .array(cartLineSchema)
      .min(1, "السلة فارغة")
      .max(MAX_CART_LINES, "عدد المنتجات في السلة كبير جدًا"),
  })
  .superRefine(refineCustomerLocation);

export type CheckoutCustomerInput = z.infer<typeof checkoutCustomerSchema>;
export type CartLineInput = z.infer<typeof cartLineSchema>;
export type CreateOrderInput = z.infer<typeof createOrderSchema>;

export const ORDER_ERROR_MESSAGES: Record<string, string> = {
  INVALID_NAME: "يرجى إدخال الاسم بالكامل",
  INVALID_PHONE: "رقم الهاتف غير صحيح",
  INVALID_ALTERNATE_PHONE: "رقم الهاتف البديل غير صحيح",
  INVALID_GOVERNORATE: "يرجى اختيار المحافظة",
  INVALID_CITY: "يرجى اختيار المدينة",
  INVALID_ADDRESS: "يرجى إدخال العنوان بالتفصيل",
  INVALID_NOTES: "الملاحظات طويلة جدًا",
  INVALID_ITEMS: "محتوى السلة غير صحيح",
  INVALID_ITEM: "أحد المنتجات في سلتك غير صحيح",
  INVALID_QUANTITY: "كمية أحد المنتجات غير صحيحة",
  INVALID_COLOR: "أحد الألوان المختارة غير متاح",
  EMPTY_CART: "السلة فارغة",
  TOO_MANY_ITEMS: "عدد المنتجات في السلة كبير جدًا",
  PRODUCT_NOT_FOUND: "أحد المنتجات لم يعد متوفرًا",
  PRODUCT_NOT_AVAILABLE: "أحد المنتجات لم يعد متوفرًا",
  INVALID_SIZE: "أحد المقاسات المختارة غير متاح",
  OUT_OF_STOCK: "الكمية المطلوبة غير متوفرة حاليًا",
  ORDER_FAILED: "تعذر إنشاء الطلب — يرجى المحاولة مرة أخرى",
  COUPON_INVALID: "كود الخصم غير صحيح",
  COUPON_EXPIRED: "انتهت صلاحية كود الخصم",
  COUPON_EXHAUSTED: "كود الخصم استُخدم بالكامل",
  COUPON_MIN_SUBTOTAL: "قيمة السلة أقل من الحد المطلوب لهذا الكود",
  COUPON_FAILED: "تعذر تطبيق كود الخصم — حاول مرة أخرى",
};
