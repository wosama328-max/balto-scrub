import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

function getSecret(request: Request): string {
  const fromQuery = new URL(request.url).searchParams.get("secret") ?? "";
  const fromHeader = request.headers.get("x-safka-secret") ?? "";
  return (fromQuery || fromHeader).trim();
}

/**
 * Safka callbackAPI: receives `{ api_safka_key, name, _id, productHook,
 * orderHook, callbackAPI }` once when a key is created via the connect flow.
 * The generated callback URL carries the per-store webhook secret so only
 * Safka (or the admin page) can persist a new key.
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

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return NextResponse.json(
      { ok: false, error: "invalid_key_payload" },
      { status: 400 }
    );
  }
  const body = payload as Record<string, unknown>;
  if (typeof body.api_safka_key !== "string" || !body.api_safka_key.trim()) {
    return NextResponse.json(
      { ok: false, error: "invalid_key_payload" },
      { status: 400 }
    );
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.rpc("safka_store_key", {
      p_secret: secret,
      p_payload: payload,
    });

    if (error) {
      if (/INVALID_SECRET/i.test(error.message ?? "")) {
        return NextResponse.json(
          { ok: false, error: "invalid_webhook_secret" },
          { status: 401 }
        );
      }
      if (/INVALID_PAYLOAD/i.test(error.message ?? "")) {
        return NextResponse.json(
          { ok: false, error: "invalid_key_payload" },
          { status: 400 }
        );
      }
      console.error("[safka/callback] rpc failed:", error.message);
      return NextResponse.json(
        { ok: false, error: "key_save_failed" },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[safka/callback] failed:", err);
    return NextResponse.json(
      { ok: false, error: "key_save_failed" },
      { status: 500 }
    );
  }
}
