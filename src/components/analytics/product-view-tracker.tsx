"use client";

import { useEffect, useRef } from "react";
import { trackAnalyticsEvent } from "@/lib/analytics/client";

/** Fires one `view_content` event per product page mount. */
export function ProductViewTracker({
  product,
}: {
  product: { id: string; slug: string; name: string; price: number };
}) {
  const firedFor = useRef<string | null>(null);

  useEffect(() => {
    if (firedFor.current === product.id) return;
    firedFor.current = product.id;

    trackAnalyticsEvent({
      eventType: "view_content",
      productId: product.id,
      productSlug: product.slug,
      path: `/products/${product.slug}`,
      value: product.price,
      metadata: {
        productName: product.name,
        slug: product.slug,
        price: product.price,
        contentId: product.id,
      },
    });
  }, [product.id, product.slug, product.name, product.price]);

  return null;
}
