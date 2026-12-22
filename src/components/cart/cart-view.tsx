"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ShoppingBag, Trash2, Truck } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { QuantitySelector } from "@/components/ui/quantity-selector";
import { useToast } from "@/components/ui/toast";
import { cartStore, useCart } from "@/lib/cart/store";
import { trackAnalyticsEvent } from "@/lib/analytics/client";
import { formatNumber, formatPrice } from "@/lib/format";
import {
  calcShippingFee,
  isShippingFreeForAll,
  type ShippingConfig,
} from "@/lib/shipping";
import { cn } from "@/lib/utils";

/**
 * شريط «فاضل كام للشحن المجاني» — القيم من إعدادات الشحن في
 * /admin/settings (لازم تطابق create_order RPC في sql/11).
 */
function FreeShippingBar({
  subtotal,
  shipping,
}: {
  subtotal: number;
  shipping: ShippingConfig;
}) {
  const threshold = shipping.freeShippingThreshold;
  const remaining = Math.max(0, threshold - subtotal);
  const percent = Math.min(
    100,
    Math.round((subtotal / threshold) * 100)
  );

  return (
    <div
      className="rounded-lg border border-brand-line bg-brand-soft/60 p-3.5"
      role="status"
    >
      <div className="flex items-center gap-2 text-xs font-semibold leading-5">
        <Truck className="size-4 shrink-0 text-brand-ink" aria-hidden />
        {remaining > 0 ? (
          <span>
            فاضل <b className="text-brand-ink">{formatPrice(remaining)}</b> وتحصل
            على شحن مجاني!
          </span>
        ) : (
          <span className="text-brand-ink">
            مبروك! طلبك مؤهل للشحن المجاني 🎉
          </span>
        )}
      </div>
      <div
        className="mt-2.5 h-2 overflow-hidden rounded-full bg-white"
        aria-hidden
      >
        <div
          className={cn(
            "h-full rounded-full transition-all duration-500",
            remaining > 0 ? "bg-brand" : "bg-brand-ink"
          )}
          style={{ width: `${Math.max(percent, 4)}%` }}
        />
      </div>
      <p className="mt-1.5 text-[11px] text-muted">
        {shipping.mode === "governorates"
          ? `الشحن مجاني للطلبات فوق ${formatPrice(threshold)} — وإلا يُحسب حسب المحافظة`
          : `الشحن مجاني للطلبات فوق ${formatPrice(threshold)} — وأقل من كده رسوم شحن ${formatPrice(shipping.flatFee)}`}
      </p>
    </div>
  );
}

