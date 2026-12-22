/**
 * bitora email templates — plain functions returning HTML strings with
 * inline styles (required for email clients). Kept dependency-free so
 * adding a customer-confirmation template later is trivial.
 *
 * Brand: white background, brand green (#C8F000) accents, dark text.
 */

export type OrderNotificationData = {
  orderNumber: string;
  createdAtLabel: string;
  customerName: string;
  phone: string;
  alternatePhone?: string | null;
  governorate: string;
  city: string;
  address: string;
  notes?: string | null;
  items: {
    name: string;
    size: string;
    color: string | null;
    quantity: number;
    unitPrice: number;
    subtotal: number;
  }[];
  subtotal: number;
  shippingFee?: number;
  discount?: number;
  total: number;
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function money(value: number): string {
  return `${new Intl.NumberFormat("ar-EG", {
    numberingSystem: "latn",
    maximumFractionDigits: 2,
  }).format(value)} ج.م`;
}

const BRAND = "#C8F000";
const BRAND_SOFT = "#F4FFD1";
const BRAND_INK = "#65750A";
const INK = "#111111";
const MUTED = "#6B7280";
const LINE = "#E5E7EB";

export function renderOrderNotificationEmail(
  data: OrderNotificationData
): { subject: string; html: string } {
  const subject = `طلب جديد ${escapeHtml(data.orderNumber)} — Bitora`;

  const rows = data.items
    .map(
      (item) => `
      <tr>
        <td style="padding:12px 14px;border-bottom:1px solid ${LINE};color:${INK};font-size:14px;">
          ${escapeHtml(item.name)}
          <div style="color:${MUTED};font-size:12px;margin-top:4px;">
            المقاس: ${escapeHtml(item.size)}${item.color ? ` · اللون: ${escapeHtml(item.color)}` : ""}
          </div>
        </td>
        <td style="padding:12px 14px;border-bottom:1px solid ${LINE};color:${INK};font-size:14px;text-align:center;">×${item.quantity}</td>
        <td style="padding:12px 14px;border-bottom:1px solid ${LINE};color:${MUTED};font-size:14px;text-align:center;">${money(item.unitPrice)}</td>
        <td style="padding:12px 14px;border-bottom:1px solid ${LINE};color:${INK};font-size:14px;font-weight:700;text-align:center;">${money(item.subtotal)}</td>
      </tr>`
    )
    .join("");

  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /></head>
<body style="margin:0;padding:0;background-color:#FFFFFF;font-family:'Segoe UI',Tahoma,Arial,sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;">لديك طلب جديد على متجر Bitora</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#F7F8F6;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background-color:#FFFFFF;border:1px solid ${LINE};border-radius:12px;overflow:hidden;">

          <!-- Header -->
          <tr>
            <td style="padding:26px 32px;background-color:${BRAND};border-bottom:3px solid ${BRAND_INK};text-align:center;">
              <div style="font-size:24px;font-weight:800;color:${INK};">Bitora</div>
              <div style="margin-top:4px;font-size:11px;font-weight:700;color:#3D4708;letter-spacing:2px;">BITORA STORE</div>
              <div style="margin-top:12px;display:inline-block;background-color:${INK};color:${BRAND};font-size:12px;font-weight:800;padding:6px 16px;border-radius:999px;">طلب جديد</div>
              <div style="margin-top:10px;color:${INK};font-size:19px;font-weight:800;direction:ltr;">${escapeHtml(data.orderNumber)}</div>
            </td>
          </tr>

          <!-- Customer -->
          <tr>
            <td style="padding:24px 32px 8px;">
              <h2 style="margin:0 0 16px;font-size:15px;color:${INK};">بيانات العميل</h2>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;">
                <tr>
                  <td style="padding:6px 0;color:${MUTED};width:110px;">الاسم</td>
                  <td style="padding:6px 0;color:${INK};font-weight:600;">${escapeHtml(data.customerName)}</td>
                </tr>
                <tr>
                  <td style="padding:6px 0;color:${MUTED};">الهاتف</td>
                  <td style="padding:6px 0;color:${INK};font-weight:600;direction:ltr;text-align:right;">${escapeHtml(data.phone)}</td>
                </tr>
                ${
                  data.alternatePhone
                    ? `<tr>
                  <td style="padding:6px 0;color:${MUTED};">الهاتف البديل</td>
                  <td style="padding:6px 0;color:${INK};font-weight:600;direction:ltr;text-align:right;">${escapeHtml(data.alternatePhone)}</td>
                </tr>`
                    : ""
                }
                <tr>
                  <td style="padding:6px 0;color:${MUTED};">المحافظة</td>
                  <td style="padding:6px 0;color:${INK};">${escapeHtml(data.governorate)}</td>
                </tr>
                <tr>
                  <td style="padding:6px 0;color:${MUTED};">المدينة</td>
                  <td style="padding:6px 0;color:${INK};">${escapeHtml(data.city)}</td>
                </tr>
                <tr>
                  <td style="padding:6px 0;color:${MUTED};vertical-align:top;">العنوان</td>
                  <td style="padding:6px 0;color:${INK};line-height:1.8;">${escapeHtml(data.address)}</td>
                </tr>
                ${
                  data.notes
                    ? `<tr><td style="padding:6px 0;color:${MUTED};vertical-align:top;">ملاحظات</td><td style="padding:6px 0;color:${INK};line-height:1.8;">${escapeHtml(data.notes)}</td></tr>`
                    : ""
                }
                <tr>
                  <td style="padding:6px 0;color:${MUTED};">التاريخ</td>
                  <td style="padding:6px 0;color:${INK};">${escapeHtml(data.createdAtLabel)}</td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Items -->
          <tr>
            <td style="padding:16px 32px 8px;">
              <h2 style="margin:0 0 8px;font-size:15px;color:${INK};">المنتجات</h2>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${LINE};border-radius:10px;overflow:hidden;">
                <tr style="background-color:#F7F8F6;">
                  <th style="padding:11px 14px;text-align:right;color:${MUTED};font-size:12px;font-weight:700;">المنتج</th>
                  <th style="padding:11px 14px;color:${MUTED};font-size:12px;font-weight:700;">الكمية</th>
                  <th style="padding:11px 14px;color:${MUTED};font-size:12px;font-weight:700;">سعر الوحدة</th>
                  <th style="padding:11px 14px;color:${MUTED};font-size:12px;font-weight:700;">الإجمالي</th>
                </tr>
                ${rows}
              </table>
            </td>
          </tr>

          <!-- Total -->
          <tr>
            <td style="padding:20px 32px 32px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:${BRAND_SOFT};border:1px solid ${LINE};border-radius:10px;">
                <tr>
                  <td style="padding:13px 16px;color:${MUTED};font-size:14px;">المجموع الفرعي</td>
                  <td style="padding:13px 16px;color:${INK};font-size:14px;text-align:left;">${money(data.subtotal)}</td>
                </tr>
                ${
                  typeof data.shippingFee === "number"
                    ? `<tr>
                  <td style="padding:0 16px 13px;color:${MUTED};font-size:14px;">الشحن</td>
                  <td style="padding:0 16px 13px;color:${INK};font-size:14px;text-align:left;">${data.shippingFee > 0 ? money(data.shippingFee) : "مجاني"}</td>
                </tr>`
                    : ""
                }
                ${
                  typeof data.discount === "number" && data.discount > 0
                    ? `<tr>
                  <td style="padding:0 16px 13px;color:${MUTED};font-size:14px;">الخصم</td>
                  <td style="padding:0 16px 13px;color:${INK};font-size:14px;text-align:left;">-${money(data.discount)}</td>
                </tr>`
                    : ""
                }
                <tr>
                  <td style="padding:0 16px 13px;color:${MUTED};font-size:14px;">طريقة الدفع</td>
                  <td style="padding:0 16px 13px;color:${INK};font-size:14px;text-align:left;">الدفع عند الاستلام</td>
                </tr>
                <tr>
                  <td style="padding:0 16px 15px;color:${INK};font-size:16px;font-weight:800;">الإجمالي</td>
                  <td style="padding:0 16px 15px;color:${BRAND_INK};font-size:20px;font-weight:800;text-align:left;direction:ltr;">${money(data.total)}</td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:18px 32px;border-top:1px solid ${LINE};text-align:center;color:${MUTED};font-size:12px;line-height:1.8;">
              هذه الرسالة تلقائية من متجر Bitora — يتم الدفع عند الاستلام.<br />
              BITORA · Online Shopping
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, html };
}
