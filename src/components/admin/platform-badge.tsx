import {
  platformBadgeClass,
  platformLabel,
  type SupplierPlatform,
} from "@/lib/platforms";
import { cn } from "@/lib/utils";
import type { ProductPlatform } from "@/lib/db/types";

export function PlatformBadge({
  platform,
  platforms = [],
  className,
}: {
  platform: ProductPlatform | null | undefined;
  /** Admin-configured supplier platforms (for labels + badge colors). */
  platforms?: SupplierPlatform[];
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

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold",
        platformBadgeClass(platforms, platform),
        className
      )}
    >
      {platformLabel(platforms, platform)}
    </span>
  );
}
