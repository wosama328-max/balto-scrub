/**
 * Client-side image compression before upload.
 *
 * Phone photos are typically 3-8MB. Cards and galleries render at
 * ≤900px, so we downscale to a 1600px long edge and re-encode as
 * WebP (~250-400KB) before uploading — faster uploads, smaller
 * storage, and much lighter pages (especially on mobile).
 *
 * Falls back to the ORIGINAL file when anything fails, the browser
 * lacks the APIs, or compression wouldn't make it smaller.
 */

import { ACCEPTED_IMAGE_TYPES } from "@/lib/validation/product";

const MAX_DIMENSION = 1600;
const QUALITY = 0.82;
/** Files already this small aren't worth re-encoding. */
const SKIP_THRESHOLD_BYTES = 300 * 1024;

function toBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });
}

const EXT_BY_TYPE: Record<string, string> = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
};

export async function compressImageFile(file: File): Promise<File> {
  if (!(ACCEPTED_IMAGE_TYPES as readonly string[]).includes(file.type)) {
    return file;
  }
  if (file.size <= SKIP_THRESHOLD_BYTES) return file;
  if (typeof createImageBitmap !== "function") return file;

  try {
    const bitmap = await createImageBitmap(file);
    const longest = Math.max(bitmap.width, bitmap.height);
    const scale = longest > MAX_DIMENSION ? MAX_DIMENSION / longest : 1;
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bitmap.close();
      return file;
    }
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    // Prefer WebP; fall back to JPEG for older Safari.
    const blob =
      (await toBlob(canvas, "image/webp", QUALITY)) ??
      (await toBlob(canvas, "image/jpeg", QUALITY));
    if (!blob || blob.size >= file.size) return file;

    const ext = EXT_BY_TYPE[blob.type];
    if (!ext) return file;

    const base = file.name.replace(/\.[^.]+$/, "") || "image";
    return new File([blob], `${base}.${ext}`, { type: blob.type });
  } catch {
    return file;
  }
}
