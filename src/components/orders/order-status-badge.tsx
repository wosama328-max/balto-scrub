import { Badge } from "@/components/ui/badge";
import { ORDER_STATUS_LABELS } from "@/lib/constants";
import type { OrderStatus } from "@/lib/db/types";

const STATUS_VARIANTS: Record<
  OrderStatus,
  "warning" | "info" | "violet" | "cyan" | "success" | "danger"
> = {
  pending: "warning",
  confirmed: "info",
  preparing: "violet",
  shipped: "cyan",
  delivered: "success",
  cancelled: "danger",
};

export function OrderStatusBadge({
  status,
  className,
}: {
  status: OrderStatus;
  className?: string;
}) {
  return (
    <Badge variant={STATUS_VARIANTS[status]} className={className}>
      {ORDER_STATUS_LABELS[status]}
    </Badge>
  );
}
