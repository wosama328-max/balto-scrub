import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/image/route";
import imageLoader from "@/lib/image-loader";
import {
  normalizeAllowedImageUrl,
  parseImageProxyParams,
} from "@/lib/image-proxy";

const SUPA_IMAGE =
  "https://cnnrmrvnsgcfpbajvxpv.supabase.co/storage/v1/object/public/product-images/products/demo.webp";

let pngBuffer: Buffer;

beforeEach(async () => {
  pngBuffer = await sharp({
    create: {
      width: 32,
      height: 32,
      channels: 3,
      background: "#c8f000",
    },
  })
    .png()
    .toBuffer();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function proxyRequest(query: Record<string, string>): Request {
  const params = new URLSearchParams(query);
  return new Request(`http://localhost/api/image?${params.toString()}`);
}

function mockUpstream(response: Response) {
  const fetchMock = vi.fn<
    (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
  >(async () => response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("image proxy params", () => {
  it("allows known image hosts over https and strips hashes", () => {
    expect(normalizeAllowedImageUrl(`${SUPA_IMAGE}#frag`)).toBe(SUPA_IMAGE);
    expect(
      normalizeAllowedImageUrl(
        "https://safka.fra1.cdn.digitaloceanspaces.com/media/products/a.webp"
      )
    ).toBe(
      "https://safka.fra1.cdn.digitaloceanspaces.com/media/products/a.webp"
    );
    expect(normalizeAllowedImageUrl("https://images.unsplash.com/photo-1")).toBe(
      "https://images.unsplash.com/photo-1"
    );
  });

  it("rejects other hosts, non-https, credentials and odd ports", () => {
    expect(normalizeAllowedImageUrl("https://evil.example.com/a.png")).toBeNull();
    expect(normalizeAllowedImageUrl("http://images.unsplash.com/a.png")).toBeNull();
    expect(
      normalizeAllowedImageUrl("https://user:pass@images.unsplash.com/a.png")
    ).toBeNull();
    expect(
      normalizeAllowedImageUrl("https://images.unsplash.com:8443/a.png")
    ).toBeNull();
    expect(normalizeAllowedImageUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeAllowedImageUrl("")).toBeNull();
  });

  it("accepts known widths and clamps quality", () => {
    const defaulted = parseImageProxyParams(
      new URLSearchParams({ url: SUPA_IMAGE, w: "640" })
    );
    expect(defaulted).toEqual({
      ok: true,
      value: { src: SUPA_IMAGE, width: 640, quality: 75 },
    });

    const low = parseImageProxyParams(
      new URLSearchParams({ url: SUPA_IMAGE, w: "96", q: "5" })
    );
    expect(low.ok && low.value.quality).toBe(40);

    const high = parseImageProxyParams(
      new URLSearchParams({ url: SUPA_IMAGE, w: "1200", q: "999" })
    );
    expect(high.ok && high.value.quality).toBe(90);
  });

  it("rejects widths not produced by next/image", () => {
    for (const width of ["", "0", "500", "-640", "640.5", "abc"]) {
      const parsed = parseImageProxyParams(
        new URLSearchParams({ url: SUPA_IMAGE, w: width })
      );
      expect(parsed.ok).toBe(false);
    }
  });
});

describe("image loader", () => {
  it("leaves local assets and data/blob URLs untouched", () => {
    expect(
      imageLoader({ src: "/bitora-mark-v2.png", width: 96, quality: 75 })
    ).toBe("/bitora-mark-v2.png");
    expect(
      imageLoader({ src: "data:image/png;base64,abc", width: 64 })
    ).toBe("data:image/png;base64,abc");
    expect(
      imageLoader({ src: "blob:https://bitora.store/1", width: 64 })
    ).toBe("blob:https://bitora.store/1");
  });

  it("routes remote images through /api/image with width and quality", () => {
    const result = imageLoader({ src: SUPA_IMAGE, width: 640, quality: 75 });
    const url = new URL(result, "https://bitora.store");
    expect(url.pathname).toBe("/api/image");
    expect(url.searchParams.get("url")).toBe(SUPA_IMAGE);
    expect(url.searchParams.get("w")).toBe("640");
    expect(url.searchParams.get("q")).toBe("75");
  });
});

describe("GET /api/image", () => {
  it("resizes and converts an upstream image to a long-cached WebP", async () => {
    const fetchMock = mockUpstream(
      new Response(new Uint8Array(pngBuffer), {
        status: 200,
        headers: { "Content-Type": "image/png" },
      })
    );

    const response = await GET(
      proxyRequest({ url: SUPA_IMAGE, w: "96", q: "70" })
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/webp");
    expect(response.headers.get("cache-control")).toContain("s-maxage=31536000");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");

    const bytes = Buffer.from(await response.arrayBuffer());
    expect(bytes.subarray(0, 4).toString("ascii")).toBe("RIFF");
    expect(bytes.subarray(8, 12).toString("ascii")).toBe("WEBP");
    expect(bytes.byteLength).toBeLessThan(pngBuffer.byteLength);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(SUPA_IMAGE);
    expect(init).toMatchObject({ redirect: "error", cache: "no-store" });
  });

  it("rejects invalid requests without fetching upstream", async () => {
    const fetchMock = mockUpstream(new Response(null, { status: 200 }));

    const badUrl = await GET(
      proxyRequest({ url: "https://evil.example.com/a.png", w: "640" })
    );
    expect(badUrl.status).toBe(400);

    const badWidth = await GET(proxyRequest({ url: SUPA_IMAGE, w: "500" }));
    expect(badWidth.status).toBe(400);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns upstream failures without caching them", async () => {
    mockUpstream(new Response("missing", { status: 404 }));
    const notFound = await GET(proxyRequest({ url: SUPA_IMAGE, w: "640" }));
    expect(notFound.status).toBe(404);
    expect(notFound.headers.get("cache-control")).toBe("no-store");
  });

  it("rejects non-image and SVG responses", async () => {
    mockUpstream(
      new Response("<html></html>", {
        status: 200,
        headers: { "Content-Type": "text/html" },
      })
    );
    expect((await GET(proxyRequest({ url: SUPA_IMAGE, w: "640" }))).status).toBe(
      415
    );

    mockUpstream(
      new Response("<svg></svg>", {
        status: 200,
        headers: { "Content-Type": "image/svg+xml" },
      })
    );
    expect((await GET(proxyRequest({ url: SUPA_IMAGE, w: "640" }))).status).toBe(
      415
    );
  });

  it("rejects images over the size limit", async () => {
    mockUpstream(
      new Response(new Uint8Array(pngBuffer), {
        status: 200,
        headers: {
          "Content-Type": "image/png",
          "Content-Length": String(13 * 1024 * 1024),
        },
      })
    );
    expect((await GET(proxyRequest({ url: SUPA_IMAGE, w: "640" }))).status).toBe(
      413
    );
  });

  it("returns 502 when the upstream fetch fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network down");
      })
    );
    const response = await GET(proxyRequest({ url: SUPA_IMAGE, w: "640" }));
    expect(response.status).toBe(502);
  });
});
