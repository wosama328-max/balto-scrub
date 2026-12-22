"use client";

import { useEffect, useRef } from "react";

/**
 * Fires the Google Ads purchase conversion once per order.
 * Requires NEXT_PUBLIC_GOOGLE_ADS_ID (`AW-...`) and
 * NEXT_PUBLIC_GOOGLE_ADS_PURCHASE_LABEL (the part after `/` in the
 * conversion snippet, e.g. `AW-123456789/AbCdEfGh` -> `AbCdEfGh`).
 */
export function GoogleAdsPurchaseTracker({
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

    const adsId = process.env.NEXT_PUBLIC_GOOGLE_ADS_ID?.trim();
    const label = process.env.NEXT_PUBLIC_GOOGLE_ADS_PURCHASE_LABEL?.trim();
    if (!adsId || !/^AW-[A-Z0-9]+$/i.test(adsId) || !label) return;

    const storageKey = `gads_purchase_${transactionId}`;
    try {
      if (window.sessionStorage.getItem(storageKey)) return;
    } catch {
      // sessionStorage may be blocked — the transaction_id still dedupes.
    }

    let cancelled = false;
    let attempts = 0;

    const fire = () => {
      if (cancelled) return;
      if (typeof window.gtag === "function") {
        window.gtag("event", "conversion", {
          send_to: `${adsId}/${label}`,
          value,
          currency,
          transaction_id: transactionId,
        });
        fired.current = true;
        try {
          window.sessionStorage.setItem(storageKey, "1");
        } catch {
          // ignore
        }
        return;
      }
      // gtag.js may still be loading on a hard refresh of this page.
      if (attempts < 25) {
        attempts += 1;
        window.setTimeout(fire, 300);
      }
    };

    fire();
    return () => {
      cancelled = true;
    };
  }, [transactionId, value, currency]);

  return null;
}
