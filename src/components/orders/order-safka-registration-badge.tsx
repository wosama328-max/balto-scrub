import { CheckCircle2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { OrderRow } from "@/lib/db/types";

/** True when the order has a confirmed Safka registration (serial or timestamp). */
export function isOrderRegisteredOnSafka(
  order: Pick<OrderRow, "safka_serial_number" | "safka_registered_at">
): boolean {
  return Boolean(order.safka_serial_number || order.safka_registered_at);
}

export function OrderSafkaRegistrationBadge({
  order,
  className,
}: {
  order: Pick<
    OrderRow,
    "safka_serial_number" | "safka_registered_at" | "safka_registered_by_email"
  >;
  className?: string;
}) {
  if (!isOrderRegisteredOnSafka(order)) return null;

  const title = order.safka_registered_by_email
    ? `تم التسجيل على صفقة بواسطة ${order.safka_registered_by_email}`
    : "تم التسجيل على صفقة";

  return (
    <Badge
      variant="success"
      className={`whitespace-nowrap ${className ?? ""}`}
      title={title}
    >
      <CheckCircle2 className="size-3.5 shrink-0" aria-hidden />
      تم التسجيل على صفقة
    </Badge>
  );
}
