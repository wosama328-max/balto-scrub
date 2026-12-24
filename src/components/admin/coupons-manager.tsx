"use client";

import { useActionState, useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Modal, ConfirmDialog } from "@/components/ui/modal";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import {
  saveCouponAction,
  deleteCouponAction,
  toggleCouponActiveAction,
  type CouponFormState,
} from "@/actions/admin/coupons";
import { formatPrice, STORE_TIMEZONE } from "@/lib/format";
import type { ActionResult } from "@/lib/checkout-types";

export type CouponRow = {
  id: string;
  code: string;
  type: "fixed" | "percent";
  value: number;
  minSubtotal: number;
  maxUses: number | null;
  usedCount: number;
  isActive: boolean;
  expiresAt: string | null;
};

const INITIAL: CouponFormState = { status: "idle" };

export function CouponsManager({ coupons }: { coupons: CouponRow[] }) {
  const router = useRouter();
  const { toast } = useToast();
  const [addOpen, setAddOpen] = useState(false);
  const [deleting, setDeleting] = useState<CouponRow | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  async function run(action: () => Promise<ActionResult>, okTitle: string) {
    const result = await action();
    if (result.ok) {
      toast({ variant: "success", title: okTitle });
      router.refresh();
    } else {
      toast({ variant: "error", title: result.error });
    }
  }

  return (
    <>
      <div className="flex justify-end">
        <Button onClick={() => setAddOpen(true)}>إضافة كوبون</Button>
      </div>

      {coupons.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line bg-white px-6 py-14 text-center">
          <p className="font-bold">لا توجد كوبونات بعد</p>
          <p className="mt-2 text-sm leading-7 text-muted">
            أنشئ أول كود خصم ليستخدمه العملاء في صفحة إتمام الطلب.
          </p>
        </div>
      ) : (
        <div className="card-surface overflow-hidden">
          <ul className="divide-y divide-line/70">
            {coupons.map((coupon) => (
              <li
                key={coupon.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5"
              >
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-semibold text-ink">
                    <code
                      className="rounded bg-surface px-2 py-0.5 font-mono text-sm"
                      dir="ltr"
                    >
                      {coupon.code}
                    </code>
                    {coupon.isActive ? (
                      <Badge variant="success">مفعّل</Badge>
                    ) : (
                      <Badge variant="neutral">موقوف</Badge>
                    )}
                    {coupon.expiresAt && new Date(coupon.expiresAt) < new Date() ? (
                      <Badge variant="neutral">منتهي</Badge>
                    ) : null}
                  </p>
                  <p className="mt-1 text-xs leading-6 text-muted">
                    {coupon.type === "percent"
                      ? `خصم ${coupon.value}%`
                      : `خصم ${formatPrice(coupon.value)}`}
                    {coupon.minSubtotal > 0
                      ? ` · للسلات فوق ${formatPrice(coupon.minSubtotal)}`
                      : ""}
                    {` · استُخدم ${coupon.usedCount} مرة`}
                    {coupon.maxUses !== null ? ` من ${coupon.maxUses}` : ""}
                    {coupon.expiresAt
                      ? ` · ينتهي ${new Date(coupon.expiresAt).toLocaleDateString("ar-EG", { timeZone: STORE_TIMEZONE })}`
                      : ""}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    className="h-9"
                    onClick={() =>
                      void run(
                        () =>
                          toggleCouponActiveAction(coupon.id, !coupon.isActive),
                        coupon.isActive ? "تم إيقاف الكوبون" : "تم تفعيل الكوبون"
                      )
                    }
                  >
                    {coupon.isActive ? "إيقاف" : "تفعيل"}
                  </Button>
                  <Button
                    variant="danger"
                    className="h-9"
                    onClick={() => setDeleting(coupon)}
                  >
                    <Trash2 className="size-4" aria-hidden />
                    حذف
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <AddCouponModal open={addOpen} onClose={() => setAddOpen(false)} />

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        loading={deleteLoading}
        title="حذف الكوبون؟"
        description={
          deleting ? `سيتم حذف الكود ${deleting.code} نهائيًا.` : ""
        }
        confirmLabel="حذف نهائي"
        onConfirm={async () => {
          if (!deleting) return;
          setDeleteLoading(true);
          const result = await deleteCouponAction(deleting.id);
          setDeleteLoading(false);
          if (result.ok) {
            toast({ variant: "success", title: "تم حذف الكوبون" });
            setDeleting(null);
            router.refresh();
          } else {
            toast({ variant: "error", title: result.error });
          }
        }}
      />
    </>
  );
}

function AddCouponModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [state, formAction, isPending] = useActionState(saveCouponAction, INITIAL);
  const [type, setType] = useState<"fixed" | "percent">("fixed");

  useEffect(() => {
    if (state.status === "success") {
      onClose();
      router.refresh();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status]);

  return (
    <Modal open={open} onClose={onClose} title="إضافة كوبون خصم">
      <form action={formAction} className="space-y-4" noValidate>
        {state.status === "error" && state.message ? (
          <p
            role="alert"
            className="rounded-lg border border-danger/25 bg-danger/5 px-4 py-3 text-sm font-medium text-danger"
          >
            {state.message}
          </p>
        ) : null}

        <Input
          label="الكود"
          name="code"
          dir="ltr"
          className="text-left uppercase"
          required
          placeholder="SAVE50"
          error={state.fieldErrors?.code}
          hint="حروف إنجليزية وأرقام — سيُحفظ بحروف كبيرة"
        />

        <Select
          label="نوع الخصم"
          name="type"
          value={type}
          onChange={(e) => setType(e.target.value as "fixed" | "percent")}
          options={[
            { value: "fixed", label: "مبلغ ثابت (ج.م)" },
            { value: "percent", label: "نسبة مئوية (%)" },
          ]}
        />

        <Input
          label={type === "percent" ? "نسبة الخصم (1-100)" : "قيمة الخصم (ج.م)"}
          name="value"
          type="number"
          dir="ltr"
          className="text-left"
          required
          min={type === "percent" ? 1 : 0.5}
          max={type === "percent" ? 100 : undefined}
          step="any"
          error={state.fieldErrors?.value}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="أقل قيمة سلة (اختياري)"
            name="minSubtotal"
            type="number"
            dir="ltr"
            className="text-left"
            min={0}
            step="any"
            error={state.fieldErrors?.minSubtotal}
          />
          <Input
            label="أقصى عدد استخدامات (اختياري)"
            name="maxUses"
            type="number"
            dir="ltr"
            className="text-left"
            min={1}
            error={state.fieldErrors?.maxUses}
          />
        </div>

        <Input
          label="تاريخ الانتهاء (اختياري)"
          name="expiresAt"
          type="date"
          dir="ltr"
          className="text-left"
          error={state.fieldErrors?.expiresAt}
        />

        <div className="flex gap-3 pt-2">
          <Button type="submit" className="flex-1" loading={isPending}>
            إضافة الكوبون
          </Button>
          <Button
            type="button"
            variant="secondary"
            className="flex-1"
            onClick={onClose}
          >
            إلغاء
          </Button>
        </div>
      </form>
    </Modal>
  );
}
