import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

/** Small 5-star display used in review lists. */
export function Stars({ rating, className }: { rating: number; className?: string }) {
  const safe = Math.max(0, Math.min(5, Math.round(rating)));
  return (
    <span
      className={cn("inline-flex items-center gap-0.5", className)}
      role="img"
      aria-label={`${safe} من 5 نجوم`}
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={
            n <= safe ? "size-4 fill-brand text-brand-ink" : "size-4 text-muted/40"
          }
          aria-hidden
        />
      ))}
    </span>
  );
}
