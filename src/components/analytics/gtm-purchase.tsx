"use client";

import { useEffect, useRef } from "react";

declare global {
  interface Window {
    dataLayer?: unknown[];
  }
}

/**
 * Pushes the purchase event to the GTM dataLayer once per order so the
 * media buyer can attach a Google Ads conversion (or GA4 purchase) tag
 * to the `purchase` custom event trigger.
 */
export function GtmPurchaseTracker({
  transactionId,
  value,
  currency = "EGP",
}: {
  transactionId: string;
  value: number;
  currency?: string;
}) {
  const fired = useRef(false);

  useEffect(() => {
    if (fired.current) return;
    fired.current = true;

    const storageKey = `gtm_purchase_${transactionId}`;
    try {
      if (window.sessionStorage.getItem(storageKey)) return;
    } catch {
      // sessionStorage may be blocked — transaction_id still dedupes.
    }

    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({
      event: "purchase",
      transaction_id: transactionId,
      value,
      currency,
      ecommerce: {
        transaction_id: transactionId,
        value,
        currency,
      },
    });

    try {
      window.sessionStorage.setItem(storageKey, "1");
    } catch {
      // ignore
    }
  }, [transactionId, value, currency]);

  return null;
}
