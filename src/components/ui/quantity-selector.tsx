"use client";

import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

export function QuantitySelector({
  value,
  onChange,
  max = 99,
  min = 1,
  size = "md",
  ariaLabel = "تحديد الكمية",
}: {
  value: number;
  onChange: (next: number) => void;
  max?: number;
  min?: number;
  size?: "sm" | "md";
  ariaLabel?: string;
}) {
  const clampedMax = Math.max(max, min);
  const decrement = () => onChange(Math.max(min, value - 1));
  const increment = () => onChange(Math.min(clampedMax, value + 1));

  const btn =
    size === "sm"
      ? "size-8 [&_svg]:size-3.5"
      : "size-10 [&_svg]:size-4";

  return (
    <div
      className="inline-flex items-center overflow-hidden rounded-lg border border-line bg-white"
      role="group"
      aria-label={ariaLabel}
    >
      <button
        type="button"
        onClick={decrement}
        disabled={value <= min}
        className={cn(
          "grid cursor-pointer place-items-center text-muted transition-colors hover:text-ink disabled:pointer-events-none disabled:opacity-40",
          btn
        )}
        aria-label="تقليل الكمية"
      >
        <Minus aria-hidden />
      </button>
      <span
        className={cn(
          "min-w-10 text-center font-semibold tabular-nums",
          size === "sm" ? "text-sm" : "text-base"
        )}
        aria-live="polite"
      >
        {value}
      </span>
      <button
        type="button"
        onClick={increment}
        disabled={value >= clampedMax}
        className={cn(
          "grid cursor-pointer place-items-center text-muted transition-colors hover:text-ink disabled:pointer-events-none disabled:opacity-40",
          btn
        )}
        aria-label="زيادة الكمية"
      >
        <Plus aria-hidden />
      </button>
    </div>
  );
}
