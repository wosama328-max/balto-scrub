/**
 * Pure helpers that link product colors to product images.
 * Client-safe (no server imports) so both the storefront UI and
 * the checkout quote action share the same matching rules.
 */

export type ColorTaggedImage = { color?: string | null };

export function normalizeColorName(
  value: string | null | undefined
): string | null {
  const trimmed = (value ?? "").trim();
  return trimmed.length > 0 ? trimmed : null;
}

function sameColor(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/**
 * Images shown for a selected color:
 * - no color selected -> all images
 * - color has linked images -> only those images
 * - no linked images for the color -> fallback to all images
 */
export function imagesForColor<T extends ColorTaggedImage>(
  images: T[],
  color: string | null | undefined
): T[] {
  const wanted = normalizeColorName(color);
  if (!wanted) return images;
  const matched = images.filter((image) => {
    const imageColor = normalizeColorName(image.color);
    return imageColor !== null && sameColor(imageColor, wanted);
  });
  return matched.length > 0 ? matched : images;
}

/**
 * First image for a color: the first linked image when the color has
 * any, otherwise falls back to the first image overall.
 */
export function pickImageForColor<T extends ColorTaggedImage>(
  images: T[],
  color: string | null | undefined
): T | null {
  return imagesForColor(images, color)[0] ?? null;
}
