import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { normalizeSafkaProduct } from "@/lib/safka/normalize";
import type { SafkaProduct } from "@/lib/safka/client";

export const dynamic = "force-dynamic";

function getSecret(request: Request): string {
  const fromQuery = new URL(request.url).searchParams.get("secret") ?? "";
  const fromHeader = request.headers.get("x-safka-secret") ?? "";
  return (fromQuery || fromHeader).trim();
}

function isSecretError(message: string | undefined): boolean {
  return /INVALID_SECRET/i.test(message ?? "");
}

/**
 * Safka productHook: Safka POSTs `{ product: {...} }` whenever the marketer
 * pushes a product from Safka's dashboard to this app. The endpoint is
 * authenticated with the per-store webhook secret embedded in the hook URL
 * (or `x-safka-secret` header) and validated inside the SQL RPC.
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

  const outer =
    payload && typeof payload === "object" && !Array.isArray(payload)
      ? (payload as Record<string, unknown>)
      : null;
  const rawProduct = (outer?.product ?? payload) as SafkaProduct | null;
  if (!rawProduct || typeof rawProduct !== "object" || !rawProduct._id) {
    return NextResponse.json(
      { ok: false, error: "invalid_product_payload" },
      { status: 400 }
    );
  }

  let normalized;
  try {
    normalized = normalizeSafkaProduct(rawProduct);
  } catch {
    return NextResponse.json(
      { ok: false, error: "invalid_product_payload" },
      { status: 400 }
    );
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("safka_upsert_product", {
      p_secret: secret,
      p_data: normalized,
    });

    if (error) {
      if (isSecretError(error.message)) {
        return NextResponse.json(
          { ok: false, error: "invalid_webhook_secret" },
          { status: 401 }
        );
      }
      if (/INVALID_PAYLOAD|INVALID_STATUS/i.test(error.message ?? "")) {
        return NextResponse.json(
          { ok: false, error: "invalid_product_payload" },
          { status: 400 }
        );
      }
      console.error("[safka/product-hook] rpc failed:", error.message);
      return NextResponse.json(
        { ok: false, error: "product_sync_failed" },
        { status: 500 }
      );
    }

    const result = (data ?? {}) as Record<string, unknown>;
    return NextResponse.json({
      ok: true,
      action: result.created ? "created" : "updated",
      product_id: result.product_id ?? null,
      slug: result.slug ?? null,
    });
  } catch (err) {
    console.error("[safka/product-hook] failed:", err);
    return NextResponse.json(
      { ok: false, error: "product_sync_failed" },
      { status: 500 }
    );
  }
}
