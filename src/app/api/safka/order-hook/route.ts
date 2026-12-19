import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  mapSafkaStatusToStoreStatus,
  parseSafkaOrderWebhook,
} from "@/lib/safka/status";

export const dynamic = "force-dynamic";

function getSecret(request: Request): string {
  const fromQuery = new URL(request.url).searchParams.get("secret") ?? "";
  const fromHeader = request.headers.get("x-safka-secret") ?? "";
  return (fromQuery || fromHeader).trim();
}

/**
 * Safka orderHook: receives order status updates for orders belonging to
 * the marketer who owns the API key. Unmatched orders are still logged in
 * `safka_order_events` (admin-only) so the store owner can link them.
 */
export async function POST(request: Request) {
  const secret = getSecret(request);
  if (!secret) {
    return NextResponse.json(
      { ok: false, error: "missing_webhook_secret" },
      { status: 401 }
    );
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "invalid_json" },
      { status: 400 }
    );
  }

  const parsed = parseSafkaOrderWebhook(payload);
  if (!parsed) {
    return NextResponse.json(
      { ok: false, error: "invalid_order_payload" },
      { status: 400 }
    );
  }

  const storeStatus = mapSafkaStatusToStoreStatus(parsed.order.status);

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("safka_apply_order_status", {
      p_secret: secret,
      p_payload: parsed,
      p_store_status: storeStatus,
    });

    if (error) {
      if (/INVALID_SECRET/i.test(error.message ?? "")) {
        return NextResponse.json(
          { ok: false, error: "invalid_webhook_secret" },
          { status: 401 }
        );
      }
      if (/INVALID_PAYLOAD|INVALID_STATUS/i.test(error.message ?? "")) {
        return NextResponse.json(
          { ok: false, error: "invalid_order_payload" },
          { status: 400 }
        );
      }
      console.error("[safka/order-hook] rpc failed:", error.message);
      return NextResponse.json(
        { ok: false, error: "order_status_sync_failed" },
        { status: 500 }
      );
    }

    const result = (data ?? {}) as Record<string, unknown>;
    return NextResponse.json({
      ok: true,
      matched: Boolean(result.matched),
      order_number: result.order_number ?? null,
    });
  } catch (err) {
    console.error("[safka/order-hook] failed:", err);
    return NextResponse.json(
      { ok: false, error: "order_status_sync_failed" },
      { status: 500 }
    );
  }
}
