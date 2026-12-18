import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowRight,
  ExternalLink,
  MapPin,
  Phone,
  StickyNote,
  User,
} from "lucide-react";
import { getOrderById, orderItemImageUrl } from "@/lib/db/orders";
import { getStoreSettings } from "@/lib/db/settings";
import { OrderStatusBadge } from "@/components/orders/order-status-badge";
import { OrderStatusSelect } from "@/components/admin/order-status-select";
import { PlatformBadge } from "@/components/admin/platform-badge";
import { formatDateTime, formatPrice } from "@/lib/format";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ id: string }> };

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AdminOrderDetailsPage({ params }: PageProps) {
  const { id } = await params;
  if (!UUID_REGEX.test(id)) notFound();

  const [result, settings] = await Promise.all([
    getOrderById(id),
    getStoreSettings(),
  ]);
  if (!result) notFound();

  const { order, items } = result;
  const platforms = settings.productPlatforms;

  const itemsRevenue = items.reduce((sum, item) => sum + item.subtotal, 0);
  const itemsCost = items.reduce(
    (sum, item) => sum + (item.cost_price ?? 0) * item.quantity,
    0
  );
  const itemsProfit = Math.round((itemsRevenue - itemsCost) * 100) / 100;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href="/admin/orders"
            className="inline-flex items-center gap-1.5 text-sm text-muted transition-colors hover:text-brand-ink"
          >
            <ArrowRight className="size-4" aria-hidden />
            العودة للطلبات
          </Link>
          <h1 className="mt-3 font-mono text-2xl font-bold text-brand-ink sm:text-3xl">
            {order.order_number}
          </h1>
          <p className="mt-1.5 text-sm text-muted">
            {formatDateTime(order.created_at)}
          </p>
        </div>
        <div className="flex flex-col items-start gap-3 sm:items-end">
          <OrderStatusBadge status={order.status} />
          <OrderStatusSelect orderId={order.id} current={order.status} />
        </div>
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[1fr_380px]">
        {/* Items + totals */}
        <div className="space-y-6">
          <div className="card-surface overflow-hidden">
            <h2 className="border-b border-line px-5 py-4 font-bold sm:px-6">
              المنتجات ({items.length})
            </h2>

            <ul className="divide-y divide-line/70">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center gap-4 px-5 py-4 sm:px-6"
                >
                  <div className="relative aspect-[4/5] w-14 shrink-0 overflow-hidden rounded-lg border border-line bg-surface">
                    {orderItemImageUrl(item) ? (
                      <Image
                        src={orderItemImageUrl(item)!}
                        alt={item.product_name}
                        fill
                        sizes="56px"
                        className="object-cover"
                      />
                    ) : (
                      <Image
                        src="/bitora-logo.png"
                        alt={item.product_name}
                        width={48}
                        height={48}
                        className="absolute inset-0 m-auto rounded object-contain opacity-80"
                      />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    {item.product_slug ? (
                      <Link
                        href={`/products/${item.product_slug}`}
                        target="_blank"
                        className="line-clamp-1 font-semibold transition-colors hover:text-brand-ink"
                      >
                        {item.product_name}
                      </Link>
                    ) : (
                      <p className="line-clamp-1 font-semibold">
                        {item.product_name}
                      </p>
                    )}
                    <p className="mt-1 text-xs text-muted">
                      المقاس:{" "}
                      <span className="font-semibold text-ink/80">
                        {item.size}
                      </span>
                      {item.color ? (
                        <>
                          <span className="mx-2 text-line">|</span>
                          اللون:{" "}
                          <span className="font-semibold text-ink/80">
                            {item.color}
                          </span>
                        </>
                      ) : null}
                      <span className="mx-2 text-line">|</span>
                      {formatPrice(item.unit_price)} × {item.quantity}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                      <PlatformBadge
                        platform={item.platform}
                        platforms={platforms}
                      />
                      {typeof item.cost_price === "number" ? (
                        <>
                          <span className="text-muted">
                            التكلفة: {formatPrice(item.cost_price)} ×{" "}
                            {item.quantity} ={" "}
                            {formatPrice(
                              Math.round(item.cost_price * item.quantity * 100) /
                                100
                            )}
                          </span>
                          <span className="font-bold text-success">
                            الربح:{" "}
                            {formatPrice(
                              Math.round(
                                (item.subtotal -
                                  item.cost_price * item.quantity) *
                                  100
                              ) / 100
                            )}
                          </span>
                        </>
                      ) : null}
                      {item.supplier_url ? (
                        <a
                          href={item.supplier_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-brand-ink hover:underline"
                        >
                          <ExternalLink className="size-3" aria-hidden />
                          رابط المورد
                        </a>
                      ) : null}
                    </div>
                  </div>

                  <p className="shrink-0 text-sm font-bold tabular-nums text-brand-ink">
                    {formatPrice(item.subtotal)}
                  </p>
                </li>
              ))}
            </ul>

            <div className="space-y-2.5 border-t border-line bg-surface/60 px-5 py-4 sm:px-6">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted">المجموع الفرعي</span>
                <span className="font-semibold tabular-nums">
                  {formatPrice(order.subtotal)}
                </span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted">تكلفة المنتجات (للمورد)</span>
                <span className="font-semibold tabular-nums text-muted">
                  {formatPrice(itemsCost)}
                </span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted">صافي ربح الطلب</span>
                <span
                  className={
                    itemsProfit < 0
                      ? "font-bold tabular-nums text-danger"
                      : "font-bold tabular-nums text-success"
                  }
                >
                  {formatPrice(itemsProfit)}
                </span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted">طريقة الدفع</span>
                <span>الدفع عند الاستلام</span>
              </div>
              <div className="flex items-center justify-between border-t border-line pt-3">
                <span className="font-bold">الإجمالي</span>
                <span className="text-lg font-bold tabular-nums text-brand-ink">
                  {formatPrice(order.total)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Customer */}
        <aside className="card-surface p-5 sm:p-6">
          <h2 className="mb-5 font-bold">بيانات العميل</h2>

          <dl className="space-y-4 text-sm">
            <div className="flex items-start gap-3">
              <User className="mt-0.5 size-4 shrink-0 text-brand-ink" aria-hidden />
              <div>
                <dt className="text-xs text-muted">الاسم</dt>
                <dd className="mt-0.5 font-semibold">{order.customer_name}</dd>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Phone className="mt-0.5 size-4 shrink-0 text-brand-ink" aria-hidden />
              <div>
                <dt className="text-xs text-muted">الهاتف</dt>
                <dd className="mt-0.5 font-semibold">
                  <a
                    href={`tel:${order.phone}`}
                    dir="ltr"
                    className="transition-colors hover:text-brand-ink"
                  >
                    {order.phone}
                  </a>
                </dd>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <MapPin className="mt-0.5 size-4 shrink-0 text-brand-ink" aria-hidden />
              <div>
                <dt className="text-xs text-muted">العنوان</dt>
                <dd className="mt-0.5 leading-7">
                  {order.governorate} — {order.city}
                  <br />
                  {order.address}
                </dd>
              </div>
            </div>

            {order.notes ? (
              <div className="flex items-start gap-3">
                <StickyNote
                  className="mt-0.5 size-4 shrink-0 text-brand-ink"
                  aria-hidden
                />
                <div>
                  <dt className="text-xs text-muted">ملاحظات العميل</dt>
                  <dd className="mt-0.5 leading-7 text-ink/90">
                    {order.notes}
                  </dd>
                </div>
              </div>
            ) : null}
          </dl>
        </aside>
      </div>
    </div>
  );
}
