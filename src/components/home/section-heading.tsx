import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";

/** Shared section header: kicker + title + optional description + "view all" link. */
export function SectionHeading({
  kicker,
  title,
  description,
  href,
  linkLabel = "عرض الكل",
  align = "start",
  className,
}: {
  kicker: string;
  title: string;
  description?: string;
  href?: string;
  linkLabel?: string;
  align?: "start" | "center";
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-start gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-4",
        align === "center" && "items-center text-center sm:flex-col sm:items-center",
        className
      )}
    >
      <div className={cn(align === "center" && "max-w-xl")}>
        <p className="section-kicker">{kicker}</p>
        <h2 className="mt-1.5 text-2xl font-bold tracking-tight sm:text-3xl">
          {title}
        </h2>
        {description ? (
          <p className="mt-2 text-sm leading-7 text-muted">{description}</p>
        ) : null}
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
