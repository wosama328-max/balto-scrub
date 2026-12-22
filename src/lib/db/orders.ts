import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getProductImageUrl } from "@/lib/db/products";
import {
  buildOrderRegistrationState,
  type OrderRegistrationState,
} from "@/lib/safka/registration";
import type {
  AdminOrder,
  DashboardStats,
  OrderRow,
  OrderItemRow,
  OrderWithItems,
  OrderStatus,
} from "@/lib/db/types";

const PAGE_SIZE = 20;

export type OrdersFilters = {
  q?: string;
  status?: OrderStatus | "";
  date?: string; // YYYY-MM-DD
  page?: number;
};

function toNumber(value: number | string | null | undefined): number {
  if (value === null || value === undefined) return 0;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function mapOrder(row: Record<string, unknown>): OrderRow {
  return {
    id: String(row.id),
    order_number: String(row.order_number),
    customer_name: String(row.customer_name),
    phone: String(row.phone),
    alternate_phone: (row.alternate_phone as string | null) ?? null,
    governorate: String(row.governorate),
    city: String(row.city),
    address: String(row.address),
    notes: (row.notes as string | null) ?? null,
    subtotal: toNumber(row.subtotal as number | string),
    shipping_fee: toNumber(row.shipping_fee as number | string),
    shipping_cost: toNumber(row.shipping_cost as number | string),
    discount: toNumber(row.discount as number | string),
    coupon_code: (row.coupon_code as string | null) ?? null,
    total: toNumber(row.total as number | string),
    status: row.status as OrderStatus,
    created_at: String(row.created_at),
    safka_order_id: (row.safka_order_id as string | null) ?? null,
    safka_serial_number: (row.safka_serial_number as string | null) ?? null,
    safka_status: (row.safka_status as string | null) ?? null,
    safka_status_ar: (row.safka_status_ar as string | null) ?? null,
    safka_status_updated_at:
      (row.safka_status_updated_at as string | null) ?? null,
    safka_rejection_reason:
      row.safka_rejection_reason &&
      typeof row.safka_rejection_reason === "object" &&
      !Array.isArray(row.safka_rejection_reason)
        ? (row.safka_rejection_reason as OrderRow["safka_rejection_reason"])
        : null,
    safka_claim_user_id: (row.safka_claim_user_id as string | null) ?? null,
    safka_claim_user_email:
      (row.safka_claim_user_email as string | null) ?? null,
    safka_claim_started_at:
      (row.safka_claim_started_at as string | null) ?? null,
    safka_claim_expires_at:
      (row.safka_claim_expires_at as string | null) ?? null,
    safka_registered_by_email:
      (row.safka_registered_by_email as string | null) ?? null,
    safka_registered_at: (row.safka_registered_at as string | null) ?? null,
  };
}

/** Strips characters that would break a PostgREST `or()` filter. */
function sanitizeSearch(q: string): string {
  return q.replace(/[,()%\\]/g, "").trim();
}

export async function getOrders(
  filters: OrdersFilters
): Promise<{ orders: AdminOrder[]; total: number; pageCount: number }> {
  const supabase = await createSupabaseServerClient();

  let query = supabase
    .from("orders")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false });

  if (filters.status) {
    query = query.eq("status", filters.status);
  }

  const q = filters.q ? sanitizeSearch(filters.q) : "";
  if (q.length > 0) {
    query = query.or(
      `order_number.ilike.%${q}%,customer_name.ilike.%${q}%,phone.ilike.%${q}%,alternate_phone.ilike.%${q}%`
    );
  }

  if (filters.date && /^\d{4}-\d{2}-\d{2}$/.test(filters.date)) {
    const start = new Date(`${filters.date}T00:00:00`);
    const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
    query = query
      .gte("created_at", start.toISOString())
      .lt("created_at", end.toISOString());
  }

  const page = Math.max(1, filters.page ?? 1);
  query = query.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

  const { data, error, count } = await query;
  if (error) throw new Error(`Failed to load orders: ${error.message}`);

  const total = count ?? 0;
  return {
    orders: (data ?? []).map((row) => mapOrder(row as Record<string, unknown>)),
    total,
    pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
  };
}

