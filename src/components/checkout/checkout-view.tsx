"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, ShoppingBag, Tag, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import {
  getCartQuoteAction,
  createOrderAction,
  validateCouponAction,
} from "@/actions/checkout";
import { cartStore, useCart } from "@/lib/cart/store";
import {
  ensureAnalyticsSession,
  getStoredAttribution,
  trackAnalyticsEvent,
} from "@/lib/analytics/client";
import { trackMeta } from "@/lib/meta/pixel";
import { checkoutCustomerSchema } from "@/lib/validation/checkout";
import { GOVERNORATES, MAX_QTY_PER_LINE } from "@/lib/constants";
import { formatNumber, formatPrice } from "@/lib/format";
import type { AppliedCoupon, CartQuote } from "@/lib/checkout-types";

type FormState = {
  fullName: string;
  phone: string;
  governorate: string;
  city: string;
  address: string;
  notes: string;
};

const INITIAL_FORM: FormState = {
  fullName: "",
  phone: "",
  governorate: "",
  city: "",
  address: "",
  notes: "",
};

export function CheckoutView() {
  const router = useRouter();
  const { toast } = useToast();
  const { items, count } = useCart();

  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [quote, setQuote] = useState<CartQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Coupon state
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<AppliedCoupon | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [couponChecking, setCouponChecking] = useState(false);
  const [, startNavigation] = useTransition();
  const submittedRef = useRef(false);

  // initiate_checkout — once per checkout visit when the quote loads.
  const initiateTrackedRef = useRef(false);
  useEffect(() => {
    if (initiateTrackedRef.current || !quote) return;
    const availableLines = quote.lines.filter((line) => line.available);
    if (availableLines.length === 0) return;
    initiateTrackedRef.current = true;

    trackAnalyticsEvent({
      eventType: "initiate_checkout",
      path: "/checkout",
      value: Math.max(0, quote.total - (appliedCoupon?.discount ?? 0)),
      metadata: {
        numItems: availableLines.reduce((sum, line) => sum + line.quantity, 0),
        contents: availableLines.map((line) => ({
          id: line.productId,
          quantity: line.quantity,
          item_price: line.price,
        })),
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quote]);

  // Fetch server-authoritative prices/stock/shipping for the summary.
  // Re-quoted when the governorate changes (per-governorate fees).
  useEffect(() => {
    if (count === 0) {
      setQuoteLoading(false);
      return;
    }
    let cancelled = false;
    if (!quote) setQuoteLoading(true);
    getCartQuoteAction(
      items.map((i) => ({
        productId: i.productId,
        size: i.size,
        color: i.color,
        quantity: i.quantity,
      })),
      form.governorate || null
    )
      .then((result) => {
        if (cancelled) return;
        setQuote(result);
        setQuoteLoading(false);
        // Keep the local cart in sync with real prices/stock.
        cartStore.syncQuotes(
          result.lines
            .filter((l) => l.available)
            .map((l) => ({
              productId: l.productId,
              size: l.size,
              color: l.color,
              price: l.price,
              maxStock: Math.max(0, Math.min(l.stock, MAX_QTY_PER_LINE)),
              freeShipping: l.freeShipping,
            }))
        );
      })
      .catch(() => {
        if (cancelled) return;
        setQuoteLoading(false);
        setQuote(null);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count === 0, form.governorate]);

  if (count === 0) {
    return (
      <div className="container-page py-14 sm:py-20">
        <EmptyState
          icon={ShoppingBag}
          title="لا يوجد ما يُطلب"
          description="سلتك فارغة — أضف منتجات إلى السلة أولًا ثم أكمل الطلب."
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

  const allAvailable = quote?.allAvailable ?? false;
  // Per-governorate shipping isn't known until the customer picks one.
  const pendingGovernorate = quote?.shippingPending ?? false;
  const displayShippingFee = pendingGovernorate ? 0 : (quote?.shippingFee ?? 0);
  const displayTotalBeforeDiscount =
    quote && pendingGovernorate ? quote.subtotal : (quote?.total ?? 0);

  function update<K extends keyof FormState>(key: K, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
    setFieldErrors((prev) => {
      if (!prev[key as string]) return prev;
      const next = { ...prev };
      delete next[key as string];
      return next;
    });
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    // Duplicate-submission guard.
    if (submittedRef.current || isSubmitting) return;

    const parsed = checkoutCustomerSchema.safeParse(form);
    if (!parsed.success) {
      const errors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        if (!errors[key]) errors[key] = issue.message;
      }
      setFieldErrors(errors);
      toast({
        variant: "error",
        title: "يرجى إكمال البيانات المطلوبة",
      });
      return;
    }

    if (!quote || !quote.allAvailable) {
      toast({
        variant: "error",
        title: "راجع سلتك قبل التأكيد",
        description: "أحد المنتجات غير متوفر بالكمية المطلوبة",
      });
      return;
    }

    submittedRef.current = true;
    setIsSubmitting(true);

    const session = ensureAnalyticsSession();
    const attribution = getStoredAttribution();

    try {
      const result = await createOrderAction({
        ...parsed.data,
        website: (
          event.currentTarget.elements.namedItem("website") as
            | HTMLInputElement
            | null
        )?.value,
        couponCode: appliedCoupon?.code ?? null,
        items: quote.lines
          .filter((l) => l.available)
          .map((l) => ({
            productId: l.productId,
            size: l.size,
            color: l.color,
            quantity: l.quantity,
          })),
        analytics: {
          ...(session
            ? { visitId: session.visitId, visitorId: session.visitorId }
            : {}),
          ...(attribution?.fbclid ? { fbclid: attribution.fbclid } : {}),
        },
      });

      if (result.ok) {
        const contents = quote.lines
          .filter((l) => l.available)
          .map((l) => ({
            id: l.productId,
            quantity: l.quantity,
            item_price: l.price,
          }));

        cartStore.clear();
        trackMeta(
          "Purchase",
          {
            value: result.total,
            currency: "EGP",
            content_ids: contents.map((item) => item.id),
            contents,
            content_type: "product",
            num_items: contents.reduce((sum, item) => sum + item.quantity, 0),
            order_id: result.orderNumber,
          },
          result.metaEventId
        );
        toast({
          variant: "success",
          title: "تم تأكيد طلبك بنجاح",
        });
        startNavigation(() => {
          router.replace(`/order-success?order=${result.orderNumber}`);
        });
      } else {
        submittedRef.current = false;
        setIsSubmitting(false);
        if (result.fieldErrors) setFieldErrors(result.fieldErrors);
        toast({
          variant: "error",
          title: result.error,
        });
      }
    } catch {
      submittedRef.current = false;
      setIsSubmitting(false);
      toast({
        variant: "error",
        title: "تعذر إتمام الطلب",
        description: "حدث خطأ في الاتصال — يرجى المحاولة مرة أخرى",
      });
    }
  }

  return (
    <div className="container-page py-10 sm:py-14">
      <header className="mb-8">
        <h1 className="text-2xl font-bold sm:text-3xl">إتمام الطلب</h1>
        <p className="mt-2 text-sm text-muted">
          اكمل بيانات التوصيل — الدفع عند الاستلام، بدون أي دفع مقدم.
        </p>
      </header>

      <form
        onSubmit={handleSubmit}
        className="grid items-start gap-6 lg:grid-cols-[1fr_380px] lg:gap-8"
        noValidate
      >
        {/* Honeypot — invisible to humans */}
        <input
          type="text"
          name="website"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          className="hidden"
        />

        {/* Form */}
        <div className="card-surface space-y-5 p-6">
          <h2 className="text-lg font-bold">بيانات التوصيل</h2>

          <Input
            label="الاسم بالكامل"
            name="fullName"
            value={form.fullName}
            onChange={(e) => update("fullName", e.target.value)}
            error={fieldErrors.fullName}
            required
            autoComplete="name"
            placeholder="مثال: أحمد محمد"
          />

          <Input
            label="رقم الهاتف"
            name="phone"
            type="tel"
            inputMode="numeric"
            dir="ltr"
            className="text-left"
            value={form.phone}
            onChange={(e) =>
              update("phone", e.target.value.replace(/[^\d+]/g, ""))
            }
            error={fieldErrors.phone}
            hint="سنتواصل معك على هذا الرقم لتأكيد الطلب"
            required
            autoComplete="tel"
            placeholder="01012345678"
          />

          <div className="grid gap-5 sm:grid-cols-2">
            <Select
              label="المحافظة"
              name="governorate"
              value={form.governorate}
              onChange={(e) => update("governorate", e.target.value)}
              error={fieldErrors.governorate}
              required
              placeholder="اختر المحافظة"
              options={GOVERNORATES.map((g) => ({ value: g, label: g }))}
            />

            <Input
              label="المدينة / المنطقة"
              name="city"
              value={form.city}
              onChange={(e) => update("city", e.target.value)}
              error={fieldErrors.city}
              required
              placeholder="مثال: مدينة نصر"
            />
          </div>

          <Textarea
            label="العنوان بالتفصيل"
            name="address"
            value={form.address}
            onChange={(e) => update("address", e.target.value)}
            error={fieldErrors.address}
            required
            placeholder="اسم الشارع، رقم العمارة، الدور، علامة مميزة..."
          />

          <Textarea
            label="ملاحظات إضافية (اختياري)"
            name="notes"
            value={form.notes}
            onChange={(e) => update("notes", e.target.value)}
            error={fieldErrors.notes}
            placeholder="أي تفاصيل تساعدنا في توصيل طلبك"
          />
        </div>

        {/* Summary */}
        <aside className="card-surface sticky top-24 p-6">
          <h2 className="text-lg font-bold">ملخص الطلب</h2>

          {quoteLoading && !quote ? (
            <div className="mt-5 space-y-3">
              {[0, 1].map((i) => (
                <div key={i} className="flex gap-3">
                  <Skeleton className="aspect-[4/5] w-14 shrink-0" />
                  <div className="flex-1 space-y-2 py-1">
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-3.5 w-1/2" />
                    <Skeleton className="h-3.5 w-1/3" />
                  </div>
                </div>
              ))}
            </div>
          ) : quote ? (
            <ul className="mt-5 space-y-4">
              {quote.lines.map((line) => (
                <li
                  key={`${line.productId}-${line.size}-${line.color ?? ""}`}
                  className="flex gap-3"
                >
                  <div className="relative aspect-[4/5] w-14 shrink-0 overflow-hidden rounded-lg border border-line bg-surface">
                    {line.imageUrl ? (
                      <Image
                        src={line.imageUrl}
                        alt={line.name}
                        fill
                        sizes="56px"
                        className="object-contain"
                      />
                    ) : (
                      <Image
                        src="/bitora-mark-v2.png"
                        alt={line.name}
                        width={40}
                        height={40}
                        className="absolute inset-0 m-auto rounded object-contain opacity-80"
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-1 text-sm font-semibold">
                      {line.name || "منتج غير متوفر"}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      {line.size !== "قياسي" ? `مقاس ${line.size}` : ""}
                      {line.size !== "قياسي" && line.color ? " — " : ""}
                      {line.color ? line.color : ""} — ×
                      {formatNumber(line.quantity)}
                    </p>
                    {line.available ? (
                      <p className="mt-1 flex flex-wrap items-center gap-2 text-sm font-bold text-brand-ink">
                        {formatPrice(line.lineSubtotal ?? 0)}
                        {line.freeShipping ? (
                          <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-bold text-brand-ink">
                            شحن مجاني
                          </span>
                        ) : null}
                      </p>
                    ) : (
                      <div className="mt-1 flex items-center gap-2">
                        <p className="text-xs font-semibold text-danger">
                          {line.reason === "OUT_OF_STOCK"
                            ? `المتاح حاليًا: ${formatNumber(line.stock)} فقط`
                            : "غير متوفر"}
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            cartStore.removeItem(
                              line.productId,
                              line.size,
                              line.color
                            )
                          }
                          className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-muted transition-colors hover:text-danger"
                        >
                          <Trash2 className="size-3" aria-hidden />
                          حذف
                        </button>
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-5 rounded-lg border border-warning/30 bg-warning/5 px-4 py-3 text-xs leading-6 text-warning">
              تعذر تحديث أسعار السلة — تأكد من اتصالك ثم أعد تحميل الصفحة.
            </p>
          )}

          {quote && quote.subtotal > 0 ? (
            <div className="mt-5 space-y-3 border-t border-line pt-5 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted">المجموع الفرعي</span>
                <span className="font-semibold">{formatPrice(quote.subtotal)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted">الشحن</span>
                {pendingGovernorate ? (
                  <span className="text-xs text-muted">
                    يُحسب بعد اختيار المحافظة
                  </span>
                ) : (
                  <span
                    className={
                      displayShippingFee === 0
                        ? "font-semibold text-brand-ink"
                        : "font-semibold"
                    }
                  >
                    {displayShippingFee === 0
                      ? "مجاني 🎉"
                      : formatPrice(displayShippingFee)}
                  </span>
                )}
              </div>
              {appliedCoupon ? (
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-brand-ink">
                    <Tag className="size-3.5" aria-hidden />
                    {appliedCoupon.label}
                    <button
                      type="button"
                      onClick={() => setAppliedCoupon(null)}
                      className="grid size-5 cursor-pointer place-items-center rounded text-muted hover:text-danger"
                      aria-label="إزالة الكوبون"
                    >
                      <X className="size-3.5" aria-hidden />
                    </button>
                  </span>
                  <span className="font-semibold text-brand-ink">
                    −{formatPrice(appliedCoupon.discount)}
                  </span>
                </div>
              ) : null}
              <div className="flex items-center justify-between border-t border-line pt-3">
                <span className="font-bold">الإجمالي</span>
                <span className="text-xl font-bold text-brand-ink">
                  {formatPrice(
                    Math.max(
                      0,
                      displayTotalBeforeDiscount -
                        (appliedCoupon?.discount ?? 0)
                    )
                  )}
                </span>
              </div>
            </div>
          ) : null}

          {/* Coupon */}
          {quote && quote.subtotal > 0 ? (
            <div className="mt-4">
              {appliedCoupon ? (
                <p className="rounded-lg border border-brand-line bg-brand-soft/60 px-3.5 py-2.5 text-xs font-semibold leading-5 text-brand-ink">
                  الكوبون {appliedCoupon.code} مُطبَّق — هيُخصم عند تأكيد الطلب
                </p>
              ) : (
                <>
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <Input
                        label="كود خصم (اختياري)"
                        name="couponCode"
                        dir="ltr"
                        className="text-left uppercase"
                        value={couponInput}
                        onChange={(e) => {
                          setCouponInput(e.target.value.toUpperCase());
                          setCouponError(null);
                        }}
                        placeholder="SAVE50"
                        error={couponError ?? undefined}
                      />
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      className="h-11"
                      loading={couponChecking}
                      disabled={couponInput.trim().length < 3}
                      onClick={async () => {
                        if (!quote || couponChecking) return;
                        setCouponChecking(true);
                        setCouponError(null);
                        const result = await validateCouponAction(
                          couponInput,
                          quote.subtotal
                        );
                        setCouponChecking(false);
                        if (result.ok) {
                          setAppliedCoupon(result.coupon);
                          setCouponInput("");
                        } else {
                          setCouponError(result.error);
                        }
                      }}
                    >
                      تطبيق
                    </Button>
                  </div>
                </>
              )}
            </div>
          ) : null}

          {quote && !allAvailable ? (
            <p className="mt-4 rounded-lg border border-danger/25 bg-danger/5 px-4 py-3 text-xs leading-6 text-danger">
              يرجى حذف المنتجات غير المتوفرة من السلة قبل تأكيد الطلب.
            </p>
          ) : null}

          <Button
            type="submit"
            size="lg"
            className="mt-6 w-full"
            loading={isSubmitting}
            disabled={!quote || !allAvailable || quoteLoading}
          >
            تأكيد الطلب
          </Button>

          <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-xs text-muted">
            <ShieldCheck className="size-3.5 text-brand-ink" aria-hidden />
            بياناتك محفوظة وتُستخدم لتوصيل طلبك فقط
          </p>
        </aside>
      </form>
    </div>
  );
}
