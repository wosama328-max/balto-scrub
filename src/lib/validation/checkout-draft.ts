import { z } from "zod";
import { MAX_CART_LINES, MAX_QTY_PER_LINE } from "@/lib/constants";

/**
 * Lenient validation for incomplete checkout forms.
 *
 * The checkout form is auto-saved while the customer is still typing, so
 * fields may be partially filled or invalid (e.g. an unfinished phone
 * number). We only bound lengths/types here; strict validation still runs
 * when the customer actually places the order.
 */
function boundedText(max: number) {
  return z.preprocess(
    (value) => (value === null || value === undefined ? "" : value),
    z.string().trim().max(max)
  );
}

function nullableBoundedText(max: number) {
  return z.preprocess(
    (value) =>
      value === null || value === undefined || value === ""
        ? null
        : typeof value === "string"
          ? value.trim()
          : value,
    z.string().max(max).nullable()
  );
}

export const checkoutDraftItemSchema = z.object({
  productId: z.string().trim().uuid("معرّف المنتج غير صحيح"),
  name: boundedText(200).optional().default(""),
  size: boundedText(30).optional().default(""),
  color: nullableBoundedText(40).optional().default(null),
  quantity: z
    .number()
    .int()
    .min(1)
    .max(MAX_QTY_PER_LINE),
  price: z.number().finite().min(0).max(1_000_000).optional().default(0),
  imageUrl: nullableBoundedText(1000).optional().default(null),
});

export const saveCheckoutDraftSchema = z.object({
  draftKey: z.string().uuid("معرّف السلة غير صحيح"),
  form: z.object({
    fullName: boundedText(80).optional().default(""),
    phone: boundedText(20).optional().default(""),
    alternatePhone: boundedText(20).optional().default(""),
    governorate: boundedText(60).optional().default(""),
    city: boundedText(60).optional().default(""),
    address: boundedText(300).optional().default(""),
    notes: boundedText(500).optional().default(""),
  }),
  items: z
    .array(checkoutDraftItemSchema)
    .min(1, "السلة فارغة")
    .max(MAX_CART_LINES),
  subtotal: z.number().finite().min(0).max(100_000_000).optional().default(0),
});

export const checkoutDraftOrderNumberSchema = z
  .string()
  .trim()
  .max(40)
  .optional()
  .default("");

export type CheckoutDraftItemInput = z.infer<typeof checkoutDraftItemSchema>;
export type SaveCheckoutDraftInput = z.infer<typeof saveCheckoutDraftSchema>;
