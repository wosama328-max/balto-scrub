"use client";

import { useActionState, useState } from "react";
import { Check, CircleX, PackageSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { trackOrderAction } from "@/actions/track-order";
import type { TrackOrderState, TrackedOrder } from "@/actions/track-order";
import { ORDER_STATUS_LABELS } from "@/lib/constants";
import { formatDateTime, formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { OrderStatus } from "@/lib/db/types";

const INITIAL_STATE: TrackOrderState = { status: "idle" };

/** The happy-path order flow (cancelled is rendered separately). */
const TIMELINE: { id: OrderStatus; label: string }[] = [
  { id: "pending", label: "استُلم" },
  { id: "confirmed", label: "مؤكد" },
  { id: "preparing", label: "تجهيز" },
  { id: "shipped", label: "الشحن" },
  { id: "delivered", label: "التسليم" },
];

export function TrackOrderForm({
  initialOrderNumber = "",
}: {
  initialOrderNumber?: string;
}) {
  const [state, formAction, isPending] = useActionState(
    trackOrderAction,
    INITIAL_STATE
  );

  const [orderNumber, setOrderNumber] = useState(initialOrderNumber);
  const [phone, setPhone] = useState("");

  const fieldErrors = state.fieldErrors ?? {};

  return (
    <div className="space-y-6">
      <form
        action={formAction}
        className="card-surface space-y-4 p-5 sm:p-6"
        noValidate
      >
        {state.status === "error" && state.message ? (
          <div
            role="alert"
            className="rounded-lg border border-danger/25 bg-danger/5 px-4 py-3 text-sm font-medium text-danger"
          >
            {state.message}
          </div>
        ) : null}

        <Input
          label="رقم الطلب"
          name="orderNumber"
          dir="ltr"
          className="text-left font-mono"
          value={orderNumber}
          onChange={(e) => setOrderNumber(e.target.value)}
          error={fieldErrors.orderNumber}
          placeholder="BT-100001"
          autoComplete="off"
          required
        />

        <Input
          label="رقم الموبايل المستخدم في الطلب"
          name="phone"
          dir="ltr"
          className="text-left"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          error={fieldErrors.phone}
          placeholder="01xxxxxxxxx"
          inputMode="numeric"
          autoComplete="tel"
          required
        />

        <Button type="submit" className="w-full" size="lg" loading={isPending}>
          <PackageSearch className="size-4.5" aria-hidden />
          تتبع الطلب
        </Button>

        <p className="text-center text-xs leading-6 text-muted">
          رقم الطلب تجده في صفحة تأكيد الطلب بعد الشراء — مثال: BT-100001 (الطلبات القديمة تبدأ بـ BS-)
        </p>
      </form>

      {state.status === "success" && state.order ? (
        <TrackResult order={state.order} />
      ) : null}
    </div>
  );
}

function TrackResult({ order }: { order: TrackedOrder }) {
  const isCancelled = order.status === "cancelled";
  const currentStep = TIMELINE.findIndex((s) => s.id === order.status);

  return (
    <section
      className="card-surface space-y-6 p-5 sm:p-6"
      aria-label="نتيجة تتبع الطلب"
    >
      {/* Order header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
        <div>
          <p className="text-xs font-semibold text-muted">رقم الطلب</p>
          <p className="mt-1 font-mono text-xl font-bold tracking-wide text-brand-ink">
            {order.orderNumber}
          </p>
        </div>
        <div className="text-start">
          <p className="text-xs font-semibold text-muted">تاريخ الطلب</p>
          <p className="mt-1 text-sm font-semibold">
            {order.createdAt ? formatDateTime(order.createdAt) : "—"}
          </p>
        </div>
      </div>

      {/* Status */}
      {isCancelled ? (
        <div
          role="status"
          className="flex items-center gap-3 rounded-lg border border-danger/25 bg-danger/5 px-4 py-3.5 text-sm font-semibold text-danger"
        >
          <CircleX className="size-5 shrink-0" aria-hidden />
          تم إلغاء هذا الطلب — لو أن لم تطلب ذلك، تواصل معنا وسنساعدك.
        </div>
      ) : (
        <div>
          <p className="text-sm font-bold">
            الحالة الحالية:{" "}
            <span className="text-brand-ink">
              {ORDER_STATUS_LABELS[order.status]}
            </span>
          </p>

          {/* Timeline */}
          <ol className="mt-5 grid grid-cols-5 gap-1">
            {TIMELINE.map((step, index) => {
              const done = index < currentStep;
              const current = index === currentStep;
              return (
                <li
                  key={step.id}
                  className="flex flex-col items-center gap-2 text-center"
                >
                  <span
                    className={cn(
                      "grid size-8 place-items-center rounded-full border text-xs font-bold transition-colors",
                      done && "border-brand-ink bg-brand text-ink",
                      current && "border-brand-ink bg-brand-soft text-brand-ink",
                      !done && !current && "border-line bg-surface text-muted"
                    )}
                  >
                    {done ? (
                      <Check className="size-4" aria-hidden />
                    ) : (
                      index + 1
                    )}
                  </span>
                  <span
                    className={cn(
                      "text-[11px] leading-4 sm:text-xs",
                      current ? "font-bold text-brand-ink" : "text-muted"
                    )}
                  >
                    {step.label}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      {/* Detailed Safka shipment status (pushed by orderHook) */}
      {order.safkaStatusAr || order.safkaStatus ? (
        <div className="rounded-lg border border-info/25 bg-info/5 px-4 py-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-ink">
              حالة الشحنة:{" "}
              <span className="text-info">
                {order.safkaStatusAr || order.safkaStatus}
              </span>
            </span>
            {order.safkaStatusUpdatedAt ? (
              <span className="text-[11px] text-muted">
                {formatDateTime(order.safkaStatusUpdatedAt)}
              </span>
            ) : null}
          </div>
          {order.safkaRejectionReason &&
          (order.safkaRejectionReason.label_ar ||
            order.safkaRejectionReason.note) ? (
            <p className="mt-2 border-t border-info/15 pt-2 text-xs leading-6 text-danger">
              {order.safkaRejectionReason.type === "return"
                ? "سبب الاسترجاع"
                : "سبب الإلغاء"}
              :{" "}
              {order.safkaRejectionReason.label_ar ||
                order.safkaRejectionReason.key}
              {order.safkaRejectionReason.note
                ? ` — ${order.safkaRejectionReason.note}`
                : ""}
            </p>
          ) : null}
        </div>
      ) : null}

      {/* Items */}
      <div>
        <h3 className="text-sm font-bold">محتويات الطلب</h3>
        <ul className="mt-3 divide-y divide-line/70 rounded-lg border border-line">
          {order.items.map((item, index) => (
            <li
              key={index}
              className="flex items-center justify-between gap-3 px-4 py-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{item.name}</p>
                <p className="mt-0.5 text-xs text-muted">
                  {[
                    item.size ? `مقاس ${item.size}` : null,
                    item.color ?? null,
                    `${item.quantity} × ${formatPrice(item.unitPrice)}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <p className="shrink-0 text-sm font-bold">
                {formatPrice(item.subtotal)}
              </p>
            </li>
          ))}
        </ul>
      </div>

      {/* Totals */}
      <div className="space-y-2 rounded-lg bg-surface px-4 py-3.5 text-sm">
        <div className="flex items-center justify-between text-muted">
          <span>الإجمالي الفرعي</span>
          <span>{formatPrice(order.subtotal)}</span>
        </div>
        <div className="flex items-center justify-between border-t border-line pt-2 font-bold">
          <span>الإجمالي</span>
          <span className="text-brand-ink">{formatPrice(order.total)}</span>
        </div>
        <p className="pt-1 text-xs text-muted">الدفع عند الاستلام</p>
      </div>
    </section>
  );
}
