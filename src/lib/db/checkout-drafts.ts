import { createSupabaseServerClient } from "@/lib/supabase/server";
import type {
  CheckoutDraftInfo,
  CheckoutDraftItem,
} from "@/lib/db/types";

const PAGE_SIZE = 20;

export type CheckoutDraftsFilters = {
  q?: string;
  page?: number;
};

function toNumber(value: number | string | null | undefined): number {
  if (value === null || value === undefined) return 0;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function normalizeItem(raw: unknown): CheckoutDraftItem | null {
  if (typeof raw !== "object" || raw === null) return null;
  const item = raw as Record<string, unknown>;
  const productId = text(item.productId);
  if (!productId) return null;
  return {
    productId,
    name: text(item.name),
    size: text(item.size),
    color: text(item.color) || null,
    quantity: Math.max(1, Math.floor(toNumber(item.quantity as number | string))),
    price: Math.max(0, toNumber(item.price as number | string)),
    imageUrl: text(item.imageUrl) || null,
  };
}

function normalizeItems(raw: unknown): CheckoutDraftItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map(normalizeItem)
    .filter((item): item is CheckoutDraftItem => item !== null);
}

function mapDraft(row: Record<string, unknown>): CheckoutDraftInfo {
  return {
    id: String(row.id),
    draftKey: String(row.draft_key),
    status: row.status === "converted" ? "converted" : "open",
    fullName: text(row.full_name),
    phone: text(row.phone),
    alternatePhone: text(row.alternate_phone),
    governorate: text(row.governorate),
    city: text(row.city),
    address: text(row.address),
    notes: text(row.notes),
    items: normalizeItems(row.items),
    subtotal: Math.max(0, toNumber(row.subtotal as number | string)),
    convertedOrderNumber: text(row.converted_order_number) || null,
    convertedAt: text(row.converted_at) || null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

/** Strips characters that would break a PostgREST `or()` filter. */
function sanitizeSearch(q: string): string {
  return q.replace(/[,()%\\]/g, "").trim();
}

/** Open (incomplete) checkout drafts, most recently updated first. */
export async function getCheckoutDrafts(
  filters: CheckoutDraftsFilters = {}
): Promise<{
  drafts: CheckoutDraftInfo[];
  total: number;
  pageCount: number;
}> {
  const supabase = await createSupabaseServerClient();

  let query = supabase
    .from("checkout_drafts")
    .select("*", { count: "exact" })
    .eq("status", "open")
    .order("updated_at", { ascending: false });

  const q = filters.q ? sanitizeSearch(filters.q) : "";
  if (q.length > 0) {
    query = query.or(
      `full_name.ilike.%${q}%,phone.ilike.%${q}%,address.ilike.%${q}%`
    );
  }

  const page = Math.max(1, filters.page ?? 1);
  query = query.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

  const { data, error, count } = await query;
  if (error) {
    throw new Error(`Failed to load checkout drafts: ${error.message}`);
  }

  const total = count ?? 0;
  return {
    drafts: (data ?? []).map((row) =>
      mapDraft(row as Record<string, unknown>)
    ),
    total,
    pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
  };
}
