import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";

/** Shared section header: kicker + title + "view all" link on the same row. */
export function SectionHeading({
  kicker,
  title,
  href,
  linkLabel = "عرض الكل",
  align = "start",
  className,
}: {
  kicker: string;
  title: string;
  href?: string;
  linkLabel?: string;
  align?: "start" | "center";
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-end justify-between gap-3",
        align === "center" && "flex-col items-center text-center",
        className
      )}
    >
      <div className={cn("min-w-0", align === "center" && "max-w-xl")}>
        <p className="section-kicker">{kicker}</p>
        <h2 className="mt-1.5 text-2xl font-bold tracking-tight sm:text-3xl">
          {title}
        </h2>
      </div>
      {href ? (
        <Link
          href={href}
          className="group inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-bold text-brand-ink transition-colors hover:bg-brand-soft"
        >
          {linkLabel}
          <ArrowLeft
            className="size-4 transition-transform group-hover:-translate-x-0.5"
            aria-hidden
          />
        </Link>
      ) : null}
    </div>
  );
}
