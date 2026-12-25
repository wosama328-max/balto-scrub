"use client";

/**
 * Custom next/image loader.
 *
 * Vercel's built-in image optimization is disabled for this project (quota
 * exhausted -> OPTIMIZED_IMAGE_REQUEST_PAYMENT_REQUIRED), and Supabase
 * serves public objects with `Cache-Control: private, no-cache`, so loading
 * full-size originals directly is slow. Remote images are routed through
 * our own resizing/caching endpoint (`/api/image`) instead; local assets are
 * served as-is.
 */
export default function imageLoader({
  src,
  width,
  quality,
}: {
  src: string;
  width: number;
  quality?: number;
}): string {
  if (
    !src ||
    src.startsWith("/") ||
    src.startsWith("data:") ||
    src.startsWith("blob:")
  ) {
    return src;
  }

  const params = new URLSearchParams({
    url: src,
    w: String(width),
    q: String(quality || 75),
  });
  return `/api/image?${params.toString()}`;
}