export function CartView({ shipping }: { shipping: ShippingConfig }) {
  const { items, count, subtotal, pricing } = useCart();
  const { toast } = useToast();

  const allFreeShipping =
    items.length > 0 && items.every((item) => item.freeShipping);
  const shippingFee = calcShippingFee(
    shipping,
    subtotal,
    null,
    allFreeShipping
  );
  // Per-governorate mode: the exact fee is only known after choosing the
  // governorate on checkout, so the cart total excludes shipping.
  const freeForEveryone = shipping.mode === "free";
  const freeForAll = isShippingFreeForAll(
    shipping,
    subtotal,
    allFreeShipping
  );
  const perGovernorate =
    shipping.mode === "governorates" && !freeForAll;
  const showFreeBar =
    !freeForEveryone && shipping.freeShippingThreshold > 0;
  const totalLabel = freeForEveryone
    ? "الإجمالي"
    : perGovernorate
      ? "الإجمالي (قبل الشحن)"
      : "الإجمالي (مع الشحن)";
  const displayTotal = perGovernorate ? subtotal : subtotal + shippingFee;

  if (count === 0) {
    return (
      <div className="container-page py-14 sm:py-20">
        <EmptyState
          icon={ShoppingBag}
          title="سلتك فارغة"
          description="لم تضف أي منتجات بعد — اكتشف تشكيلة Bitora واختر ما يناسبك."
          action={
            <Link
              href="/products"
              className="inline-flex h-12 items-center justify-center rounded-lg bg-brand px-8 text-base font-bold text-ink transition-colors hover:bg-brand-strong"
            >
              تسوق الآن
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="container-page py-10 sm:py-14">
      <header className="mb-8">
        <h1 className="text-2xl font-bold sm:text-3xl">سلة التسوق</h1>
        <p className="mt-2 text-sm text-muted">
          {formatNumber(count)} {count === 1 ? "قطعة" : "قطع"} في سلتك
        </p>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_360px] lg:gap-8">
        {/* Items */}
        <ul className="card-surface divide-y divide-line/70">
          {items.map((item, index) => {
            const priced = pricing.lines[index] ?? {
              lineSubtotal: item.price * item.quantity,
              regularSubtotal: item.price * item.quantity,
              discount: 0,
            };
            return (
            <li
              key={`${item.productId}-${item.size}-${item.color ?? ""}`}
              className="flex gap-4 p-4 sm:p-5"
            >
              {/* Image */}
              <Link
                href={`/products/${item.slug}`}
                className="relative block aspect-[4/5] w-20 shrink-0 overflow-hidden rounded-lg border border-line bg-surface sm:w-24"
              >
                {item.image ? (
                  <Image
                    src={item.image}
                    alt={item.name}
                    fill
                    sizes="96px"
                    className="object-contain"
                  />
                ) : (
                  <Image
                    src="/bitora-mark-v2.png"
                    alt={item.name}
                    width={48}
                    height={48}
                    className="absolute inset-0 m-auto rounded object-contain opacity-80"
                  />
                )}
              </Link>

              {/* Details */}
              <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      href={`/products/${item.slug}`}
                      className="line-clamp-1 font-semibold transition-colors hover:text-brand-ink"
                    >
                      {item.name}
                    </Link>
                    <p className="mt-1 text-xs text-muted">
                      {item.size !== "قياسي" ? (
                        <>
                          المقاس:{" "}
                          <span className="font-semibold text-ink/80">
                            {item.size}
                          </span>
                        </>
                      ) : null}
                      {item.size !== "قياسي" && item.color ? (
                        <span className="mx-2 text-line">|</span>
                      ) : null}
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
                      {formatPrice(item.price)} للقطعة
                      {item.freeShipping ? (
                        <>
                          <span className="mx-2 text-line">|</span>
                          <span className="font-semibold text-brand-ink">
                            شحن مجاني
                          </span>
                        </>
                      ) : null}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      cartStore.removeItem(item.productId, item.size, item.color);
                      trackAnalyticsEvent({
                        eventType: "remove_from_cart",
                        productId: item.productId,
                        productSlug: item.slug,
                        value: priced.lineSubtotal,
                        metadata: {
                          productName: item.name,
                          slug: item.slug,
                          price: item.price,
                          quantity: item.quantity,
                          size: item.size,
                          color: item.color,
                        },
                      });
                      toast({
                        variant: "info",
                        title: "تم حذف المنتج من السلة",
                      });
                    }}
                    className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg text-muted transition-colors hover:bg-danger/5 hover:text-danger"
                    aria-label={`حذف ${item.name} من السلة`}
                  >
                    <Trash2 className="size-4.5" aria-hidden />
                  </button>
                </div>

                <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-4">
                  <QuantitySelector
                    size="sm"
                    value={item.quantity}
                    max={Math.min(item.maxStock, 10)}
                    onChange={(next) =>
                      cartStore.setQuantity(
                        item.productId,
                        item.size,
                        item.color,
                        next
                      )
                    }
                    ariaLabel={`كمية ${item.name} مقاس ${item.size}`}
                  />
                  <div className="text-end">
                    <div className="flex items-center justify-end gap-2">
                      {priced.discount > 0 ? (
                        <s className="text-xs text-muted">
                          {formatPrice(priced.regularSubtotal)}
                        </s>
                      ) : null}
                      <p className="text-base font-bold text-brand-ink">
                        {formatPrice(priced.lineSubtotal)}
                      </p>
                    </div>
                    {priced.discount > 0 ? (
                      <p className="mt-0.5 text-[11px] font-semibold text-brand-ink">
                        وفر {formatPrice(priced.discount)}
                      </p>
                    ) : null}
                  </div>
                </div>
              </div>
            </li>
            );
          })}
        </ul>

        {/* Summary */}
        <aside className="card-surface sticky top-24 p-6">
          <h2 className="text-lg font-bold">ملخص الطلب</h2>

          <div className="mt-4">
            {freeForEveryone || allFreeShipping ? (
              <div
                className="flex items-center gap-2 rounded-lg border border-brand-line bg-brand-soft/60 p-3.5 text-xs font-semibold leading-5 text-brand-ink"
                role="status"
              >
                <Truck className="size-4 shrink-0" aria-hidden />
                {allFreeShipping
                  ? "الشحن مجاني على كل منتجات الطلب 🎉"
                  : "الشحن مجاني على كل الطلبات 🎉"}
              </div>
            ) : showFreeBar ? (
              <FreeShippingBar subtotal={subtotal} shipping={shipping} />
            ) : null}
          </div>

          <dl className="mt-5 space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <dt className="text-muted">عدد القطع</dt>
              <dd className="font-semibold">{formatNumber(count)}</dd>
            </div>
            {pricing.discount > 0 ? (
              <>
                <div className="flex items-center justify-between">
                  <dt className="text-muted">المجموع قبل العروض</dt>
                  <dd className="font-semibold">
                    {formatPrice(pricing.regularSubtotal)}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-brand-ink">توفير العروض</dt>
                  <dd className="font-semibold text-brand-ink">
                    −{formatPrice(pricing.discount)}
                  </dd>
                </div>
              </>
            ) : null}
            <div className="flex items-center justify-between">
              <dt className="text-muted">المجموع الفرعي</dt>
              <dd className="font-semibold">{formatPrice(subtotal)}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-muted">الشحن</dt>
              <dd
                className={
                  shippingFee === 0
                    ? "text-xs font-semibold text-brand-ink"
                    : "text-xs text-muted"
                }
              >
                {perGovernorate
                  ? "يُحسب حسب المحافظة"
                  : shippingFee === 0
                    ? "مجاني 🎉"
                    : formatPrice(shippingFee)}
              </dd>
            </div>
          </dl>

          <div className="mt-5 flex items-center justify-between border-t border-line pt-5">
            <span className="font-bold">{totalLabel}</span>
            <span className="text-xl font-bold text-brand-ink">
              {formatPrice(displayTotal)}
            </span>
          </div>

          <Link
            href="/checkout"
            className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-brand px-5 text-base font-bold text-ink transition-colors hover:bg-brand-strong active:translate-y-px"
          >
            إتمام الطلب
            <ArrowLeft className="size-4.5" aria-hidden />
          </Link>

          <Link
            href="/products"
            className="mt-3 block text-center text-sm font-medium text-muted transition-colors hover:text-brand-ink"
          >
            متابعة التسوق
          </Link>
        </aside>
      </div>
    </div>
  );
}
