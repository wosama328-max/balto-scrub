"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import {
  configureMetaPixel,
  initMetaPixel,
  trackMetaPageView,
} from "@/lib/meta/pixel";

/**
 * Initializes Meta Pixel (when an ID is configured) and sends one
 * PageView per client-side route change. Renders nothing.
 */
export function MetaPixel({ pixelId }: { pixelId: string | null }) {
  const pathname = usePathname();
  const sentPathRef = useRef<string | null>(null);

  // Make the id available to child components before effects run.
  configureMetaPixel(pixelId);

  useEffect(() => {
    configureMetaPixel(pixelId);
    if (!pixelId) return;
    initMetaPixel();

    const key = pathname || "/";
    if (sentPathRef.current === key) return;
    sentPathRef.current = key;
    trackMetaPageView();
  }, [pathname, pixelId]);

  return null;
}
