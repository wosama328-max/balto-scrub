"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Pencil,
  Star,
  StarOff,
  Trash2,
} from "lucide-react";
import {
  deleteProductAction,
  moveProductAction,
  toggleProductActiveAction,
  toggleProductFeaturedAction,
} from "@/actions/admin/products";
import { ConfirmDialog } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import type { ProductSummary } from "@/lib/db/types";

function ActionButton({
  onClick,
  title,
  danger,
  disabled,
  children,
}: {
  onClick: () => void;
  title: string;
  danger?: boolean;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={title}
      className={cn(
        "inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-bold transition-colors disabled:opacity-50",
        danger
          ? "text-danger hover:border-danger/40 hover:bg-danger/5"
          : "text-ink/70 hover:border-brand-line hover:text-brand-ink"
      )}
    >
      {children}
    </button>
  );
}

export function ProductRowActions({
  product,
  full = false,
  position,
}: {
  product: ProductSummary;
  full?: boolean;
  position?: { index: number; total: number };
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function run(action: () => Promise<{ ok: boolean; error?: string }>) {
    const result = await action();
    if (result.ok) {
      startTransition(() => {
        router.refresh();
      });
    } else if (result.error) {
      toast({ variant: "error", title: result.error });
    }
  }

  async function handleDelete() {
    setDeleting(true);
    const result = await deleteProductAction(product.id);
    setDeleting(false);
    setConfirmDelete(false);
    if (result.ok) {
      toast({
        variant: "success",
        title: "تم حذف المنتج",
        description: product.name,
      });
      startTransition(() => {
        router.refresh();
      });
    } else {
      toast({ variant: "error", title: result.error ?? "تعذر حذف المنتج" });
    }
  }

  return (
    <>
      <div
        className={cn(
          "flex items-center gap-2",
          full ? "flex-wrap" : "justify-center"
        )}
      >
        {position ? (
          <>
            <ActionButton
              onClick={() =>
                void run(() => moveProductAction(product.id, "up"))
              }
              title="تحريك المنتج للأعلى في المتجر"
              disabled={isPending || position.index === 0}
            >
              <ChevronUp className="size-3.5" aria-hidden />
            </ActionButton>
            <ActionButton
              onClick={() =>
                void run(() => moveProductAction(product.id, "down"))
              }
              title="تحريك المنتج للأسفل في المتجر"
              disabled={isPending || position.index === position.total - 1}
            >
              <ChevronDown className="size-3.5" aria-hidden />
            </ActionButton>
          </>
        ) : null}

        <Link
          href={`/admin/products/${product.id}/edit`}
          className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-bold text-ink/70 transition-colors hover:border-brand-line hover:text-brand-ink"
        >
          <Pencil className="size-3.5" aria-hidden />
          تعديل
        </Link>

        <ActionButton
          onClick={() =>
            void run(() =>
              toggleProductActiveAction(product.id, !product.isActive)
            )
          }
          title={product.isActive ? "إخفاء المنتج من المتجر" : "تنشيط المنتج"}
          disabled={isPending}
        >
          {product.isActive ? (
            <>
              <EyeOff className="size-3.5" aria-hidden />
              إخفاء
            </>
          ) : (
            <>
              <Eye className="size-3.5" aria-hidden />
              تنشيط
            </>
          )}
        </ActionButton>

        <ActionButton
          onClick={() =>
            void run(() =>
              toggleProductFeaturedAction(product.id, !product.featured)
            )
          }
          title={product.featured ? "إزالة التمييز" : "تمييز المنتج في الرئيسية"}
          disabled={isPending}
        >
          {product.featured ? (
            <>
              <StarOff className="size-3.5" aria-hidden />
              إزالة التمييز
            </>
          ) : (
            <>
              <Star className="size-3.5" aria-hidden />
              تمييز
            </>
          )}
        </ActionButton>

        <ActionButton
          onClick={() => setConfirmDelete(true)}
          title="حذف المنتج نهائيًا"
          danger
        >
          <Trash2 className="size-3.5" aria-hidden />
          حذف
        </ActionButton>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={handleDelete}
        loading={deleting}
        title="حذف المنتج؟"
        description={`سيتم حذف «${product.name}» وكل صوره ومقاساته نهائيًا. لا يمكن التراجع عن هذا الإجراء.`}
        confirmLabel="حذف نهائي"
      />
    </>
  );
}
