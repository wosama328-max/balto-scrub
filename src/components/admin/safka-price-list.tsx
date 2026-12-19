"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Truck,
  Wand2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import {
  applySafkaShippingFeesAction,
  syncSafkaPriceListAction,
} from "@/actions/admin/safka";
import type { SafkaPriceListItem } from "@/lib/safka/client";
import { buildGovernorateFeesFromPriceList } from "@/lib/safka/price-list";
import { formatDateTime, formatPrice } from "@/lib/format";

export function SafkaPriceList({
  priceList,
  syncedAt,
}: {
  priceList: SafkaPriceListItem[];
  syncedAt: string | null;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [, startTransition] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmApply, setConfirmApply] = useState(false);

  const preview = buildGovernorateFeesFromPriceList(priceList);
  const matched = preview.matched.sort((a, b) => a.store.localeCompare(b.store, "ar"));

  function refresh() {
    startTransition(() => router.refresh());
  }

  async function handleSync() {
    setBusy("sync");
    const res = await syncSafkaPriceListAction();
    setBusy(null);
    if (res.ok) {
      toast({ variant: "success", title: res.message });
      refresh();
    } else {
      toast({ variant: "error", title: res.error });
    }
  }

  async function handleApply() {
    setBusy("apply");
    const res = await applySafkaShippingFeesAction();
    setBusy(null);
    setConfirmApply(false);
    if (res.ok) {
      toast({ variant: "success", title: res.message });
      refresh();
    } else {
      toast({ variant: "error", title: res.error });
    }
  }

  return (
    <section className="card-surface overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-ink">
            <Truck className="size-5" aria-hidden />
          </span>
          <div>
            <h2 className="font-bold">قائمة أسعار الشحن من صفقة</h2>
            <p className="mt-1 text-xs leading-6 text-muted">
              اسحب أسعار المحافظات من <span dir="ltr">/price-list</span> وطابقها
              مع محافظات المتجر، وبعدها طبقها كأسعار شحن في الإعدادات.
            </p>
            {syncedAt ? (
              <p className="mt-1 text-[11px] text-muted">
                آخر تحديث: {formatDateTime(syncedAt)}
              </p>
            ) : null}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void handleSync()}
            loading={busy === "sync"}
            disabled={busy !== null}
          >
            <RefreshCw className="size-4" aria-hidden />
            تحديث قائمة الأسعار
          </Button>
          {priceList.length > 0 ? (
            <Button
              type="button"
              size="sm"
              onClick={() => setConfirmApply(true)}
              loading={busy === "apply"}
              disabled={busy !== null || matched.length === 0}
            >
              <Wand2 className="size-4" aria-hidden />
              تطبيق على أسعار الشحن
            </Button>
          ) : null}
        </div>
      </div>

      <div className="space-y-4 p-5 sm:p-6">
        {priceList.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-sm leading-7 text-muted">
            لسه مفيش قائمة أسعار محفوظة — اضغط «تحديث قائمة الأسعار» بعد حفظ
            مفتاح API.
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge variant="success">
                <CheckCircle2 className="size-3.5" aria-hidden />
                {matched.length} محافظة مطابقة
              </Badge>
              {preview.unmatched.length > 0 ? (
                <Badge variant="warning">
                  <AlertTriangle className="size-3.5" aria-hidden />
                  {preview.unmatched.length} غير مطابقة
                </Badge>
              ) : null}
              <span className="text-muted">
                إجمالي عناصر قائمة الأسعار: {priceList.length}
              </span>
            </div>

            {matched.length > 0 ? (
              <div className="overflow-x-auto rounded-xl border border-line">
                <table className="w-full">
                  <thead className="border-b border-line bg-surface/60">
                    <tr>
                      <th className="table-th">المحافظة في المتجر</th>
                      <th className="table-th">اسمها في صفقة</th>
                      <th className="table-th">سعر الشحن</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/70">
                    {matched.map((row) => (
                      <tr key={row.store}>
                        <td className="table-td font-medium">{row.store}</td>
                        <td className="table-td text-muted">{row.safka}</td>
                        <td className="table-td font-bold tabular-nums text-brand-ink">
                          {formatPrice(row.price)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}

            {preview.unmatched.length > 0 ? (
              <div className="rounded-xl border border-warning/30 bg-warning/5 p-4">
                <p className="text-xs font-bold text-warning">
                  محافظات في صفقة لم يتم مطابقتها مع محافظات المتجر:
                </p>
                <ul className="mt-2 flex flex-wrap gap-2 text-xs text-ink/80">
                  {preview.unmatched.map((row) => (
                    <li
                      key={`${row.safka}-${row.price}`}
                      className="rounded-lg border border-line bg-white px-2.5 py-1"
                    >
                      {row.safka} — {formatPrice(row.price)}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </>
        )}
      </div>

      <ConfirmDialog
        open={confirmApply}
        onClose={() => setConfirmApply(false)}
        onConfirm={() => void handleApply()}
        title="تطبيق أسعار شحن صفقة؟"
        description={`هيتم تغيير إعدادات الشحن إلى «أسعار حسب المحافظة» وتحديث ${matched.length} محافظة بالأسعار الجديدة. تقدر تعدّلها في أي وقت من صفحة الإعدادات.`}
        confirmLabel="تطبيق الأسعار"
        destructive={false}
        loading={busy === "apply"}
      />
    </section>
  );
}
