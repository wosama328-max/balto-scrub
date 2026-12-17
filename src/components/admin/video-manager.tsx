"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, Film, Loader2, Trash2, Upload } from "lucide-react";
import {
  addProductVideoAction,
  deleteProductVideoAction,
  moveProductVideoAction,
  prepareProductVideoUploadAction,
} from "@/actions/admin/products";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { STORAGE_BUCKET } from "@/lib/constants";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";
import {
  ACCEPTED_VIDEO_TYPES,
  MAX_PRODUCT_VIDEOS,
  MAX_VIDEO_SIZE_BYTES,
  MAX_VIDEO_TITLE_LENGTH,
} from "@/lib/validation/product";
import type { ProductVideoInfo } from "@/lib/db/types";

const MAX_VIDEO_SIZE_MB = Math.round(MAX_VIDEO_SIZE_BYTES / (1024 * 1024));

/**
 * Admin product videos: upload (direct to Storage via signed URL),
 * reorder, preview and delete.
 */
export function VideoManager({
  productId,
  videos,
}: {
  productId: string;
  videos: ProductVideoInfo[];
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();
  const [uploading, setUploading] = useState(false);
  const [title, setTitle] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const atLimit = videos.length >= MAX_PRODUCT_VIDEOS;

  async function handleFileSelected(
    event: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = event.target.files?.[0];
    // Reset so choosing the same file again still fires onChange.
    event.target.value = "";
    if (!file) return;

    if (!(ACCEPTED_VIDEO_TYPES as readonly string[]).includes(file.type)) {
      toast({
        variant: "error",
        title: "صيغة الفيديو غير مدعومة",
        description: "المسموح: MP4 أو WebM فقط",
      });
      return;
    }
    if (file.size === 0) {
      toast({ variant: "error", title: "ملف الفيديو فارغ" });
      return;
    }
    if (file.size > MAX_VIDEO_SIZE_BYTES) {
      toast({
        variant: "error",
        title: "حجم الفيديو كبير جدًا",
        description: `الحد الأقصى ${MAX_VIDEO_SIZE_MB}MB للفيديو`,
      });
      return;
    }
    if (atLimit) {
      toast({
        variant: "error",
        title: `الحد الأقصى ${MAX_PRODUCT_VIDEOS} فيديوهات لكل منتج`,
      });
      return;
    }

    setUploading(true);
    try {
      // 1) Ask the server (admin-only) for a signed direct upload URL.
      const prepared = await prepareProductVideoUploadAction(
        productId,
        file.type
      );
      if (!prepared.ok) {
        toast({ variant: "error", title: prepared.error });
        return;
      }

      // 2) Upload the file straight to Supabase Storage (no Next.js
      //    server-action body limit, works for larger videos).
      const supabase = getSupabaseBrowserClient();
      const { error: uploadError } = await supabase.storage
        .from(STORAGE_BUCKET)
        .uploadToSignedUrl(prepared.path, prepared.token, file, {
          contentType: file.type,
        });
      if (uploadError) {
        console.error("[videos] upload failed:", uploadError.message);
        toast({
          variant: "error",
          title: "تعذر رفع الفيديو — تحقق من الاتصال وحاول مرة أخرى",
        });
        return;
      }

      // 3) Register the uploaded file on the product.
      const saved = await addProductVideoAction({
        productId,
        storagePath: prepared.path,
        title: title.trim() || file.name.replace(/\.[^.]+$/, ""),
      });
      if (!saved.ok) {
        toast({ variant: "error", title: saved.error });
        return;
      }

      setTitle("");
      toast({ variant: "success", title: "تم رفع الفيديو بنجاح" });
      startTransition(() => router.refresh());
    } catch (error) {
      console.error("[videos] unexpected upload error:", error);
      toast({
        variant: "error",
        title: "حدث خطأ غير متوقع أثناء رفع الفيديو",
      });
    } finally {
      setUploading(false);
    }
  }

  async function handleMove(videoId: string, direction: "up" | "down") {
    setBusyId(videoId);
    const result = await moveProductVideoAction(videoId, direction);
    setBusyId(null);
    if (result.ok) {
      startTransition(() => router.refresh());
    } else {
      toast({ variant: "error", title: result.error });
    }
  }

  async function handleDelete() {
    if (!confirmId) return;
    setDeleting(true);
    const result = await deleteProductVideoAction(confirmId);
    setDeleting(false);
    setConfirmId(null);
    if (result.ok) {
      toast({ variant: "success", title: "تم حذف الفيديو" });
      startTransition(() => router.refresh());
    } else {
      toast({ variant: "error", title: result.error });
    }
  }

  return (
    <div className="space-y-4">
      {/* Upload controls */}
      <div className="space-y-3 rounded-xl border border-dashed border-line bg-surface px-4 py-4">
        <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <Input
            id="product-video-title"
            label="عنوان الفيديو (اختياري)"
            name="videoTitle"
            value={title}
            maxLength={MAX_VIDEO_TITLE_LENGTH}
            disabled={uploading || atLimit}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="مثال: استعراض المنتج"
          />
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPTED_VIDEO_TYPES.join(",")}
            className="hidden"
            onChange={(e) => void handleFileSelected(e)}
          />
          <Button
            type="button"
            variant="secondary"
            className="h-11"
            loading={uploading}
            disabled={uploading || atLimit || isPending}
            onClick={() => fileInputRef.current?.click()}
          >
            {uploading ? null : <Upload aria-hidden />}
            {uploading ? "جارٍ رفع الفيديو..." : "إضافة فيديو"}
          </Button>
        </div>
        <p className="flex items-center gap-1.5 text-xs leading-6 text-muted">
          <Film className="size-4 shrink-0 text-brand-ink" aria-hidden />
          MP4 أو WebM — بحد أقصى {MAX_VIDEO_SIZE_MB}MB للفيديو، وحتى{" "}
          {MAX_PRODUCT_VIDEOS} فيديوهات للمنتج ({videos.length}/
          {MAX_PRODUCT_VIDEOS})
        </p>
        {atLimit ? (
          <p className="text-xs font-medium text-muted">
            وصلت للحد الأقصى — احذف فيديو لإضافة آخر.
          </p>
        ) : null}
      </div>

      {/* Existing videos */}
      {videos.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line bg-surface px-4 py-5 text-center text-xs leading-6 text-muted">
          لا توجد فيديوهات بعد — أضف فيديو ليظهر في معرض المنتج.
        </p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {videos.map((video, index) => {
            const busy = busyId === video.id || isPending;
            return (
              <li
                key={video.id}
                className="overflow-hidden rounded-xl border border-line bg-white"
              >
                <div className="relative aspect-video bg-black">
                  <video
                    src={video.url}
                    controls
                    playsInline
                    preload="metadata"
                    aria-label={video.title ?? `فيديو ${index + 1}`}
                    className="size-full object-contain"
                  />
                  {busy ? (
                    <div className="absolute inset-0 grid place-items-center bg-black/50">
                      <Loader2
                        className="size-6 animate-spin text-white"
                        aria-hidden
                      />
                    </div>
                  ) : null}
                </div>
                <div className="flex items-center justify-between gap-2 p-2.5">
                  <p
                    className="min-w-0 flex-1 truncate text-xs font-semibold text-ink"
                    title={video.title ?? undefined}
                  >
                    {video.title || `فيديو ${index + 1}`}
                  </p>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void handleMove(video.id, "up")}
                      disabled={busy || index === 0}
                      className="grid size-7 cursor-pointer place-items-center rounded-md border border-line bg-white text-ink transition-colors hover:text-brand-ink disabled:opacity-30"
                      aria-label="تحريك الفيديو للأمام"
                    >
                      <ChevronRight className="size-4" aria-hidden />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmId(video.id)}
                      disabled={busy}
                      className="grid size-7 cursor-pointer place-items-center rounded-md border border-line bg-white text-danger transition-colors hover:bg-danger/10 disabled:opacity-30"
                      aria-label="حذف الفيديو"
                    >
                      <Trash2 className="size-3.5" aria-hidden />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleMove(video.id, "down")}
                      disabled={busy || index === videos.length - 1}
                      className={cn(
                        "grid size-7 cursor-pointer place-items-center rounded-md border border-line bg-white text-ink transition-colors hover:text-brand-ink disabled:opacity-30"
                      )}
                      aria-label="تحريك الفيديو للخلف"
                    >
                      <ChevronRight
                        className="size-4 rotate-180"
                        aria-hidden
                      />
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDialog
        open={confirmId !== null}
        onClose={() => setConfirmId(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title="حذف الفيديو؟"
        description="سيتم حذف الفيديو نهائيًا من المنتج ومن التخزين."
        confirmLabel="حذف"
      />
    </div>
  );
}
