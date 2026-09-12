"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateOrderStatusAction } from "@/actions/admin/orders";
import { useToast } from "@/components/ui/toast";
import { ORDER_STATUSES, ORDER_STATUS_LABELS } from "@/lib/constants";
import type { OrderStatus } from "@/lib/db/types";

export function OrderStatusSelect({
  orderId,
  current,
}: {
  orderId: string;
  current: OrderStatus;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [value, setValue] = useState<OrderStatus>(current);
  const [isPending, startTransition] = useTransition();

  async function handleChange(next: OrderStatus) {
    const previous = value;
    setValue(next);
    const result = await updateOrderStatusAction(orderId, next);

    if (result.ok) {
      toast({
        variant: "success",
        title: `تم تحديث حالة الطلب إلى «${ORDER_STATUS_LABELS[next]}»`,
      });
      startTransition(() => {
        router.refresh();
      });
    } else {
      setValue(previous);
      toast({ variant: "error", title: result.error });
    }
  }

  return (
    <div className="flex items-center gap-2">
      <label
        htmlFor="order-status"
        className="text-xs font-medium text-muted"
      >
        تغيير الحالة
      </label>
      <select
        id="order-status"
        value={value}
        disabled={isPending}
        onChange={(e) => void handleChange(e.target.value as OrderStatus)}
        className="input-base h-10 w-44 py-0"
      >
        {ORDER_STATUSES.map((status) => (
          <option key={status} value={status}>
            {ORDER_STATUS_LABELS[status]}
          </option>
        ))}
      </select>
    </div>
  );
}
