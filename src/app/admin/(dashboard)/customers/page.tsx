import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  MapPin,
  Phone,
  Search,
  Users,
} from "lucide-react";
import { getCustomers } from "@/lib/db/customers";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDateTime, formatNumber, formatPrice } from "@/lib/format";

export const dynamic = "force-dynamic";

type PageProps = {
  searchParams: Promise<{
    q?: string;
    page?: string;
  }>;
};

function pageHref(q: string, page: number): string {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/admin/customers?${query}` : "/admin/customers";
}

export default async function AdminCustomersPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const q = (params.q ?? "").trim();
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const { customers, total, pageCount } = await getCustomers({ q, page });

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">العملاء</h1>
          <p className="mt-1 text-sm text-muted">
            {formatNumber(total)} عميلًا اشتروا من المتجر — بياناتهم محفوظة
            تلقائيًا من الطلبات.
          </p>
        </div>
      </header>

      <form
        action="/admin/customers"
        method="get"
        className="card-surface flex flex-wrap items-end gap-3 p-4"
      >
        <div className="min-w-56 flex-1">
          <label
            htmlFor="customers-search"
            className="mb-1.5 block text-xs font-semibold text-muted"
          >
            بحث بالاسم أو رقم الهاتف
          </label>
          <input
            id="customers-search"
            type="search"
            name="q"
            defaultValue={q}
            placeholder="مثال: أحمد أو 01012345678"
            className="input-base h-11 w-full"
          />
        </div>
        <button
          type="submit"
          className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-lg bg-brand px-5 text-sm font-bold text-ink transition-colors hover:bg-brand-strong"
        >
          <Search className="size-4" aria-hidden />
          بحث
        </button>
        {q ? (
          <Link
            href="/admin/customers"
            className="inline-flex h-11 items-center rounded-lg border border-line bg-white px-4 text-sm font-semibold text-muted transition-colors hover:text-ink"
          >
            مسح البحث
          </Link>
        ) : null}
      </form>

      {customers.length === 0 ? (
        <EmptyState
          icon={Users}
          title={q ? "لا توجد نتائج" : "لا يوجد عملاء بعد"}
          description={
            q
              ? "لم نعثر على عميل بهذا الاسم أو رقم الهاتف — جرّب بحثًا آخر."
              : "أول ما يوصلك طلب جديد، هيظهر العميل هنا تلقائيًا بكل بياناته وسجل طلباته."
          }
        />
      ) : (
        <>
          <div className="card-surface hidden overflow-x-auto md:block">
            <table className="w-full">
              <thead className="border-b border-line bg-surface/60">
                <tr>
                  <th className="table-th">العميل</th>
                  <th className="table-th">المحافظة</th>
                  <th className="table-th">الطلبات</th>
                  <th className="table-th">إجمالي المشتريات</th>
                  <th className="table-th">آخر طلب</th>
                  <th className="table-th">تاجات</th>
                  <th className="table-th text-center">التفاصيل</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/70">
                {customers.map((customer) => (
                  <tr
                    key={customer.id}
                    className="transition-colors hover:bg-surface/60"
                  >
                    <td className="table-td">
                      <Link
                        href={`/admin/customers/${customer.id}`}
                        className="font-semibold text-ink transition-colors hover:text-brand-ink"
                      >
                        {customer.fullName}
                      </Link>
                      <p
                        className="mt-0.5 font-mono text-xs text-muted"
                        dir="ltr"
                      >
                        {customer.phone}
                      </p>
                    </td>
                    <td className="table-td text-sm text-muted">
                      {[customer.governorate, customer.city]
                        .filter(Boolean)
                        .join(" — ") || "—"}
                    </td>
                    <td className="table-td font-bold tabular-nums">
                      {formatNumber(customer.ordersCount)}
                    </td>
                    <td className="table-td font-bold tabular-nums text-brand-ink">
                      {formatPrice(customer.totalSpent)}
                    </td>
                    <td className="table-td text-xs text-muted">
                      {customer.lastOrderAt
                        ? formatDateTime(customer.lastOrderAt)
                        : "—"}
                    </td>
                    <td className="table-td">
                      {customer.tags.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {customer.tags.slice(0, 3).map((tag) => (
                            <span
                              key={tag}
                              className="rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-semibold text-brand-ink"
                            >
                              {tag}
                            </span>
                          ))}
                          {customer.tags.length > 3 ? (
                            <span className="text-[10px] text-muted">
                              +{customer.tags.length - 3}
                            </span>
                          ) : null}
                        </div>
                      ) : (
                        <span className="text-xs text-muted">—</span>
                      )}
                    </td>
                    <td className="table-td text-center">
                      <Link
                        href={`/admin/customers/${customer.id}`}
                        className="inline-flex items-center gap-1 text-xs font-bold text-brand-ink hover:underline"
                      >
                        عرض
                        <ArrowLeft className="size-3.5" aria-hidden />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <ul className="space-y-3 md:hidden">
            {customers.map((customer) => (
              <li key={customer.id} className="card-surface p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      href={`/admin/customers/${customer.id}`}
                      className="font-semibold text-ink hover:text-brand-ink"
                    >
                      {customer.fullName}
                    </Link>
                    <p
                      className="mt-0.5 font-mono text-xs text-muted"
                      dir="ltr"
                    >
                      {customer.phone}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-brand-soft px-2.5 py-0.5 text-[11px] font-bold text-brand-ink">
                    {formatNumber(customer.ordersCount)} طلب
                  </span>
                </div>
                <div className="mt-3 space-y-1.5 text-xs text-muted">
                  <p className="flex items-center gap-1.5">
                    <Phone className="size-3.5" aria-hidden />
                    <span dir="ltr">{customer.phone}</span>
                  </p>
                  <p className="flex items-center gap-1.5">
                    <MapPin className="size-3.5" aria-hidden />
                    {[customer.governorate, customer.city]
                      .filter(Boolean)
                      .join(" — ") || "—"}
                  </p>
                  <p>
                    إجمالي المشتريات:{" "}
                    <span className="font-bold text-brand-ink">
                      {formatPrice(customer.totalSpent)}
                    </span>
                  </p>
                </div>
                {customer.tags.length > 0 ? (
                  <div className="mt-2.5 flex flex-wrap gap-1">
                    {customer.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-semibold text-brand-ink"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>

          {pageCount > 1 ? (
            <nav
              className="flex items-center justify-between gap-3"
              aria-label="صفحات العملاء"
            >
              {page > 1 ? (
                <Link
                  href={pageHref(q, page - 1)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-line bg-white px-4 text-sm font-semibold text-ink transition-colors hover:border-brand-line"
                >
                  <ArrowRight className="size-4" aria-hidden />
                  السابق
                </Link>
              ) : (
                <span />
              )}
              <span className="text-xs text-muted">
                صفحة {formatNumber(page)} من {formatNumber(pageCount)}
              </span>
              {page < pageCount ? (
                <Link
                  href={pageHref(q, page + 1)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-line bg-white px-4 text-sm font-semibold text-ink transition-colors hover:border-brand-line"
                >
                  التالي
                  <ArrowLeft className="size-4" aria-hidden />
                </Link>
              ) : (
                <span />
              )}
            </nav>
          ) : null}
        </>
      )}
    </div>
  );
}
