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
import {
  getOrderById,
  getOrderRegistrationState,
  orderItemImageUrl,
} from "@/lib/db/orders";
import { buildOrderRegistrationState } from "@/lib/safka/registration";
import { getStoreSettings } from "@/lib/db/settings";
import {
  getSafkaOrderEventsAdmin,
  getSafkaProductLinksByProductIds,
  type SafkaProductLink,
} from "@/lib/db/safka";
import { OrderStatusBadge } from "@/components/orders/order-status-badge";
import { OrderStatusSelect } from "@/components/admin/order-status-select";
import { PlatformBadge } from "@/components/admin/platform-badge";
import { SafkaOrderLink } from "@/components/admin/safka-order-link";
import { formatDateTime, formatPrice } from "@/lib/format";
import { calcOrderProfit } from "@/lib/profit";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ id: string }> };

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AdminOrderDetailsPage({ params }: PageProps) {
  const { id } = await params;
  if (!UUID_REGEX.test(id)) notFound();

  const [result, settings, registration] = await Promise.all([
    getOrderById(id),
    getStoreSettings(),
    getOrderRegistrationState(id),
  ]);
  if (!result) notFound();

  const { order, items } = result;
  const platforms = settings.productPlatforms;
  const registrationState =
    registration ?? buildOrderRegistrationState(order, null);

  const [safkaEvents, safkaLinks] = await Promise.all([
    getSafkaOrderEventsAdmin(id, 10).catch(() => []),
    getSafkaProductLinksByProductIds(
      items
        .map((item) => item.product_id)
        .filter((productId): productId is string => Boolean(productId))
    ).catch(() => new Map<string, SafkaProductLink>()),
  ]);

  const itemsCost = items.reduce(
    (sum, item) => sum + (item.cost_price ?? 0) * item.quantity,
    0
  );
  // Free/waived shipping still costs the store according to the governorate,
  // so that absorbed courier cost reduces product profit.
  const orderProfit = calcOrderProfit({
    subtotal: order.subtotal,
    discount: order.discount,
    itemsCost,
    shippingFee: order.shipping_fee,
    shippingCost: order.shipping_cost,
  });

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
              {items.map((item) => {
                const safkaLink = item.product_id
                  ? safkaLinks.get(item.product_id)
                  : undefined;
                const safkaVariant = safkaLink?.properties.find(
                  (property) => property.size === item.size
                );
                return (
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
                        src="/bitora-mark-v2.png"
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
                    {safkaLink ? (
                      <p className="mt-1.5 text-[11px] leading-5 text-muted">
                        كود صفقة:{" "}
                        <span className="font-mono text-ink/80" dir="ltr">
                          {safkaLink.safka_product_id}
                        </span>
                        {safkaLink.barcode ? (
                          <>
                            {" "}
                            · باركود:{" "}
                            <span className="font-mono">{safkaLink.barcode}</span>
                          </>
                        ) : null}
                        {safkaVariant ? (
                          <>
                            {" "}
                            · الخيار في صفقة:{" "}
                            <span className="font-semibold text-ink/80">
                              {safkaVariant.key}
                            </span>
                            {safkaVariant.propertyId ? (
                              <span className="font-mono" dir="ltr">
                                {" "}
                                ({safkaVariant.propertyId})
                              </span>
                            ) : null}
                          </>
                        ) : null}
                      </p>
                    ) : null}
                  </div>

                  <p className="shrink-0 text-sm font-bold tabular-nums text-brand-ink">
                    {formatPrice(item.subtotal)}
                  </p>
                </li>
                );
              })}
            </ul>

            <div className="space-y-2.5 border-t border-line bg-surface/60 px-5 py-4 sm:px-6">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted">المجموع الفرعي</span>
                <span className="font-semibold tabular-nums">
                  {formatPrice(order.subtotal)}
                </span>
              </div>
              {order.discount > 0 ? (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted">
                    الخصم{order.coupon_code ? ` (${order.coupon_code})` : ""}
                  </span>
                  <span className="font-semibold tabular-nums text-brand-ink">
                    −{formatPrice(order.discount)}
                  </span>
                </div>
              ) : null}
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted">الشحن (محصّل من العميل)</span>
                <span className="font-semibold tabular-nums">
                  {order.shipping_fee === 0
                    ? "مجاني"
                    : formatPrice(order.shipping_fee)}
                </span>
              </div>
              {order.shipping_cost > 0 ? (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted">
                    تكلفة الشحن الفعلية (تُخصم من الربح عند الشحن المجاني)
                  </span>
                  <span className="font-semibold tabular-nums text-muted">
                    {formatPrice(order.shipping_cost)}
                  </span>
                </div>
              ) : null}
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted">تكلفة المنتجات (للمورد)</span>
                <span className="font-semibold tabular-nums text-muted">
                  {formatPrice(itemsCost)}
                </span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted">
                  صافي ربح الطلب (بعد تكلفة الشحن المجاني)
                </span>
                <span
                  className={
                    orderProfit < 0
                      ? "font-bold tabular-nums text-danger"
                      : "font-bold tabular-nums text-success"
                  }
                >
                  {formatPrice(orderProfit)}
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

        {/* Customer + Safka */}
        <div className="space-y-6">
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
                  {order.alternate_phone ? (
                    <span className="mt-1 block text-xs text-muted">
                      هاتف بديل:{" "}
                      <a
                        href={`tel:${order.alternate_phone}`}
                        dir="ltr"
                        className="font-semibold text-ink/80 transition-colors hover:text-brand-ink"
                      >
                        {order.alternate_phone}
                      </a>
                    </span>
                  ) : null}
                  <Link
                    href={`/admin/customers?q=${encodeURIComponent(order.phone)}`}
                    className="mt-1 block text-[11px] font-semibold text-brand-ink hover:underline"
                  >
                    عرض ملف العميل في CRM
                  </Link>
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

        <aside className="card-surface p-5 sm:p-6">
          <h2 className="mb-4 font-bold">ربط صفقة</h2>
          <SafkaOrderLink
            orderId={order.id}
            initialState={registrationState}
            safkaStatus={order.safka_status}
            safkaStatusAr={order.safka_status_ar}
            safkaStatusUpdatedAt={order.safka_status_updated_at}
            rejectionReason={order.safka_rejection_reason}
          />

          {safkaEvents.length > 0 ? (
            <div className="mt-5 border-t border-line pt-4">
              <h3 className="text-xs font-bold text-ink/80">
                آخر تحديثات الويبهوك ({safkaEvents.length})
              </h3>
              <ul className="mt-2.5 space-y-2">
                {safkaEvents.map((event) => (
                  <li
                    key={event.id}
                    className="rounded-lg border border-line bg-surface/60 px-3 py-2 text-[11px] leading-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="font-semibold text-ink/85">
                        {event.status_ar || event.status || "—"}
                      </span>
                      <span className="text-muted">
                        {event.created_at
                          ? formatDateTime(event.created_at)
                          : ""}
                      </span>
                    </div>
                    {event.previous_status ? (
                      <p className="mt-0.5 text-muted">
                        من: {event.previous_status}
                      </p>
                    ) : null}
                    {!event.matched ? (
                      <p className="mt-0.5 text-warning">
                        لم يُطابق طلبًا وقت وصوله
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </aside>
        </div>
      </div>
    </div>
  );
}
