"use client";

import { useEffect } from "react";

const VISITOR_KEY = "bs_vid"; // persistent (unique visitor)
const VISIT_KEY = "bs_visit"; // per browsing session (one visit)
const START_KEY = "bs_visit_start"; // session start timestamp (ms)
const BEAT_INTERVAL_MS = 15_000;
const MAX_DURATION_SECONDS = 30 * 60; // cap a stuck tab at 30 minutes

function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID().replace(/-/g, "");
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

function storedId(key: string, storage: Storage): string | null {
  try {
    const value = storage.getItem(key);
    return value && /^[A-Za-z0-9_-]{8,64}$/.test(value) ? value : null;
  } catch {
    return null;
  }
}

/**
 * Fires a visit "start" once per browsing session, then heartbeats
 * the elapsed duration while the page is visible (and once when the
 * tab is hidden/closed via the pagehide event). Silent by design —
 * any failure must never affect the storefront.
 */
export function VisitTracker() {
  useEffect(() => {
    try {
      let visitorId = storedId(VISITOR_KEY, localStorage);
      if (!visitorId) {
        visitorId = newId();
        localStorage.setItem(VISITOR_KEY, visitorId);
      }

      let visitId = storedId(VISIT_KEY, sessionStorage);
      const isNewVisit = !visitId;
      if (isNewVisit) {
        visitId = newId();
        sessionStorage.setItem(VISIT_KEY, visitId);
        sessionStorage.setItem(START_KEY, String(Date.now()));
      }

      const startMs = Number(sessionStorage.getItem(START_KEY)) || Date.now();

      const send = (event: "start" | "beat") => {
        const durationSeconds = Math.min(
          MAX_DURATION_SECONDS,
          Math.max(0, Math.floor((Date.now() - startMs) / 1000))
        );
        const payload = JSON.stringify({
          event,
          visitId,
          visitorId,
          durationSeconds,
          ...(event === "start"
            ? {
                landingPath: window.location.pathname.slice(0, 200),
                referrer: document.referrer ? document.referrer.slice(0, 500) : undefined,
              }
            : {}),
        });
        try {
          // keepalive lets the final beat survive page unload.
          fetch("/api/visits", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: payload,
            keepalive: true,
          }).catch(() => {});
        } catch {
          /* tracking must never break the page */
        }
      };

      if (isNewVisit) send("start");

      const interval = window.setInterval(() => {
        if (document.visibilityState === "visible") send("beat");
      }, BEAT_INTERVAL_MS);

      const onPageHide = () => send("beat");
      window.addEventListener("pagehide", onPageHide);

      return () => {
        window.clearInterval(interval);
        window.removeEventListener("pagehide", onPageHide);
      };
    } catch {
      /* private mode / storage blocked — skip tracking */
    }
  }, []);

  return null;
}
