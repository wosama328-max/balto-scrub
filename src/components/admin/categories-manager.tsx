"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  ImagePlus,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Modal, ConfirmDialog } from "@/components/ui/modal";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import {
  saveCategoryAction,
  deleteCategoryAction,
  toggleCategoryActiveAction,
  moveCategoryAction,
} from "@/actions/admin/categories";
import { compressImageFile } from "@/lib/image-resize";
import { slugify } from "@/lib/slugify";
import { cn } from "@/lib/utils";
import type { AdminCategoryInfo } from "@/lib/db/categories";
import type { CategoryFormState } from "@/lib/checkout-types";

type Row = AdminCategoryInfo & { productCount: number };

const INITIAL_FORM_STATE: CategoryFormState = { status: "idle" };

export function CategoriesManager({ categories }: { categories: Row[] }) {
  const router = useRouter();
  const { toast } = useToast();
  const [, startTransition] = useTransition();

  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  function refresh() {
    startTransition(() => {
      router.refresh();
    });
  }

  async function run(
    action: () => Promise<{ ok: boolean; error?: string }>,
    successTitle?: string
  ) {
    const result = await action();
    if (result.ok) {
      if (successTitle) toast({ variant: "success", title: successTitle });
      refresh();
    } else if (result.error) {
      toast({ variant: "error", title: result.error });
    }
  }

  return (
    <>
      <div className="flex justify-end">
        <Button onClick={() => setAddOpen(true)}>
          <Plus aria-hidden />
          إضافة تصنيف
        </Button>
      </div>

      {categories.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line bg-surface/60 px-6 py-14 text-center">
          <p className="font-bold">لا توجد تصنيفات بعد</p>
          <p className="mt-2 text-sm leading-7 text-muted">
            أضف أول تصنيف لتنظيم منتجاتك (إلكترونيات، منزل، موضة، جمال...).
          </p>
        </div>
      ) : (
        <div className="card-surface overflow-hidden">
          <ul className="divide-y divide-line/70">
            {categories.map((category, index) => {
              const busy = busyId === category.id;
              return (
                <li
                  key={category.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="grid size-7 shrink-0 place-items-center rounded-md bg-surface text-xs font-bold text-muted">
                      {index + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 font-semibold text-ink">
                        <span className="truncate">{category.name}</span>
                        {!category.isActive ? (
                          <Badge variant="neutral">مخفي</Badge>
                        ) : null}
                      </p>
                      <p
                        className="mt-0.5 truncate font-mono text-[11px] text-muted"
                        dir="ltr"
                      >
                        /products?category={category.slug}
                        <span className="mx-1.5 font-sans">·</span>
                        {category.productCount} منتجًا
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {busy ? (
                      <span className="px-2 text-xs text-muted">جارٍ...</span>
                    ) : (
                      <>
                        <IconBtn
                          title="تحريك للأعلى"
                          disabled={index === 0}
                          onClick={() => {
                            setBusyId(category.id);
                            void run(() =>
                              moveCategoryAction(category.id, "up")
                            ).finally(() => setBusyId(null));
                          }}
                        >
                          <ChevronUp className="size-4" aria-hidden />
                        </IconBtn>
                        <IconBtn
                          title="تحريك للأسفل"
                          disabled={index === categories.length - 1}
                          onClick={() => {
                            setBusyId(category.id);
                            void run(() =>
                              moveCategoryAction(category.id, "down")
                            ).finally(() => setBusyId(null));
                          }}
                        >
                          <ChevronDown className="size-4" aria-hidden />
                        </IconBtn>
                        <IconBtn
                          title={
                            category.isActive
                              ? "إخفاء التصنيف من المتجر"
                              : "إظهار التصنيف"
                          }
                          onClick={() =>
                            void run(() =>
                              toggleCategoryActiveAction(
                                category.id,
                                !category.isActive
                              )
                            )
                          }
                        >
                          {category.isActive ? (
                            <EyeOff className="size-4" aria-hidden />
                          ) : (
                            <Eye className="size-4" aria-hidden />
                          )}
                        </IconBtn>
                        <IconBtn
                          title="تعديل التصنيف"
                          onClick={() => setEditing(category)}
                        >
                          <Pencil className="size-4" aria-hidden />
                        </IconBtn>
                        <IconBtn
                          title="حذف التصنيف"
                          danger
                          onClick={() => setDeleting(category)}
                        >
                          <Trash2 className="size-4" aria-hidden />
                        </IconBtn>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <p className="text-xs leading-6 text-muted">
        حذف تصنيف لا يحذف منتجاته — المنتجات تبقى وتصبح «بدون تصنيف» حتى
        تُعيد ربطها من صفحة تعديل المنتج.
      </p>

      {/* Add / Edit modal */}
      <CategoryModal
        key={editing?.id ?? "add"}
        open={addOpen || editing !== null}
        category={editing}
        onClose={() => {
          setAddOpen(false);
          setEditing(null);
        }}
      />

      {/* Delete confirm */}
      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        loading={deleteLoading}
        title="حذف التصنيف؟"
        description={
          deleting
            ? `سيتم حذف تصنيف «${deleting.name}». المنتجات المرتبطة به (${deleting.productCount}) ستبقى بدون تصنيف.`
            : ""
        }
        confirmLabel="حذف نهائي"
        onConfirm={async () => {
          if (!deleting) return;
          setDeleteLoading(true);
          const result = await deleteCategoryAction(deleting.id);
          setDeleteLoading(false);
          if (result.ok) {
            toast({ variant: "success", title: "تم حذف التصنيف" });
            setDeleting(null);
            refresh();
          } else {
            toast({ variant: "error", title: result.error });
          }
        }}
      />
    </>
  );
}

function IconBtn({
  title,
  onClick,
  disabled,
  danger,
  children,
}: {
  title: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "grid size-9 cursor-pointer place-items-center rounded-lg border border-line bg-white transition-colors disabled:opacity-30",
        danger
          ? "text-danger hover:border-danger/40 hover:bg-danger/5"
          : "text-muted hover:border-brand-line hover:text-brand-ink"
      )}
    >
      {children}
    </button>
  );
}

function CategoryModal({
  open,
  category,
  onClose,
}: {
  open: boolean;
  category: Row | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const [state, formAction, isPending] = useActionState(
    saveCategoryAction,
    INITIAL_FORM_STATE
  );

  const [name, setName] = useState(category?.name ?? "");
  const [slug, setSlug] = useState(category?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(category !== null);
  const [description, setDescription] = useState(category?.description ?? "");

  const [imageCurrent, setImageCurrent] = useState(category?.imageUrl ?? "");
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);

  function selectImage(file: File | null) {
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImagePreview(file ? URL.createObjectURL(file) : null);
    if (!file && imageInputRef.current) imageInputRef.current.value = "";
  }

  const imageSrc = imagePreview ?? imageCurrent;

  useEffect(() => {
    if (state.status === "success") {
      onClose();
      router.refresh();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={category ? `تعديل التصنيف: ${category.name}` : "إضافة تصنيف"}
    >
      <form action={formAction} className="space-y-4" noValidate>
        <input suppressHydrationWarning type="hidden" name="id" value={category?.id ?? ""} />
        <input suppressHydrationWarning type="hidden" name="imageCurrent" value={imageCurrent} />
        <input
          suppressHydrationWarning
          type="file"
          id="categoryImageFile"
          ref={imageInputRef}
          name="imageFile"
          accept="image/jpeg,image/png,image/webp,image/avif"
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0] ?? null;
            if (!file) {
              selectImage(null);
              return;
            }
            const compressed = await compressImageFile(file);
            // Swap the compressed file into the input so the form
            // submits it (not the original, possibly 5MB+, photo).
            try {
              const dt = new DataTransfer();
              dt.items.add(compressed);
              if (imageInputRef.current) imageInputRef.current.files = dt.files;
            } catch {
              /* older browsers: the original file is submitted */
            }
            selectImage(compressed);
          }}
        />

        {state.status === "error" && state.message ? (
          <div
            role="alert"
            className="rounded-lg border border-danger/25 bg-danger/5 px-4 py-3 text-sm font-medium text-danger"
          >
            {state.message}
          </div>
        ) : null}

        <Input
          label="اسم التصنيف"
          name="name"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (!slugTouched) setSlug(slugify(e.target.value));
          }}
          error={state.fieldErrors?.name}
          required
          placeholder="مثال: الإلكترونيات"
        />

        <Input
          label="الرابط (slug)"
          name="slug"
          dir="ltr"
          className="text-left"
          value={slug}
          onChange={(e) => {
            setSlugTouched(true);
            setSlug(e.target.value);
          }}
          error={state.fieldErrors?.slug}
          required
        />

        <Textarea
          label="الوصف (اختياري)"
          name="description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          error={state.fieldErrors?.description}
          placeholder="وصف قصير يظهر في بطاقة التصنيف"
          className="min-h-20"
        />

        {/* Card image */}
        <div className="space-y-2">
          <p className="text-sm font-medium text-ink">
            صورة البطاقة (اختيارية)
          </p>
          <div className="flex flex-wrap items-start gap-4">
            <div className="relative aspect-[16/10] w-40 shrink-0 overflow-hidden rounded-lg border border-line bg-surface">
              {imageSrc ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={imageSrc}
                  alt="معاينة صورة التصنيف"
                  className="size-full object-cover"
                />
              ) : (
                <div className="absolute inset-0 grid place-items-center p-3 text-center text-xs leading-5 text-muted">
                  بدون صورة — ستُستخدم صورة أحد منتجات التصنيف تلقائيًا
                </div>
              )}
            </div>
            <div className="flex flex-col gap-2">
              <label
                htmlFor="categoryImageFile"
                className="inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-lg bg-brand px-4 text-sm font-bold text-ink transition-colors hover:bg-brand-strong"
              >
                <ImagePlus className="size-4" aria-hidden />
                {imageCurrent || imagePreview ? "تغيير الصورة" : "اختيار صورة"}
              </label>
              {imageCurrent || imagePreview ? (
                <Button
                  type="button"
                  variant="secondary"
                  className="h-9"
                  onClick={() => {
                    selectImage(null);
                    setImageCurrent("");
                  }}
                >
                  <Trash2 className="size-4" aria-hidden />
                  إزالة الصورة
                </Button>
              ) : null}
              <p className="max-w-52 text-xs leading-5 text-muted">
                تظهر في بطاقة التصنيف بالصفحة الرئيسية — JPG / PNG / WebP / AVIF
                بحد أقصى 4MB
              </p>
            </div>
          </div>
        </div>

        <div className="flex gap-3 pt-2">
          <Button type="submit" className="flex-1" loading={isPending}>
            {category ? "حفظ التغييرات" : "إضافة التصنيف"}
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
