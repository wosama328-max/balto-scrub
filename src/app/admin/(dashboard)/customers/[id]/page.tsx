import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  MapPin,
  Phone,
  ReceiptText,
  ShoppingBag,
  StickyNote,
  User,
} from "lucide-react";
import { getCustomerById } from "@/lib/db/customers";
import { getOrdersByPhone } from "@/lib/db/orders";
import { CustomerNotesForm } from "@/components/admin/customer-notes-form";
import { OrderStatusBadge } from "@/components/orders/order-status-badge";
import { formatDateTime, formatNumber, formatPrice } from "@/lib/format";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ id: string }> };

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AdminCustomerDetailsPage({ params }: PageProps) {
  const { id } = await params;
  if (!UUID_REGEX.test(id)) notFound();

  const customer = await getCustomerById(id);
  if (!customer) notFound();

  const orders = await getOrdersByPhone(customer.phone);
  const cancelledCount = orders.filter(
    (order) => order.status === "cancelled"
  ).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href="/admin/customers"
            className="inline-flex items-center gap-1.5 text-sm text-muted transition-colors hover:text-brand-ink"
          >
            <ArrowRight className="size-4" aria-hidden />
            العودة للعملاء
          </Link>
          <h1 className="mt-3 text-2xl font-bold text-ink sm:text-3xl">
            {customer.fullName}
          </h1>
          <p className="mt-1.5 text-sm text-muted">
            عميل منذ {formatDateTime(customer.createdAt)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={`tel:${customer.phone}`}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-line bg-white px-4 text-sm font-semibold text-ink transition-colors hover:border-brand-line"
          >
            <Phone className="size-4" aria-hidden />
            <span dir="ltr">{customer.phone}</span>
          </a>
        </div>
      </div>

      {/* Stats */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="card-surface flex items-center gap-4 p-5">
          <div className="grid size-11 shrink-0 place-items-center rounded-lg bg-surface">
            <ReceiptText className="size-5 text-brand-ink" aria-hidden />
          </div>
          <div>
            <p className="text-xs font-medium text-muted">عدد الطلبات</p>
            <p className="mt-1 text-xl font-bold tabular-nums">
              {formatNumber(customer.ordersCount)}
            </p>
            {cancelledCount > 0 ? (
              <p className="mt-0.5 text-[11px] text-muted">
                منها {formatNumber(cancelledCount)} ملغي
              </p>
            ) : null}
          </div>
        </div>
        <div className="card-surface flex items-center gap-4 p-5">
          <div className="grid size-11 shrink-0 place-items-center rounded-lg bg-surface">
            <ShoppingBag className="size-5 text-brand-ink" aria-hidden />
          </div>
          <div>
            <p className="text-xs font-medium text-muted">
              إجمالي المشتريات
            </p>
            <p className="mt-1 text-xl font-bold tabular-nums text-brand-ink">
              {formatPrice(customer.totalSpent)}
            </p>
            <p className="mt-0.5 text-[11px] text-muted">
              بدون الطلبات الملغية
            </p>
          </div>
        </div>
        <div className="card-surface flex items-center gap-4 p-5">
          <div className="grid size-11 shrink-0 place-items-center rounded-lg bg-surface">
            <User className="size-5 text-brand-ink" aria-hidden />
          </div>
          <div>
            <p className="text-xs font-medium text-muted">آخر طلب</p>
            <p className="mt-1 text-sm font-bold">
              {customer.lastOrderAt
                ? formatDateTime(customer.lastOrderAt)
                : "—"}
            </p>
            {customer.firstOrderAt ? (
              <p className="mt-0.5 text-[11px] text-muted">
                أول طلب: {formatDateTime(customer.firstOrderAt)}
              </p>
            ) : null}
          </div>
        </div>
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[1fr_380px]">
        {/* Orders */}
        <section className="card-surface overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-5 py-4 sm:px-6">
            <h2 className="font-bold">سجل الطلبات ({formatNumber(orders.length)})</h2>
          </div>

          {orders.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-muted sm:px-6">
              لا توجد طلبات مسجلة لهذا العميل.
            </p>
          ) : (
            <ul className="divide-y divide-line/70">
              {orders.map((order) => (
                <li key={order.id}>
                  <Link
                    href={`/admin/orders/${order.id}`}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-surface/60 sm:px-6"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-semibold text-brand-ink">
                        {order.order_number}
                      </p>
                      <p className="mt-1 text-xs text-muted">
                        {formatDateTime(order.created_at)} —{" "}
                        {[order.governorate, order.city]
                          .filter(Boolean)
                          .join(" — ")}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-end">
                        <p className="text-sm font-bold tabular-nums text-ink">
                          {formatPrice(order.total)}
                        </p>
                        <div className="mt-1">
                          <OrderStatusBadge status={order.status} />
                        </div>
                      </div>
                      <ArrowLeft
                        className="size-4 text-muted"
                        aria-hidden
                      />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Contact + CRM */}
        <div className="space-y-6">
          <aside className="card-surface p-5 sm:p-6">
            <h2 className="mb-5 font-bold">بيانات العميل</h2>
            <dl className="space-y-4 text-sm">
              <div className="flex items-start gap-3">
                <User
                  className="mt-0.5 size-4 shrink-0 text-brand-ink"
                  aria-hidden
                />
                <div>
                  <dt className="text-xs text-muted">الاسم</dt>
                  <dd className="mt-0.5 font-semibold">{customer.fullName}</dd>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Phone
                  className="mt-0.5 size-4 shrink-0 text-brand-ink"
                  aria-hidden
                />
                <div>
                  <dt className="text-xs text-muted">الهاتف</dt>
                  <dd className="mt-0.5 font-semibold">
                    <a
                      href={`tel:${customer.phone}`}
                      dir="ltr"
                      className="transition-colors hover:text-brand-ink"
                    >
                      {customer.phone}
                    </a>
                  </dd>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <MapPin
                  className="mt-0.5 size-4 shrink-0 text-brand-ink"
                  aria-hidden
                />
                <div>
                  <dt className="text-xs text-muted">آخر عنوان</dt>
                  <dd className="mt-0.5 leading-7">
                    {[customer.governorate, customer.city]
                      .filter(Boolean)
                      .join(" — ")}
                    {customer.address ? (
                      <>
                        <br />
                        {customer.address}
                      </>
                    ) : null}
                  </dd>
                </div>
              </div>
              {customer.notes ? (
                <div className="flex items-start gap-3">
                  <StickyNote
                    className="mt-0.5 size-4 shrink-0 text-brand-ink"
                    aria-hidden
                  />
                  <div>
                    <dt className="text-xs text-muted">ملاحظات محفوظة</dt>
                    <dd className="mt-0.5 whitespace-pre-line leading-7 text-ink/90">
                      {customer.notes}
                    </dd>
                  </div>
                </div>
              ) : null}
            </dl>
          </aside>

          <aside className="card-surface p-5 sm:p-6">
            <h2 className="mb-4 font-bold">ملاحظات وتاجات الـ CRM</h2>
            <CustomerNotesForm
              customerId={customer.id}
              initialNotes={customer.notes}
              initialTags={customer.tags}
            />
          </aside>
        </div>
      </div>
    </div>
  );
}
