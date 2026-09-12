import { cn } from "@/lib/utils";
import { formatPrice } from "@/lib/format";

const SIZE_CLASSES = {
  sm: "text-sm",
  md: "text-lg",
  lg: "text-2xl sm:text-3xl",
} as const;

export function Price({
  price,
  oldPrice,
  size = "md",
  className,
}: {
  price: number;
  oldPrice?: number | null;
  size?: keyof typeof SIZE_CLASSES;
  className?: string;
}) {
  const hasOld =
    oldPrice !== null &&
    oldPrice !== undefined &&
    Number.isFinite(oldPrice) &&
    oldPrice > price;

  return (
    <div
      className={cn("flex flex-wrap items-baseline gap-x-2.5 gap-y-1", className)}
    >
      <span className={cn("font-bold text-brand-ink", SIZE_CLASSES[size])}>
        {formatPrice(price)}
      </span>
      {hasOld ? (
        <s className={cn("text-muted", size === "lg" ? "text-base" : "text-xs")}>
          {formatPrice(oldPrice)}
        </s>
      ) : null}
    </div>
  );
}
