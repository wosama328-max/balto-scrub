import { Megaphone } from "lucide-react";

/** Optional announcement bar rendered above the header. */
export function AnnouncementBar({ text }: { text: string }) {
  return (
    <div className="border-b border-brand-line bg-brand-soft px-4 py-2 text-center text-xs font-semibold text-brand-ink sm:text-sm">
      <span className="inline-flex items-center gap-1.5">
        <Megaphone className="size-4 shrink-0" aria-hidden />
        {text}
      </span>
    </div>
  );
}
