import { Resend } from "resend";
import {
  renderOrderNotificationEmail,
  type OrderNotificationData,
} from "@/lib/email/templates/order-notification";

/**
 * SERVER-ONLY email sending (Resend).
 *
 * Security rules enforced here:
 * - RESEND_API_KEY is only read in this server module; it is never
 *   referenced by any client component and never prefixed NEXT_PUBLIC_.
 * - Email failures NEVER propagate to the order flow: the caller
 *   treats the result as best-effort and logs failures, so a saved
 *   order is never rolled back because of an email problem.
 */

export type SendResult = { ok: boolean; error?: string };

const EMAIL_TIMEOUT_MS = 5_000;

/** Bounds a best-effort Resend call so it can never hang order creation. */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error("email notification timed out")),
      ms
    );
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

export async function sendOrderNotificationEmail(
  data: OrderNotificationData
): Promise<SendResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const adminEmail = process.env.ADMIN_EMAIL;

  if (!apiKey) {
    console.warn(
      "[email] RESEND_API_KEY is not configured — skipping order notification email"
    );
    return { ok: false, error: "missing_api_key" };
  }
  if (!adminEmail) {
    console.error(
      "[email] ADMIN_EMAIL is not configured — skipping order notification email"
    );
    return { ok: false, error: "missing_admin_email" };
  }

  try {
    const resend = new Resend(apiKey);
    const { subject, html } = renderOrderNotificationEmail(data);
    const from =
      process.env.RESEND_FROM_EMAIL?.trim() ||
      "Bitora <onboarding@resend.dev>";

    const { error } = await withTimeout(
      resend.emails.send({
        from,
        to: adminEmail,
        subject,
        html,
      }),
      EMAIL_TIMEOUT_MS
    );

    if (error) {
      console.error("[email] Resend rejected the order notification:", error);
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err) {
    console.error("[email] Failed to send order notification:", err);
    return { ok: false, error: err instanceof Error ? err.message : "unknown" };
  }
}
