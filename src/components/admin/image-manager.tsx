"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, Loader2, Trash2 } from "lucide-react";
import {
  deleteProductImageAction,
  moveProductImageAction,
} from "@/actions/admin/products";
import { ConfirmDialog } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import type { ProductImageInfo } from "@/lib/db/types";

/**
 * Existing product images with delete + reorder.
 * New uploads are handled by the surrounding ProductForm.
 */
export function ImageManager({ images }: { images: ProductImageInfo[] }) {
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function handleMove(imageId: string, direction: "up" | "down") {
    setBusyId(imageId);
    const result = await moveProductImageAction(imageId, direction);
    setBusyId(null);
    if (result.ok) {
      startTransition(() => {
        router.refresh();
      });
    } else {
      toast({ variant: "error", title: result.error });
    }
  }

  async function handleDelete() {
    if (!confirmId) return;
    setDeleting(true);
    const result = await deleteProductImageAction(confirmId);
    setDeleting(false);
    setConfirmId(null);
    if (result.ok) {
      toast({ variant: "success", title: "تم حذف الصورة" });
      startTransition(() => {
        router.refresh();
      });
    } else {
      toast({ variant: "error", title: result.error });
    }
  }

  if (images.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-line bg-surface px-4 py-6 text-center text-xs leading-6 text-muted">
        لا توجد صور بعد — أضف صور المنتج من الأسفل.
      </p>
    );
  }

  return (
    <>
      <ul className="flex flex-wrap gap-3">
        {images.map((image, index) => {
          const busy = isPending || busyId === image.id;
          return (
            <li
              key={image.id}
              className={cn(
                "group relative aspect-[4/5] w-24 overflow-hidden rounded-lg border",
                index === 0 ? "border-brand-ink" : "border-line"
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={image.url}
                alt={image.alt ?? "صورة منتج"}
                className="size-full object-cover"
              />

              {index === 0 ? (
                <span className="absolute start-1 top-1 rounded-md bg-brand px-1.5 py-0.5 text-[10px] font-bold text-ink">
                  رئيسية
                </span>
              ) : null}

              {busy ? (
                <div className="absolute inset-0 grid place-items-center bg-white/80">
                  <Loader2 className="size-5 animate-spin text-brand-ink" aria-hidden />
                </div>
              ) : (
                <div className="absolute inset-x-1 bottom-1 flex items-center justify-center gap-1">
                  <button
                    type="button"
                    onClick={() => void handleMove(image.id, "up")}
                    disabled={index === 0}
                    className="grid size-7 cursor-pointer place-items-center rounded-md border border-line bg-white/95 text-ink transition-colors hover:text-brand-ink disabled:opacity-30"
                    aria-label="تحريك الصورة للأمام"
                  >
                    <ChevronRight className="size-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmId(image.id)}
                    className="grid size-7 cursor-pointer place-items-center rounded-md border border-line bg-white/95 text-danger transition-colors hover:bg-danger/10"
                    aria-label="حذف الصورة"
                  >
                    <Trash2 className="size-3.5" aria-hidden />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleMove(image.id, "down")}
                    disabled={index === images.length - 1}
                    className="grid size-7 cursor-pointer place-items-center rounded-md border border-line bg-white/95 text-ink transition-colors hover:text-brand-ink disabled:opacity-30"
                    aria-label="تحريك الصورة للخلف"
                  >
                    <ChevronRight className="size-4 rotate-180" aria-hidden />
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <ConfirmDialog
        open={confirmId !== null}
        onClose={() => setConfirmId(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title="حذف الصورة؟"
        description="سيتم حذف الصورة نهائيًا من المنتج ومن التخزين."
        confirmLabel="حذف"
      />
    </>
  );
}
