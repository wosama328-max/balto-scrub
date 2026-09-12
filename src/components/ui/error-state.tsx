import type { LucideIcon } from "lucide-react";
import { AlertTriangle } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function ErrorState({
  icon: Icon = AlertTriangle,
  title = "حدث خطأ غير متوقع",
  description = "تعذر تحميل البيانات. يرجى المحاولة مرة أخرى.",
  action,
  className,
}: {
  icon?: LucideIcon;
  title?: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-xl border border-danger/25 bg-danger/5 px-6 py-16 text-center",
        className
      )}
    >
      <div className="grid size-14 place-items-center rounded-full border border-danger/30 bg-danger/10">
        <Icon className="size-6 text-danger" aria-hidden />
      </div>
      <h3 className="mt-5 text-lg font-bold">{title}</h3>
      {description ? (
        <p className="mt-2 max-w-sm text-sm leading-7 text-muted">{description}</p>
      ) : null}
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  );
}