export async function getOrderById(
  id: string
): Promise<OrderWithItems | null> {
  const supabase = await createSupabaseServerClient();

  const { data: order, error: orderError } = await supabase
    .from("orders")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (orderError) throw new Error(`Failed to load order: ${orderError.message}`);
  if (!order) return null;

  const { data: items, error: itemsError } = await supabase
    .from("order_items")
    .select("*")
    .eq("order_id", id)
    .order("created_at", { ascending: true });

  if (itemsError)
    throw new Error(`Failed to load order items: ${itemsError.message}`);

  const mappedItems: OrderItemRow[] = (items ?? []).map((row) => ({
    id: String(row.id),
    order_id: String(row.order_id),
    product_id: (row.product_id as string | null) ?? null,
    product_name: String(row.product_name),
    product_slug: (row.product_slug as string | null) ?? null,
    image_storage_path: (row.image_storage_path as string | null) ?? null,
    size: String(row.size),
    color: (row.color as string | null) ?? null,
    quantity: Number(row.quantity),
    unit_price: toNumber(row.unit_price),
    subtotal: toNumber(row.subtotal),
    cost_price:
      row.cost_price === null || row.cost_price === undefined
        ? undefined
        : toNumber(row.cost_price as number | string),
    platform: (row.platform as OrderItemRow["platform"]) ?? null,
    supplier_url: (row.supplier_url as string | null) ?? null,
  }));

  return { order: mapOrder(order as Record<string, unknown>), items: mappedItems };
}

/**
 * Reads the Safka registration/lock state for one order using the admin
 * session. Returns null when the order does not exist (or cannot be read).
 */
export async function readOrderRegistrationState(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  orderId: string,
  currentUserId: string | null
): Promise<OrderRegistrationState | null> {
  const { data, error } = await supabase
    .from("orders")
    .select(
      "id, safka_serial_number, safka_claim_user_id, safka_claim_user_email, safka_claim_started_at, safka_claim_expires_at, safka_registered_by_email, safka_registered_at"
    )
    .eq("id", orderId)
    .maybeSingle();

  if (error || !data) return null;
  const row = data as Record<string, unknown>;
  return buildOrderRegistrationState(
    {
      id: String(row.id),
      safka_serial_number: (row.safka_serial_number as string | null) ?? null,
      safka_claim_user_id: (row.safka_claim_user_id as string | null) ?? null,
      safka_claim_user_email:
        (row.safka_claim_user_email as string | null) ?? null,
      safka_claim_started_at:
        (row.safka_claim_started_at as string | null) ?? null,
      safka_claim_expires_at:
        (row.safka_claim_expires_at as string | null) ?? null,
      safka_registered_by_email:
        (row.safka_registered_by_email as string | null) ?? null,
      safka_registered_at: (row.safka_registered_at as string | null) ?? null,
    },
    currentUserId
  );
}

/** Server-component helper: registration state + current admin from session. */
export async function getOrderRegistrationState(
  orderId: string
): Promise<OrderRegistrationState | null> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return readOrderRegistrationState(supabase, orderId, user?.id ?? null);
}

/** Dashboard stats via the SECURITY DEFINER RPC (admin-only inside). */
export async function getDashboardStats(): Promise<DashboardStats> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("admin_dashboard_stats");

  if (error || !data) {
    throw new Error(
      `Failed to load dashboard stats: ${error?.message ?? "empty response"}`
    );
  }

  const raw = data as Record<string, unknown>;
  const recent = Array.isArray(raw.recent_orders) ? raw.recent_orders : [];
  const series = Array.isArray(raw.sales_last_7_days)
    ? raw.sales_last_7_days
    : [];

  return {
    totalOrders: toNumber(raw.total_orders as number),
    pendingOrders: toNumber(raw.pending_orders as number),
    confirmedOrders: toNumber(raw.confirmed_orders as number),
    preparingOrders: toNumber(raw.preparing_orders as number),
    shippedOrders: toNumber(raw.shipped_orders as number),
    deliveredOrders: toNumber(raw.delivered_orders as number),
    cancelledOrders: toNumber(raw.cancelled_orders as number),
    totalSales: toNumber(raw.total_sales as number),
    totalCost: toNumber(raw.total_cost as number),
    totalProfit: toNumber(raw.total_profit as number),
    recentOrders: recent.map((r) => {
      const row = r as Record<string, unknown>;
      return {
        id: String(row.id),
        order_number: String(row.order_number),
        customer_name: String(row.customer_name),
        total: toNumber(row.total as number),
        status: row.status as OrderStatus,
        created_at: String(row.created_at),
      };
    }),
    salesLast7Days: series.map((s) => {
      const row = s as Record<string, unknown>;
      return {
        day: String(row.day),
        total: toNumber(row.total as number),
      };
    }),
  };
}

/** All orders for one phone number (customer CRM profile). */
export async function getOrdersByPhone(phone: string): Promise<AdminOrder[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("orders")
    .select("*")
    .eq("phone", phone)
    .order("created_at", { ascending: false });

  if (error) throw new Error(`Failed to load customer orders: ${error.message}`);
  return (data ?? []).map((row) => mapOrder(row as Record<string, unknown>));
}

/** Image URL helper for order item snapshots. */
export function orderItemImageUrl(item: OrderItemRow): string | null {
  return getProductImageUrl(item.image_storage_path);
}
