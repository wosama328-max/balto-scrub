"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Link2, Save, Unlink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import { linkSafkaOrderAction } from "@/actions/admin/safka";
import { formatDateTime } from "@/lib/format";
import type { SafkaRejectionReasonInfo } from "@/lib/db/types";

export function SafkaOrderLink({
  orderId,
  initialSerial,
  safkaStatus,
  safkaStatusAr,
  safkaStatusUpdatedAt,
  rejectionReason,
}: {
  orderId: string;
  initialSerial: string | null;
  safkaStatus: string | null;
  safkaStatusAr: string | null;
  safkaStatusUpdatedAt: string | null;
  rejectionReason: SafkaRejectionReasonInfo | null;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [, startTransition] = useTransition();
  const [serial, setSerial] = useState(initialSerial ?? "");
  const [busy, setBusy] = useState<"save" | "clear" | null>(null);

  async function run(nextSerial: string) {
    setBusy(nextSerial.trim() ? "save" : "clear");
    const res = await linkSafkaOrderAction(orderId, nextSerial);
    setBusy(null);
    if (res.ok) {
      toast({ variant: "success", title: res.message ?? "تم الحفظ" });
      startTransition(() => router.refresh());
    } else {
      toast({ variant: "error", title: res.error });
    }
  }

  const savedSerial = initialSerial ?? "";
  const dirty = serial.trim() !== savedSerial.trim();

  return (
    <div className="space-y-4">
      {safkaStatus || safkaStatusAr ? (
        <div className="rounded-xl border border-line bg-surface/60 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-muted">
              آخر حالة من صفقة
            </span>
            <Badge variant="info">
              {safkaStatusAr || safkaStatus}
            </Badge>
          </div>
          {safkaStatus ? (
            <p className="mt-1.5 font-mono text-[11px] text-muted" dir="ltr">
              {safkaStatus}
            </p>
          ) : null}
          {safkaStatusUpdatedAt ? (
            <p className="mt-1 text-[11px] text-muted">
              آخر تحديث: {formatDateTime(safkaStatusUpdatedAt)}
            </p>
          ) : null}
          {rejectionReason &&
          (rejectionReason.label_ar || rejectionReason.note) ? (
            <div className="mt-2.5 rounded-lg border border-danger/20 bg-danger/5 px-3 py-2 text-xs leading-6 text-danger">
              <p className="font-bold">
                {rejectionReason.type === "return"
                  ? "سبب الاسترجاع"
                  : "سبب الإلغاء"}
                : {rejectionReason.label_ar || rejectionReason.key}
              </p>
              {rejectionReason.note ? (
                <p className="mt-0.5 text-danger/90">{rejectionReason.note}</p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="space-y-2">
        <Input
          label="رقم طلب صفقة (serial_number)"
          name="safkaSerialNumber"
          dir="ltr"
          value={serial}
          onChange={(e) => setSerial(e.target.value)}
          placeholder="sk-..."
          autoComplete="off"
          className="text-left font-mono"
          hint="انسخ رقم الطلب من موقع صفقة بعد إدخاله يدويًا؛ حالة الطلب هتتحدث تلقائيًا من orderHook."
        />
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            onClick={() => void run(serial)}
            loading={busy === "save"}
            disabled={busy !== null || !serial.trim() || !dirty}
          >
            <Save className="size-4" aria-hidden />
            حفظ الربط
          </Button>
          {savedSerial ? (
            <Button
              type="button"
              variant="outline-danger"
              size="sm"
              loading={busy === "clear"}
              disabled={busy !== null}
              onClick={() => {
                setSerial("");
                void run("");
              }}
            >
              <Unlink className="size-4" aria-hidden />
              إلغاء الربط
            </Button>
          ) : null}
          <a
            href="https://aff.safka-eg.com"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center gap-1.5 px-2 text-xs font-semibold text-brand-ink hover:underline"
          >
            <ExternalLink className="size-3.5" aria-hidden />
            فتح صفقة
          </a>
        </div>
      </div>

      <p className="flex items-start gap-1.5 text-[11px] leading-5 text-muted">
        <Link2 className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        حفظ الرقم لوحده كفاية لمطابقة الويبهوك — مش لازم تدخل رقم صفقة الداخلي.
      </p>
    </div>
  );
}
