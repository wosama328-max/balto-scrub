"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { deleteCheckoutDraftAction } from "@/actions/admin/checkout-drafts";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

export function DeleteCheckoutDraftButton({
  draftId,
}: {
  draftId: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [confirming, setConfirming] = useState(false);
  const [isPending, startTransition] = useTransition();

  function handleDelete() {
    startTransition(async () => {
      const result = await deleteCheckoutDraftAction(draftId);
      if (result.ok) {
        toast({ variant: "success", title: "تم حذف السلة المتروكة" });
        router.refresh();
      } else {
        toast({ variant: "error", title: result.error });
      }
    });
  }

  if (!confirming) {
    return (
      <Button
        type="button"
        variant="outline-danger"
        size="sm"
        onClick={() => setConfirming(true)}
      >
        <Trash2 aria-hidden />
        حذف
      </Button>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <span className="text-xs font-medium text-muted">تأكيد الحذف؟</span>
      <Button
        type="button"
        variant="danger"
        size="sm"
        loading={isPending}
        onClick={handleDelete}
      >
        نعم، احذف
      </Button>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        disabled={isPending}
        onClick={() => setConfirming(false)}
      >
        إلغاء
      </Button>
    </div>
  );
}
