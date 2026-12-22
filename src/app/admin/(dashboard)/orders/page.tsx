import Link from "next/link";
import { ArrowLeft, ArrowRight, Eye, ReceiptText } from "lucide-react";
import { getOrders } from "@/lib/db/orders";
import { OrderStatusBadge } from "@/components/orders/order-status-badge";
import {
  OrderSafkaRegistrationBadge,
  isOrderRegisteredOnSafka,
} from "@/components/orders/order-safka-registration-badge";
import { OrdersFilters } from "@/components/admin/orders-filters";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDateTime, formatPrice, formatNumber } from "@/lib/format";
import { ORDER_STATUSES } from "@/lib/constants";
import type { OrderStatus } from "@/lib/db/types";

export const dynamic = "force-dynamic";

type PageProps = {
  searchParams: Promise<{
    q?: string;
    status?: string;
    date?: string;
    page?: string;
  }>;
};

export default async function AdminOrdersPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const status = ORDER_STATUSES.includes(params.status as OrderStatus)
    ? (params.status as OrderStatus)
    : "";
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);

  const { orders, total, pageCount } = await getOrders({
    q: params.q,
    status,
    date: params.date,
    page,
  });

  function pageHref(nextPage: number) {
    const search = new URLSearchParams();
    if (params.q) search.set("q", params.q);
    if (status) search.set("status", status);
    if (params.date) search.set("date", params.date);
    if (nextPage > 1) search.set("page", String(nextPage));
    const qs = search.toString();
    return `/admin/orders${qs ? `?${qs}` : ""}`;
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">الطلبات</h1>
          <p className="mt-1 text-sm text-muted">
            {formatNumber(total)} طلب إجمالًا
          </p>
        </div>
      </header>

      <OrdersFilters
        initialQuery={params.q ?? ""}
        initialStatus={status}
        initialDate={params.date ?? ""}
      />

      {orders.length === 0 ? (
        <EmptyState
          icon={ReceiptText}
          title="لا توجد طلبات مطابقة"
          description="لم نجد طلبات تطابق عوامل التصفية الحالية — جرّب تعديل البحث أو التصفية."
        />
      ) : (
        <>
          {/* Desktop table */}
          <div className="card-surface hidden overflow-x-auto md:block">
            <table className="w-full">
              <thead className="border-b border-line bg-surface/60">
                <tr>
                  <th className="table-th">رقم الطلب</th>
                  <th className="table-th">العميل</th>
                  <th className="table-th">الهاتف</th>
                  <th className="table-th">الإجمالي</th>
                  <th className="table-th">الحالة</th>
                  <th className="table-th">صفقة</th>
                  <th className="table-th">التاريخ</th>
                  <th className="table-th text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/70">
                {orders.map((order) => (
                  <tr key={order.id} className="transition-colors hover:bg-surface/60">
                    <td className="table-td font-mono text-xs font-bold text-brand-ink">
                      {order.order_number}
                    </td>
                    <td className="table-td font-medium">{order.customer_name}</td>
                    <td className="table-td text-muted" dir="ltr">
                      {order.phone}
                    </td>
                    <td className="table-td font-bold tabular-nums">
                      {formatPrice(order.total)}
                    </td>
                    <td className="table-td">
                      <OrderStatusBadge status={order.status} />
                    </td>
                    <td className="table-td">
                      {isOrderRegisteredOnSafka(order) ? (
                        <div className="flex flex-col items-start gap-1">
                          <OrderSafkaRegistrationBadge order={order} />
                          {order.safka_serial_number ? (
                            <span
                              className="font-mono text-[11px] text-muted"
                              dir="ltr"
                            >
                              {order.safka_serial_number}
                            </span>
                          ) : null}
                        </div>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                    <td className="table-td text-muted">
                      {formatDateTime(order.created_at)}
                    </td>
                    <td className="table-td text-center">
                      <Link
                        href={`/admin/orders/${order.id}`}
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-ink hover:opacity-75"
                      >
                        <Eye className="size-3.5" aria-hidden />
                        عرض
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <ul className="space-y-3 md:hidden">
            {orders.map((order) => (
              <li key={order.id}>
                <Link
                  href={`/admin/orders/${order.id}`}
                  className="card-surface flex items-center justify-between gap-3 p-4 transition-colors hover:border-brand-line"
                >
                  <div className="min-w-0">
                    <p className="font-mono text-xs font-bold text-brand-ink">
                      {order.order_number}
                    </p>
                    <p className="mt-1 truncate text-sm font-medium text-ink">
                      {order.customer_name}
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      {formatDateTime(order.created_at)}
                    </p>
                  </div>
                  <div className="shrink-0 text-end">
                    <p className="text-sm font-bold text-ink">
                      {formatPrice(order.total)}
                    </p>
                    <div className="mt-1.5">
                      <OrderStatusBadge status={order.status} />
                    </div>
                    <div className="mt-1.5">
                      <OrderSafkaRegistrationBadge order={order} />
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>

          {/* Pagination */}
          {pageCount > 1 ? (
            <nav
              className="flex items-center justify-center gap-2"
              aria-label="تصفح الصفحات"
            >
              <Link
                href={pageHref(page - 1)}
                aria-disabled={page <= 1}
                className={`grid size-10 place-items-center rounded-lg border border-line bg-white transition-colors ${
                  page <= 1
                    ? "pointer-events-none opacity-40"
                    : "hover:border-brand-line hover:text-brand-ink"
                }`}
              >
                <ArrowRight className="size-4" aria-hidden />
              </Link>

              <span className="px-2 text-sm text-muted">
                صفحة {formatNumber(page)} من {formatNumber(pageCount)}
              </span>

              <Link
                href={pageHref(page + 1)}
                aria-disabled={page >= pageCount}
                className={`grid size-10 place-items-center rounded-lg border border-line bg-white transition-colors ${
                  page >= pageCount
                    ? "pointer-events-none opacity-40"
                    : "hover:border-brand-line hover:text-brand-ink"
                }`}
              >
                <ArrowLeft className="size-4" aria-hidden />
              </Link>
            </nav>
          ) : null}
        </>
      )}
    </div>
  );
}
