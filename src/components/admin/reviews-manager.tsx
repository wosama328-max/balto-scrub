"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { Stars } from "@/components/products/stars";
import {
  approveReviewAction,
  deleteReviewAction,
} from "@/actions/admin/reviews";
import { STORE_TIMEZONE } from "@/lib/format";

export type AdminReviewRow = {
  id: string;
  productName: string;
  productSlug: string;
  name: string;
  rating: number;
  comment: string;
  isApproved: boolean;
  createdAt: string;
};

export function ReviewsManager({ reviews }: { reviews: AdminReviewRow[] }) {
  const router = useRouter();
  const { toast } = useToast();
  const [, startTransition] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<AdminReviewRow | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  async function run(action: () => Promise<{ ok: boolean; error?: string }>, okTitle: string) {
    const result = await action();
    if (result.ok) {
      toast({ variant: "success", title: okTitle });
      startTransition(() => router.refresh());
    } else {
      toast({ variant: "error", title: result.error ?? "حدث خطأ" });
    }
  }

  if (reviews.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-line bg-white px-6 py-14 text-center">
        <p className="font-bold">لا توجد مراجعات</p>
        <p className="mt-2 text-sm leading-7 text-muted">
          تقييمات العملاء ستظهر هنا للموافقة عليها قبل نشرها في صفحة المنتج.
        </p>
      </div>
    );
  }

  return (
    <>
      <ul className="space-y-3">
        {reviews.map((review) => {
          const busy = busyId === review.id;
          return (
            <li key={review.id} className="card-surface p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-ink">{review.name}</span>
                  <Stars rating={review.rating} />
                  {review.isApproved ? (
                    <Badge variant="success">منشورة</Badge>
                  ) : (
                    <Badge variant="warning">بانتظار المراجعة</Badge>
                  )}
                </div>
                <p className="text-xs text-muted">
                  {new Date(review.createdAt).toLocaleDateString("ar-EG", {
                    timeZone: STORE_TIMEZONE,
                  })}
                </p>
              </div>

              <p className="mt-2 text-sm leading-7 text-muted">{review.comment}</p>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                <Link
                  href={`/products/${review.productSlug}`}
                  target="_blank"
                  className="text-xs font-semibold text-brand-ink hover:opacity-75"
                >
                  {review.productName}
                </Link>
                <div className="flex items-center gap-2">
                  {busy ? (
                    <span className="text-xs text-muted">جارٍ...</span>
                  ) : (
                    <>
                      <Button
                        variant="secondary"
                        className="h-9"
                        onClick={() => {
                          setBusyId(review.id);
                          void run(
                            () =>
                              approveReviewAction(review.id, !review.isApproved),
                            review.isApproved ? "تم إخفاء المراجعة" : "تمت الموافقة على المراجعة"
                          ).finally(() => setBusyId(null));
                        }}
                      >
                        {review.isApproved ? (
                          <>
                            <Undo2 className="size-4" aria-hidden />
                            إخفاء
                          </>
                        ) : (
                          <>
                            <Check className="size-4" aria-hidden />
                            موافقة ونشر
                          </>
                        )}
                      </Button>
                      <Button
                        variant="danger"
                        className="h-9"
                        onClick={() => setDeleting(review)}
                      >
                        <Trash2 className="size-4" aria-hidden />
                        حذف
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        loading={deleteLoading}
        title="حذف المراجعة؟"
        description={deleting ? `مراجعة «${deleting.name}» ستُحذف نهائيًا.` : ""}
        confirmLabel="حذف نهائي"
        onConfirm={async () => {
          if (!deleting) return;
          setDeleteLoading(true);
          const result = await deleteReviewAction(deleting.id);
          setDeleteLoading(false);
          if (result.ok) {
            toast({ variant: "success", title: "تم حذف المراجعة" });
            setDeleting(null);
            startTransition(() => router.refresh());
          } else {
            toast({ variant: "error", title: result.error });
          }
        }}
      />
    </>
  );
}
