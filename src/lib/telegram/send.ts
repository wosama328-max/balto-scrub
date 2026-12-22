import type { OrderNotificationData } from "@/lib/email/templates/order-notification";

/**
 * SERVER-ONLY Telegram order notifications.
 *
 * Reads TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID from the server env only
 * (never stored in the public settings table). Like email, Telegram is
 * best-effort: failures are returned/logged and never break the order.
 */

export type TelegramSendResult = { ok: boolean; error?: string };

function escapeTelegramHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function money(value: number): string {
  return `${new Intl.NumberFormat("ar-EG", {
    numberingSystem: "latn",
    maximumFractionDigits: 2,
  }).format(value)} ج.م`;
}

export function buildOrderTelegramMessage(data: OrderNotificationData): string {
  const lines: string[] = [
    `<b>🛒 طلب جديد على متجر Bitora</b>`,
    ``,
    `<b>رقم الطلب:</b> <code>${escapeTelegramHtml(data.orderNumber)}</code>`,
    `<b>العميل:</b> ${escapeTelegramHtml(data.customerName)}`,
    `<b>الهاتف:</b> ${escapeTelegramHtml(data.phone)}`,
    ...(data.alternatePhone
      ? [`<b>الهاتف البديل:</b> ${escapeTelegramHtml(data.alternatePhone)}`]
      : []),
    `<b>المحافظة:</b> ${escapeTelegramHtml(data.governorate)}`,
    `<b>المدينة:</b> ${escapeTelegramHtml(data.city)}`,
    `<b>العنوان:</b> ${escapeTelegramHtml(data.address)}`,
  ];

  if (data.notes) {
    lines.push(`<b>ملاحظات:</b> ${escapeTelegramHtml(data.notes)}`);
  }

  lines.push(``, `<b>المنتجات:</b>`);
  for (const item of data.items) {
    const variant = [
      `المقاس: ${item.size}`,
      item.color ? `اللون: ${item.color}` : null,
    ]
      .filter(Boolean)
      .join(" · ");
    lines.push(
      `• ${escapeTelegramHtml(item.name)} (${escapeTelegramHtml(variant)}) ×${item.quantity} — ${money(item.subtotal)}`
    );
  }

  lines.push(
    ``,
    `<b>المجموع الفرعي:</b> ${money(data.subtotal)}`
  );
  if (typeof data.shippingFee === "number") {
    lines.push(
      `<b>الشحن:</b> ${data.shippingFee > 0 ? money(data.shippingFee) : "مجاني"}`
    );
  }
  if (typeof data.discount === "number" && data.discount > 0) {
    lines.push(`<b>الخصم:</b> -${money(data.discount)}`);
  }
  lines.push(
    `<b>الإجمالي:</b> ${money(data.total)}`,
    `<b>طريقة الدفع:</b> الدفع عند الاستلام`,
    `<b>التاريخ:</b> ${escapeTelegramHtml(data.createdAtLabel)}`
  );

  return lines.join("\n");
}

export async function sendOrderTelegramNotification(
  data: OrderNotificationData
): Promise<TelegramSendResult> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();

  if (!token || !chatId) {
    console.warn(
      "[telegram] TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID not configured — skipping order notification"
    );
    return { ok: false, error: "missing_telegram_config" };
  }

  try {
    const response = await fetch(
      `https://api.telegram.org/bot${token}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text: buildOrderTelegramMessage(data),
          parse_mode: "HTML",
          disable_web_page_preview: true,
        }),
        // Never let a slow Telegram API block the customer's order response.
        signal: AbortSignal.timeout(5_000),
      }
    );

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      console.error(
        `[telegram] Telegram rejected the order notification (${response.status}):`,
        body.slice(0, 300)
      );
      return { ok: false, error: `telegram_http_${response.status}` };
    }

    return { ok: true };
  } catch (err) {
    console.error("[telegram] Failed to send order notification:", err);
    return { ok: false, error: err instanceof Error ? err.message : "unknown" };
  }
}
