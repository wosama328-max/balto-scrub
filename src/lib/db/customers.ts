import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { CustomerInfo, CustomerRow } from "@/lib/db/types";

const PAGE_SIZE = 20;

export type CustomersFilters = {
  q?: string;
  page?: number;
};

function toNumber(value: number | string | null | undefined): number {
  if (value === null || value === undefined) return 0;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function mapCustomer(row: Record<string, unknown>): CustomerInfo {
  const tags = Array.isArray(row.tags)
    ? (row.tags as unknown[])
        .filter((tag): tag is string => typeof tag === "string")
        .map((tag) => tag.trim())
        .filter(Boolean)
    : [];

  return {
    id: String(row.id),
    phone: String(row.phone),
    fullName: String(row.full_name),
    governorate: String(row.governorate ?? ""),
    city: String(row.city ?? ""),
    address: String(row.address ?? ""),
    ordersCount: toNumber(row.orders_count as number | string),
    totalSpent: toNumber(row.total_spent as number | string),
    firstOrderAt: (row.first_order_at as string | null) ?? null,
    lastOrderAt: (row.last_order_at as string | null) ?? null,
    notes: (row.notes as string | null) ?? null,
    tags,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

/** Strips characters that would break a PostgREST `or()` filter. */
function sanitizeSearch(q: string): string {
  return q.replace(/[,()%\\]/g, "").trim();
}

export async function getCustomers(
  filters: CustomersFilters = {}
): Promise<{ customers: CustomerInfo[]; total: number; pageCount: number }> {
  const supabase = await createSupabaseServerClient();

  let query = supabase
    .from("customers")
    .select("*", { count: "exact" })
    .order("last_order_at", { ascending: false, nullsFirst: false });

  const q = filters.q ? sanitizeSearch(filters.q) : "";
  if (q.length > 0) {
    query = query.or(`full_name.ilike.%${q}%,phone.ilike.%${q}%`);
  }

  const page = Math.max(1, filters.page ?? 1);
  query = query.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

  const { data, error, count } = await query;
  if (error) throw new Error(`Failed to load customers: ${error.message}`);

  const total = count ?? 0;
  return {
    customers: (data ?? []).map((row) =>
      mapCustomer(row as Record<string, unknown>)
    ),
    total,
    pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
  };
}

export async function getCustomerById(id: string): Promise<CustomerInfo | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("customers")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error) throw new Error(`Failed to load customer: ${error.message}`);
  if (!data) return null;
  return mapCustomer(data as unknown as Record<string, unknown>);
}

export type { CustomerRow };
