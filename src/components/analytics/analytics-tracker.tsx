"use client";

import { useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import {
  captureSessionAttribution,
  ensureAnalyticsSession,
  newUuid,
  sendPageViewStart,
  sendPageViewUpdate,
  sendVisitBeat,
  sendVisitStart,
} from "@/lib/analytics/client";

const BEAT_INTERVAL_MS = 15_000;
const PAGEVIEW_FLUSH_MS = 10_000;
const MAX_DURATION_SECONDS = 30 * 60; // cap a stuck tab at 30 minutes

function scrollPercent(): number {
  if (typeof document === "undefined") return 0;
  const total = Math.max(
    document.documentElement.scrollHeight,
    document.body?.scrollHeight ?? 0
  );
  if (total <= 0) return 0;
  const visible = window.scrollY + window.innerHeight;
  return Math.max(0, Math.min(100, Math.round((visible / total) * 100)));
}

function productSlugFromPath(pathname: string): string | null {
  const match = /^\/products\/([^/?#]+)/.exec(pathname);
  if (!match?.[1]) return null;
  try {
    return decodeURIComponent(match[1]).slice(0, 120);
  } catch {
    return null;
  }
}

/**
 * Anonymous analytics tracker (replaces the legacy VisitTracker).
 *
 * - starts one visit per browsing session with first-touch attribution
 * - heartbeats visit duration every 15s while visible
 * - records every pageview with visibility-aware dwell time + scroll depth
 * - flushes with sendBeacon when the tab is hidden/closed
 *
 * Silent by design — failures never affect the storefront.
 */
export function AnalyticsTracker() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const pageviewRef = useRef<{ path: string; id: string } | null>(null);

  // Visit lifecycle: start + duration heartbeat.
  useEffect(() => {
    const session = ensureAnalyticsSession();
    if (!session) return;

    if (session.isNewVisit) {
      sendVisitStart(session, captureSessionAttribution());
    }

    const beat = (beacon: boolean) => {
      const durationSeconds = Math.min(
        MAX_DURATION_SECONDS,
        Math.max(0, Math.floor((Date.now() - session.startedAt) / 1000))
      );
      sendVisitBeat(session, durationSeconds, beacon);
    };

    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") beat(false);
    }, BEAT_INTERVAL_MS);

    const onVisibility = () => {
      if (document.visibilityState === "hidden") beat(true);
    };
    const onPageHide = () => beat(true);

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, []);

  // Pageview lifecycle: dwell time + scroll depth per route.
  useEffect(() => {
    const session = ensureAnalyticsSession();
    if (!session) return;

    const path = `${pathname}${search ? `?${search}` : ""}`.slice(0, 300);
    let pageviewId: string;

    if (!pageviewRef.current || pageviewRef.current.path !== path) {
      pageviewId = newUuid();
      pageviewRef.current = { path, id: pageviewId };
      sendPageViewStart({
        pageviewId,
        path,
        title: document.title,
        productSlug: productSlugFromPath(pathname),
      });
    } else {
      // StrictMode re-runs effects on mount — keep the same pageview.
      pageviewId = pageviewRef.current.id;
    }

    let activeMs = 0;
    let lastTick = Date.now();
    let hidden = document.visibilityState !== "visible";
    let maxScroll = scrollPercent();

    const tick = () => {
      const now = Date.now();
      if (!hidden) activeMs += Math.max(0, now - lastTick);
      lastTick = now;
    };

    const flush = (beacon: boolean) => {
      tick();
      sendPageViewUpdate(
        {
          pageviewId,
          durationSeconds: Math.floor(activeMs / 1000),
          maxScroll,
        },
        beacon
      );
    };

    let scrollFrame = 0;
    const onScroll = () => {
      if (scrollFrame) return;
      scrollFrame = window.requestAnimationFrame(() => {
        scrollFrame = 0;
        const percent = scrollPercent();
        if (percent > maxScroll) maxScroll = percent;
      });
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        hidden = false;
        lastTick = Date.now();
      } else {
        flush(true);
        hidden = true;
      }
    };

    const onPageHide = () => flush(true);

    const interval = window.setInterval(() => {
      if (!hidden) flush(false);
    }, PAGEVIEW_FLUSH_MS);

    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);

    return () => {
      if (scrollFrame) window.cancelAnimationFrame(scrollFrame);
      window.clearInterval(interval);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      flush(true);
    };
  }, [pathname, search]);

  return null;
}
