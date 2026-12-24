import Link from "next/link";
import {
  ArrowLeft,
  Banknote,
  CheckCircle2,
  Hourglass,
  Package,
  ReceiptText,
  Timer,
  Truck,
  Users,
} from "lucide-react";
import { getDashboardStats } from "@/lib/db/orders";
import { getVisitStats } from "@/lib/db/analytics";
import {
  formatNumber,
  formatPrice,
  formatDateTime,
  formatWeekday,
  formatDuration,
  parseDateOnly,
} from "@/lib/format";
import { OrderStatusBadge } from "@/components/orders/order-status-badge";
import { cn } from "@/lib/utils";
import type { DashboardStats } from "@/lib/db/types";

export const dynamic = "force-dynamic";

function StatCard({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof ReceiptText;
  label: string;
  value: string;
}) {
  return (
    <div className="card-surface flex items-center gap-4 p-5">
      <div className="grid size-11 shrink-0 place-items-center rounded-lg bg-surface">
        <Icon className="size-5 text-brand-ink" aria-hidden />
      </div>
      <div className="min-w-0">
        <p className="truncate text-xs font-medium text-muted">{label}</p>
        <p className="mt-1 truncate text-xl font-bold tabular-nums text-ink">
          {value}
        </p>
      </div>
    </div>
  );
}

function SalesChart({ data }: { data: DashboardStats["salesLast7Days"] }) {
  const max = Math.max(...data.map((d) => d.total), 1);

  return (
    <div className="card-surface p-5 sm:p-6">
      <div className="mb-6 flex items-center justify-between">
        <h2 className="font-bold">مبيعات آخر 7 أيام</h2>
        <span className="text-xs text-muted">
          الإجمالي: {formatPrice(data.reduce((s, d) => s + d.total, 0))}
        </span>
      </div>

      <div className="flex h-44 items-end justify-between gap-2 sm:gap-3">
        {data.map((day) => {
          const date = parseDateOnly(day.day);
          const heightPercent = Math.max(4, (day.total / max) * 100);
          return (
            <div
              key={day.day}
              className="group flex h-full flex-1 flex-col items-center justify-end gap-2"
              title={`${formatPrice(day.total)}`}
            >
              <span className="text-[10px] font-semibold tabular-nums text-muted opacity-0 transition-opacity group-hover:opacity-100">
                {day.total > 0 ? formatNumber(day.total) : ""}
              </span>
              <div
                className={cn(
                  "w-full max-w-10 rounded-t-md transition-all",
                  day.total > 0 ? "bg-brand group-hover:bg-brand-strong" : "bg-line"
                )}
                style={{ height: `${heightPercent}%` }}
                aria-hidden
              />
              <span className="text-[10px] leading-4 text-muted">
                {formatWeekday(date)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default async function AdminDashboardPage() {
  const [stats, visitStats] = await Promise.all([
    getDashboardStats(),
    getVisitStats(),
  ]);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">لوحة التحكم</h1>
        <p className="mt-1 text-sm text-muted">نظرة عامة على أداء متجرك</p>
      </header>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          icon={ReceiptText}
          label="إجمالي الطلبات"
          value={formatNumber(stats.totalOrders)}
        />
        <StatCard
          icon={Timer}
          label="الطلبات الجديدة"
          value={formatNumber(stats.pendingOrders)}
        />
        <StatCard
          icon={Package}
          label="قيد التجهيز"
          value={formatNumber(stats.preparingOrders)}
        />
        <StatCard
          icon={Truck}
          label="الطلبات المشحونة"
          value={formatNumber(stats.shippedOrders)}
        />
        <StatCard
          icon={CheckCircle2}
          label="الطلبات المكتملة"
          value={formatNumber(stats.deliveredOrders)}
        />
        <StatCard
          icon={Banknote}
          label="إجمالي المبيعات"
          value={formatPrice(stats.totalSales)}
        />
        <StatCard
          icon={Banknote}
          label="تكلفة المنتجات"
          value={formatPrice(stats.totalCost)}
        />
        <StatCard
          icon={Banknote}
          label="صافي الأرباح"
          value={formatPrice(stats.totalProfit)}
        />
        <StatCard
          icon={Users}
          label="عدد زوار الموقع"
          value={visitStats ? formatNumber(visitStats.uniqueVisitors) : "—"}
        />
        <StatCard
          icon={Hourglass}
          label="متوسط مدة الزيارة"
          value={
            visitStats ? formatDuration(visitStats.avgDurationSeconds) : "—"
          }
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <SalesChart data={stats.salesLast7Days} />

        {/* Recent orders */}
        <div className="card-surface overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-5 py-4 sm:px-6">
            <h2 className="font-bold">أحدث الطلبات</h2>
            <Link
              href="/admin/orders"
              className="inline-flex items-center gap-1 text-xs font-bold text-brand-ink hover:opacity-75"
            >
              عرض الكل
              <ArrowLeft className="size-3.5" aria-hidden />
            </Link>
          </div>

          {stats.recentOrders.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-muted sm:px-6">
              لا توجد طلبات بعد — ستظهر هنا فور وصول أول طلب.
            </p>
          ) : (
            <ul className="divide-y divide-line/70">
              {stats.recentOrders.map((order) => (
                <li key={order.id}>
                  <Link
                    href={`/admin/orders/${order.id}`}
                    className="flex items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-surface/60 sm:px-6"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-semibold text-brand-ink">
                        {order.order_number}
                      </p>
                      <p className="mt-1 truncate text-sm font-medium text-ink">
                        {order.customer_name}
                      </p>
                    </div>
                    <div className="shrink-0 text-end">
                      <p className="text-sm font-bold tabular-nums text-ink">
                        {formatPrice(order.total)}
                      </p>
                      <div className="mt-1.5">
                        <OrderStatusBadge status={order.status} />
                      </div>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {stats.recentOrders.length > 0 ? (
        <p className="text-xs text-muted">
          آخر تحديث: {formatDateTime(new Date().toISOString())}
        </p>
      ) : null}
    </div>
  );
}
