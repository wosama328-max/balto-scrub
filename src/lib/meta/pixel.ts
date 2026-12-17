"use client";

import type { MetaStandardEventName } from "@/lib/meta/events";

/**
 * Lazy Meta Pixel loader.
 *
 * `configureMetaPixel()` runs during render (cheap, no DOM access) and
 * `initMetaPixel()` injects the official fbevents.js snippet once.
 * `trackMeta()` also initializes lazily so events fired by children
 * can never race the layout's init effect.
 */

type FbqFunction = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void;
  queue: unknown[][];
  push: (...args: unknown[]) => void;
  loaded: boolean;
  version: string;
};

declare global {
  interface Window {
    fbq?: FbqFunction;
    _fbq?: FbqFunction;
  }
}

let configuredPixelId: string | null = null;
let initializedPixelId: string | null = null;

/** Sets the Pixel ID used by later events (null/invalid disables tracking). */
export function configureMetaPixel(
  pixelId: string | null | undefined
): void {
  const trimmed = pixelId?.trim() ?? "";
  configuredPixelId = /^\d{10,20}$/.test(trimmed) ? trimmed : null;
}

function ensureFbq(): FbqFunction | null {
  if (typeof window === "undefined") return null;
  if (window.fbq) return window.fbq;

  const fbq = function (this: unknown, ...args: unknown[]) {
    if (fbq.callMethod) fbq.callMethod(...args);
    else fbq.queue.push(args);
  } as FbqFunction;

  if (!window._fbq) window._fbq = fbq;
  fbq.push = fbq;
  fbq.loaded = true;
  fbq.version = "2.0";
  fbq.queue = [];
  window.fbq = fbq;

  const script = document.createElement("script");
  script.async = true;
  script.src = "https://connect.facebook.net/en_US/fbevents.js";
  const first = document.getElementsByTagName("script")[0];
  first?.parentNode?.insertBefore(script, first);

  return fbq;
}

/** Injects the Pixel snippet + sends `init` (safe to call repeatedly). */
export function initMetaPixel(): void {
  if (!configuredPixelId) return;
  const fbq = ensureFbq();
  if (!fbq) return;
  if (initializedPixelId === configuredPixelId) return;
  fbq("init", configuredPixelId);
  initializedPixelId = configuredPixelId;
}

/** Fires a standard Pixel event with an optional shared CAPI event id. */
export function trackMeta(
  event: MetaStandardEventName,
  params?: Record<string, unknown>,
  eventId?: string
): void {
  if (!configuredPixelId) return;
  if (initializedPixelId !== configuredPixelId) initMetaPixel();
  const fbq = typeof window !== "undefined" ? window.fbq : null;
  if (!fbq) return;
  try {
    fbq(
      "track",
      event,
      params ?? {},
      eventId ? { eventID: eventId } : undefined
    );
  } catch {
    /* tracking must never break the page */
  }
}

export function trackMetaPageView(): void {
  trackMeta("PageView");
}
