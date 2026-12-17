"use client";

import { useEffect, useRef } from "react";
import { trackAnalyticsEvent } from "@/lib/analytics/client";

/** Fires a `search` event whenever the results query changes. */
export function SearchTracker({ query }: { query: string }) {
  const lastQueryRef = useRef<string | null>(null);

  useEffect(() => {
    const clean = query.trim().slice(0, 60);
    if (!clean || lastQueryRef.current === clean) return;
    lastQueryRef.current = clean;

    trackAnalyticsEvent({
      eventType: "search",
      path: `/products?q=${encodeURIComponent(clean)}`,
      metadata: { query: clean },
    });
  }, [query]);

  return null;
}
