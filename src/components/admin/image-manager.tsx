"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, Loader2, Trash2 } from "lucide-react";
import {
  deleteProductImageAction,
  moveProductImageAction,
  setProductImageColorAction,
} from "@/actions/admin/products";
import { ConfirmDialog } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import type { ProductColorInfo, ProductImageInfo } from "@/lib/db/types";

/**
 * Existing product images with delete + reorder + color linking.
 * New uploads are handled by the surrounding ProductForm.
 */
export function ImageManager({
  images,
  colors,
}: {
  images: ProductImageInfo[];
  colors: ProductColorInfo[];
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [colorBusyId, setColorBusyId] = useState<string | null>(null);
  const [colorOverrides, setColorOverrides] = useState<Record<string, string>>(
    {}
  );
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

  async function handleColorChange(imageId: string, next: string) {
    setColorBusyId(imageId);
    const result = await setProductImageColorAction(imageId, next || null);
    setColorBusyId(null);
    if (result.ok) {
      setColorOverrides((prev) => ({ ...prev, [imageId]: next }));
      toast({
        variant: "success",
        title: next ? "تم ربط الصورة باللون" : "تم إلغاء ربط اللون",
      });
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
      <ul className="flex flex-wrap items-start gap-3">
        {images.map((image, index) => {
          const busy = isPending || busyId === image.id;
          const colorBusy = colorBusyId === image.id;
          const currentColor = colorOverrides[image.id] ?? image.color ?? "";
          const missingOption =
            currentColor.length > 0 &&
            !colors.some((c) => c.name.trim() === currentColor);
          return (
            <li key={image.id} className="w-28 shrink-0">
              <div
                className={cn(
                  "relative aspect-[4/5] overflow-hidden rounded-lg border",
                  index === 0 ? "border-brand-ink" : "border-line"
                )}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={image.url}
                  alt={image.alt ?? "صورة منتج"}
                  className="size-full object-contain"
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
              </div>

              <select
                value={currentColor}
                onChange={(e) =>
                  void handleColorChange(image.id, e.target.value)
                }
                disabled={busy || colorBusy}
                aria-label={`لون الصورة ${index + 1}`}
                title="ربط الصورة بلون معين — تظهر فقط عند اختيار هذا اللون"
                className="input-base mt-1.5 h-8 px-2 py-1 text-xs"
              >
                <option value="">بدون لون</option>
                {colors.map((color) => {
                  const colorName = color.name.trim();
                  return (
                    <option key={color.id} value={colorName}>
                      {colorName}
                    </option>
                  );
                })}
                {missingOption ? (
                  <option value={currentColor}>{currentColor}</option>
                ) : null}
              </select>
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
