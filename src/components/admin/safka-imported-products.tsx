"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Pencil, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import { importSafkaProductAction } from "@/actions/admin/safka";
import { formatDateTime } from "@/lib/format";

export type SafkaImportedRow = {
  productId: string;
  safkaProductId: string;
  name: string;
  slug: string;
  price: number | null;
  isActive: boolean;
  barcode: string | null;
  syncedAt: string;
  variantCount: number;
};

export function SafkaImportedProducts({
  rows,
}: {
  rows: SafkaImportedRow[];
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [, startTransition] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);

  async function handleRefresh(row: SafkaImportedRow) {
    setBusyId(row.productId);
    const res = await importSafkaProductAction(row.safkaProductId, {
      pricingMode: "suggested",
    });
    setBusyId(null);
    if (!res.ok) {
      toast({ variant: "error", title: res.error });
      return;
    }
    toast({ variant: "success", title: res.message });
    startTransition(() => router.refresh());
  }

  return (
    <section className="card-surface overflow-hidden">
      <div className="border-b border-line px-5 py-4 sm:px-6">
        <h2 className="font-bold">المنتجات المرتبطة بصفقة ({rows.length})</h2>
        <p className="mt-1 text-xs leading-6 text-muted">
          كل منتج مستورد مربوط بكود صفقة. التحديث اليدوي بيسحب البيانات الحالية
          من صفقة (بما فيها السعر المقترح والـ variants).
        </p>
      </div>

      {rows.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-muted sm:px-6">
          لسه مفيش منتجات مستوردة من صفقة.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="border-b border-line bg-surface/60">
              <tr>
                <th className="table-th">المنتج</th>
                <th className="table-th">كود صفقة</th>
                <th className="table-th">الخيارات</th>
                <th className="table-th">آخر مزامنة</th>
                <th className="table-th text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/70">
              {rows.map((row) => {
                const busy = busyId === row.productId;
                return (
                  <tr key={row.productId}>
                    <td className="table-td">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/products/${row.slug}`}
                          target="_blank"
                          className="font-semibold text-brand-ink hover:underline"
                        >
                          {row.name}
                        </Link>
                        {row.isActive ? (
                          <Badge variant="success">نشط</Badge>
                        ) : (
                          <Badge variant="neutral">غير نشط</Badge>
                        )}
                      </div>
                    </td>
                    <td className="table-td">
                      <span className="font-mono text-xs" dir="ltr">
                        {row.safkaProductId}
                      </span>
                      {row.barcode ? (
                        <span className="mt-1 block text-[11px] text-muted">
                          {row.barcode}
                        </span>
                      ) : null}
                    </td>
                    <td className="table-td text-muted">
                      {row.variantCount} خيار
                    </td>
                    <td className="table-td text-xs text-muted">
                      {row.syncedAt ? formatDateTime(row.syncedAt) : "—"}
                    </td>
                    <td className="table-td">
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        <Link
                          href={`/admin/products/${row.productId}/edit`}
                          className="inline-flex items-center gap-1 text-xs font-bold text-brand-ink hover:opacity-75"
                        >
                          <Pencil className="size-3.5" aria-hidden />
                          تعديل
                        </Link>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          className="h-8"
                          loading={busy}
                          disabled={busyId !== null}
                          onClick={() => void handleRefresh(row)}
                        >
                          <RefreshCw className="size-3.5" aria-hidden />
                          تحديث من صفقة
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
