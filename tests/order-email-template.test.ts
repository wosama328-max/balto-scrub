import { describe, expect, it } from "vitest";
import { renderOrderNotificationEmail } from "@/lib/email/templates/order-notification";

const BASE_DATA = {
  orderNumber: "BS-100042",
  createdAtLabel: "13 سبتمبر 2026، 3:45 م",
  customerName: "محمد أحمد",
  phone: "01012345678",
  governorate: "القاهرة",
  city: "مدينة نصر",
  address: "شارع عباس العقاد، عمارة 12",
  notes: null,
  items: [
    { name: "اسكراب أخضر", size: "L", color: "أخضر", quantity: 2, unitPrice: 250, subtotal: 500 },
    { name: "بالطو أبيض", size: "M", color: null, quantity: 1, unitPrice: 300, subtotal: 300 },
  ],
  subtotal: 800,
  total: 800,
};

describe("renderOrderNotificationEmail", () => {
  it("includes the order number, customer and contact info", () => {
    const { subject, html } = renderOrderNotificationEmail(BASE_DATA);
    expect(subject).toContain("Bitora");
    expect(subject).toContain("BS-100042");
    expect(html).toContain("Bitora");
    expect(html).toContain("BS-100042");
    expect(html).toContain("محمد أحمد");
    expect(html).toContain("01012345678");
    expect(html).toContain("القاهرة");
    expect(html).toContain("مدينة نصر");
  });

  it("lists every item with its size, quantity and subtotal", () => {
    const { html } = renderOrderNotificationEmail(BASE_DATA);
    expect(html).toContain("اسكراب أخضر");
    expect(html).toContain("بالطو أبيض");
    expect(html).toContain("L");
    expect(html).toContain("500");
    expect(html).toContain("300");
    expect(html).toContain("800");
  });

  it("escapes HTML in user-provided fields", () => {
    const { html } = renderOrderNotificationEmail({
      ...BASE_DATA,
      customerName: '"><script>alert(1)</script>',
      notes: "<b>ملاحظات</b>",
    });
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<b>ملاحظات</b>");
  });

  it("shows shipping fee and discount rows when provided", () => {
    const { html } = renderOrderNotificationEmail({
      ...BASE_DATA,
      shippingFee: 50,
      discount: 25,
      total: 825,
    });
    expect(html).toContain("الشحن");
    expect(html).toContain("الخصم");
    expect(html).toContain("825");
  });

  it("shows the alternate phone only when provided", () => {
    const withoutAlternate = renderOrderNotificationEmail(BASE_DATA);
    expect(withoutAlternate.html).not.toContain("الهاتف البديل");

    const withAlternate = renderOrderNotificationEmail({
      ...BASE_DATA,
      alternatePhone: "01123456789",
    });
    expect(withAlternate.html).toContain("الهاتف البديل");
    expect(withAlternate.html).toContain("01123456789");
  });

  it("omits the notes row when there are no notes", () => {
    const withNotes = renderOrderNotificationEmail({
      ...BASE_DATA,
      notes: "اتصل قبل التوصيل",
    });
    expect(withNotes.html).toContain("اتصل قبل التوصيل");

    const noNotes = renderOrderNotificationEmail(BASE_DATA);
    expect(noNotes.html).not.toContain("ملاحظات العميل");
  });
});
