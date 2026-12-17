import { PLATFORMS } from "@/lib/constants";
import { cn } from "@/lib/utils";
import type { ProductPlatform } from "@/lib/db/types";

export function PlatformBadge({
  platform,
  className,
}: {
  platform: ProductPlatform | null | undefined;
  className?: string;
}) {
  if (!platform) {
    return (
      <span
        className={cn(
          "inline-flex items-center rounded-full border border-line bg-surface px-2.5 py-0.5 text-[11px] font-bold text-muted",
          className
        )}
      >
        غير محددة
      </span>
    );
  }

  const info = PLATFORMS[platform];
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold",
        info.badgeClass,
        className
      )}
    >
      {info.label}
    </span>
  );
}
