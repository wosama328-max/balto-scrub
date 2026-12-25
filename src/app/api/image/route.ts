import sharp from "sharp";
import { parseImageProxyParams } from "@/lib/image-proxy";

/**
 * On-demand image resizer + CDN cache for `next/image`.
 *
 * Replaces both Vercel's paid Image Optimization API (quota exhausted ->
 * OPTIMIZED_IMAGE_REQUEST_PAYMENT_REQUIRED) and direct full-size Supabase
 * loads (Supabase sends `Cache-Control: private, no-cache`). Responses are
 * resized to the requested width, encoded as WebP and marked cacheable so
 * Vercel's CDN + browsers keep them for a long time.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_SOURCE_BYTES = 12 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 8_000;
/** ~64 megapixels: guards sharp against decompression bombs. */
const MAX_INPUT_PIXELS = 64_000_000;

function errorResponse(message: string, status: number): Response {
  return new Response(message, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

export async function GET(request: Request): Promise<Response> {
  const parsed = parseImageProxyParams(new URL(request.url).searchParams);
  if (!parsed.ok) {
    return errorResponse(parsed.error, 400);
  }
  const { src, width, quality } = parsed.value;

  let upstream: Response;
  try {
    upstream = await fetch(src, {
      headers: {
        Accept: "image/avif,image/webp,image/apng,image/*;q=0.8",
      },
      redirect: "error",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (error) {
    console.error(
      "[image-proxy] upstream fetch failed:",
      error instanceof Error ? error.message : error
    );
    return errorResponse("Unable to load image", 502);
  }

  if (!upstream.ok) {
    return errorResponse(
      "Upstream image is unavailable",
      upstream.status === 404 ? 404 : 502
    );
  }

  const contentType = (upstream.headers.get("content-type") ?? "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  if (!contentType.startsWith("image/") || contentType === "image/svg+xml") {
    return errorResponse("Unsupported media type", 415);
  }

  const declaredSize = Number(upstream.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredSize) && declaredSize > MAX_SOURCE_BYTES) {
    return errorResponse("Image is too large", 413);
  }

  let input: Buffer;
  try {
    input = Buffer.from(await upstream.arrayBuffer());
  } catch (error) {
    console.error(
      "[image-proxy] failed to read upstream body:",
      error instanceof Error ? error.message : error
    );
    return errorResponse("Unable to read image", 502);
  }
  if (input.byteLength === 0) {
    return errorResponse("Empty image", 502);
  }
  if (input.byteLength > MAX_SOURCE_BYTES) {
    return errorResponse("Image is too large", 413);
  }

  try {
    const output = await sharp(input, {
      failOn: "error",
      limitInputPixels: MAX_INPUT_PIXELS,
      animated: false,
    })
      .rotate()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality, effort: 4 })
      .toBuffer();

    return new Response(new Uint8Array(output), {
      status: 200,
      headers: {
        "Content-Type": "image/webp",
        "Content-Length": String(output.byteLength),
        "Cache-Control":
          "public, max-age=2592000, s-maxage=31536000, stale-while-revalidate=604800",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error(
      "[image-proxy] resize failed:",
      error instanceof Error ? error.message : error
    );
    return errorResponse("Unable to process image", 502);
  }
}
