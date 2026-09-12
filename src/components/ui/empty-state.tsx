import type { LucideIcon } from "lucide-react";
import { PackageOpen } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function EmptyState({
  icon: Icon = PackageOpen,
  title,
  description,
  action,
  className,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-xl border border-dashed border-line bg-surface/60 px-6 py-16 text-center",
        className
      )}
    >
      <div className="grid size-14 place-items-center rounded-full border border-brand-line bg-brand-soft">
        <Icon className="size-6 text-brand-ink" aria-hidden />
      </div>
      <h3 className="mt-5 text-lg font-bold">{title}</h3>
      {description ? (
        <p className="mt-2 max-w-sm text-sm leading-7 text-muted">{description}</p>
      ) : null}
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  );
}
