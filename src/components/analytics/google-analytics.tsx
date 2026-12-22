"use client";

import Script from "next/script";
import { Suspense, useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

const GA_ID_PATTERN = /^G-[A-Z0-9]+$/i;
const ADS_ID_PATTERN = /^AW-[A-Z0-9]+$/i;

/**
 * GA4 page-view tracker for App Router client navigations.
 * The initial page view is sent by the gtag config snippet below.
 */
function RouteChangeTracker({
  measurementId,
  adsId,
}: {
  measurementId: string | null;
  adsId: string | null;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isFirstRender = useRef(true);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    if (typeof window.gtag !== "function") return;
    const query = searchParams.toString();
    const pagePath = query ? `${pathname}?${query}` : pathname;
    if (measurementId) {
      window.gtag("config", measurementId, { page_path: pagePath });
    }
    if (adsId) {
      window.gtag("config", adsId, { page_path: pagePath });
    }
  }, [measurementId, adsId, pathname, searchParams]);

  return null;
}

/**
 * Loads Google's gtag.js once for GA4 (`G-...`) and/or Google Ads (`AW-...`).
 * Both IDs are optional — whichever is configured gets initialised.
 */
export function GoogleAnalytics({
  measurementId,
  adsId,
}: {
  measurementId?: string;
  adsId?: string;
}) {
  const ga = measurementId?.trim() ?? "";
  const ads = adsId?.trim() ?? "";
  const validGa = GA_ID_PATTERN.test(ga) ? ga : null;
  const validAds = ADS_ID_PATTERN.test(ads) ? ads : null;

  if (!validGa && !validAds) return null;

  const scriptId = validGa ?? validAds!;
  const configCalls = [
    validGa ? `gtag('config', '${validGa}');` : "",
    validAds ? `gtag('config', '${validAds}');` : "",
  ]
    .filter(Boolean)
    .join("\n");

  return (
    <>
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(scriptId)}`}
        strategy="afterInteractive"
      />
      <Script id="google-tag-init" strategy="afterInteractive">
        {`window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
window.gtag = gtag;
gtag('js', new Date());
${configCalls}`}
      </Script>
      <Suspense fallback={null}>
        <RouteChangeTracker measurementId={validGa} adsId={validAds} />
      </Suspense>
    </>
  );
}
