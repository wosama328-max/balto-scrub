import { z } from "zod";

const SLUG_REGEX = /^[a-z0-9\u0600-\u06FF]+(?:-[a-z0-9\u0600-\u06FF]+)*$/;

export const categoryFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "اسم التصنيف مطلوب")
    .max(60, "اسم التصنيف طويل جدًا"),
  slug: z
    .string()
    .trim()
    .min(1, "الرابط (slug) مطلوب")
    .max(60, "الرابط طويل جدًا")
    .regex(SLUG_REGEX, "الرابط يقبل حروفًا وأرقامًا وشرطة (-) فقط"),
  description: z.string().trim().max(200, "الوصف طويل جدًا").optional(),
});

export type CategoryFormInput = z.infer<typeof categoryFormSchema>;
