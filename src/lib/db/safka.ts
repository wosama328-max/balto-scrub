import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { SafkaPriceListItem } from "@/lib/safka/client";
import type { SafkaNormalizedProperty } from "@/lib/safka/normalize";

export type SafkaIntegrationRow = {
  id: boolean;
  api_key: string | null;
  api_key_id: string | null;
  key_name: string | null;
  webhook_secret: string;
  product_hook: string | null;
  order_hook: string | null;
  callback_url: string | null;
  connected_at: string | null;
  last_verified_at: string | null;
  last_price_sync_at: string | null;
  price_list: SafkaPriceListItem[];
  price_list_synced_at: string | null;
  updated_at: string | null;
};

export type SafkaProductLink = {
  product_id: string;
  safka_product_id: string;
  barcode: string | null;
  safka_sale_price: number | null;
  properties: SafkaNormalizedProperty[];
  synced_at: string;
};

type Supabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;

function toNumberOrNull(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

export function mapSafkaIntegration(
  row: Record<string, unknown>
): SafkaIntegrationRow {
  return {
    id: true,
    api_key: (row.api_key as string | null) ?? null,
    api_key_id: (row.api_key_id as string | null) ?? null,
    key_name: (row.key_name as string | null) ?? null,
    webhook_secret: String(row.webhook_secret ?? ""),
    product_hook: (row.product_hook as string | null) ?? null,
    order_hook: (row.order_hook as string | null) ?? null,
    callback_url: (row.callback_url as string | null) ?? null,
    connected_at: (row.connected_at as string | null) ?? null,
    last_verified_at: (row.last_verified_at as string | null) ?? null,
    last_price_sync_at: (row.last_price_sync_at as string | null) ?? null,
    price_list: Array.isArray(row.price_list)
      ? (row.price_list as SafkaPriceListItem[])
      : [],
    price_list_synced_at: (row.price_list_synced_at as string | null) ?? null,
    updated_at: (row.updated_at as string | null) ?? null,
  };
}

/**
 * Reads the singleton Safka integration row (admin session required),
 * creating it with a fresh webhook secret on first access.
 */
export async function ensureSafkaIntegration(
  supabase?: Supabase
): Promise<SafkaIntegrationRow> {
  const client = supabase ?? (await createSupabaseServerClient());
  const { data, error } = await client
    .from("safka_integration")
    .select("*")
    .eq("id", true)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (data) return mapSafkaIntegration(data as Record<string, unknown>);

  const { data: inserted, error: insertError } = await client
    .from("safka_integration")
    .insert({ id: true })
    .select("*")
    .single();

  if (insertError || !inserted) {
    throw new Error(insertError?.message ?? "Could not create integration row");
  }
  return mapSafkaIntegration(inserted as Record<string, unknown>);
}

export async function getSafkaIntegrationAdmin(): Promise<{
  ok: true;
  integration: SafkaIntegrationRow;
} | {
  ok: false;
  error: string;
}> {
  try {
    const integration = await ensureSafkaIntegration();
    return { ok: true, integration };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "unknown error",
    };
  }
}

export async function getSafkaProductLinksAdmin(): Promise<SafkaProductLink[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("safka_product_links")
    .select("product_id, safka_product_id, barcode, safka_sale_price, properties, synced_at");
  if (error) throw new Error(`Failed to load Safka links: ${error.message}`);
  return (data ?? []).map((row) => {
    const record = row as Record<string, unknown>;
    return {
      product_id: String(record.product_id),
      safka_product_id: String(record.safka_product_id),
      barcode: (record.barcode as string | null) ?? null,
      safka_sale_price: toNumberOrNull(record.safka_sale_price),
      properties: Array.isArray(record.properties)
        ? (record.properties as SafkaNormalizedProperty[])
        : [],
      synced_at: String(record.synced_at ?? ""),
    };
  });
}

export async function getSafkaProductLinksByProductIds(
  productIds: string[]
): Promise<Map<string, SafkaProductLink>> {
  const map = new Map<string, SafkaProductLink>();
  const ids = productIds.filter(Boolean);
  if (ids.length === 0) return map;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("safka_product_links")
    .select("product_id, safka_product_id, barcode, safka_sale_price, properties, synced_at")
    .in("product_id", ids);
  if (error) throw new Error(`Failed to load Safka links: ${error.message}`);

  for (const row of data ?? []) {
    const record = row as Record<string, unknown>;
    const link: SafkaProductLink = {
      product_id: String(record.product_id),
      safka_product_id: String(record.safka_product_id),
      barcode: (record.barcode as string | null) ?? null,
      safka_sale_price: toNumberOrNull(record.safka_sale_price),
      properties: Array.isArray(record.properties)
        ? (record.properties as SafkaNormalizedProperty[])
        : [],
      synced_at: String(record.synced_at ?? ""),
    };
    map.set(link.product_id, link);
  }
  return map;
}

export type SafkaOrderEvent = {
  id: string;
  event: string | null;
  status: string | null;
  status_ar: string | null;
  previous_status: string | null;
  matched: boolean;
  created_at: string;
  payload: unknown;
};

export async function getSafkaOrderEventsAdmin(
  orderId: string,
  limit = 10
): Promise<SafkaOrderEvent[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("safka_order_events")
    .select("id, event, status, status_ar, previous_status, matched, created_at, payload")
    .eq("order_id", orderId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) return [];
  return (data ?? []).map((row) => {
    const record = row as Record<string, unknown>;
    return {
      id: String(record.id),
      event: (record.event as string | null) ?? null,
      status: (record.status as string | null) ?? null,
      status_ar: (record.status_ar as string | null) ?? null,
      previous_status: (record.previous_status as string | null) ?? null,
      matched: Boolean(record.matched),
      created_at: String(record.created_at ?? ""),
      payload: record.payload,
    };
  });
}
