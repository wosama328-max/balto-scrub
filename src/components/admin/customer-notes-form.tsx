"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Save, Tag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { updateCustomerAction } from "@/actions/admin/customers";

export function CustomerNotesForm({
  customerId,
  initialNotes,
  initialTags,
}: {
  customerId: string;
  initialNotes: string | null;
  initialTags: string[];
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [notes, setNotes] = useState(initialNotes ?? "");
  const [tagsInput, setTagsInput] = useState(initialTags.join("، "));
  const [isPending, startTransition] = useTransition();

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isPending) return;

    const tags = tagsInput
      .split(/[,،]/)
      .map((tag) => tag.trim())
      .filter(Boolean);

    startTransition(async () => {
      const result = await updateCustomerAction({
        customerId,
        notes,
        tags,
      });
      if (result.ok) {
        toast({ variant: "success", title: "تم حفظ بيانات العميل" });
        router.refresh();
      } else {
        toast({ variant: "error", title: result.error });
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label
          htmlFor="customer-notes"
          className="mb-1.5 block text-sm font-semibold"
        >
          ملاحظات داخلية
        </label>
        <textarea
          id="customer-notes"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          rows={4}
          maxLength={1000}
          placeholder="مثال: العميل بيفضل التوصيل بالليل، رد على واتساب أسرع..."
          className="input-base w-full resize-y"
        />
        <p className="mt-1 text-[11px] text-muted">
          لا تظهر للعميل — للمشرفين فقط (حتى 1000 حرف)
        </p>
      </div>

      <div>
        <Input
          label="تاجات العميل"
          value={tagsInput}
          onChange={(event) => setTagsInput(event.target.value)}
          placeholder="مثال: عميل مهم، القاهرة، يفضل واتساب"
          hint="افصل بين التاجات بفاصلة (،) — بحد أقصى 10 تاجات"
        />
        {tagsInput.trim() ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {tagsInput
              .split(/[,،]/)
              .map((tag) => tag.trim())
              .filter(Boolean)
              .slice(0, 10)
              .map((tag, index) => (
                <span
                  key={`${tag}-${index}`}
                  className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2.5 py-0.5 text-[11px] font-semibold text-brand-ink"
                >
                  <Tag className="size-3" aria-hidden />
                  {tag}
                </span>
              ))}
          </div>
        ) : null}
      </div>

      <Button type="submit" loading={isPending}>
        <Save aria-hidden />
        حفظ الملاحظات
      </Button>
    </form>
  );
}
