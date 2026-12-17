"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ADMIN_PENDING_POLL_MS } from "@/lib/constants";

/**
 * Red badge showing the number of NEW (pending) orders. Polls the
 * admin-only API every minute and refreshes the server components so
 * the dashboard numbers stay honest. Hidden when there is nothing new.
 */
export function NewOrdersBadge() {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, setPending] = useState<number | null>(null);
  // Last known count — kept in a ref so the comparison never happens
  // inside a state updater (router.refresh() must not run during render).
  const pendingRef = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function poll() {
      try {
        const res = await fetch("/api/admin/pending-orders", {
          cache: "no-store",
        });
        if (!res.ok) return; // 401 / offline — stay silent
        const data = (await res.json()) as { pending?: number };
        if (cancelled) return;
        const next = Number(data.pending);
        if (Number.isFinite(next) && next >= 0) {
          const prev = pendingRef.current;
          pendingRef.current = next;
          setPending(next);
          // Refresh server data when new orders arrive (or the user
          // processes them elsewhere). Skipped on the first poll so the
          // initial mount does not trigger an extra refresh.
          if (prev !== null && next !== prev) router.refresh();
        }
      } catch {
        /* offline — try again next tick */
      }
    }

    void poll();
    const interval = setInterval(poll, ADMIN_PENDING_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [router, pathname]);

  if (pending === null || pending <= 0) return null;

  return (
    <span
      className="grid min-w-5 place-items-center rounded-full bg-danger px-1 text-[11px] font-bold leading-5 text-white"
      title={`${pending} طلب جديد بانتظار التأكيد`}
    >
      {pending > 99 ? "99+" : pending}
    </span>
  );
}
