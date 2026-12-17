import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type FbqCall = unknown[];
type InsertedScript = {
  async?: boolean;
  src?: string;
};

type FakeWindow = {
  fbq?: { queue: FbqCall[] } & ((...args: unknown[]) => void);
  _fbq?: unknown;
};

function makeFakeDom() {
  const inserted: InsertedScript[] = [];
  const firstScript = {
    parentNode: {
      insertBefore: vi.fn((node: InsertedScript) => {
        inserted.push(node);
      }),
    },
  };
  const fakeWindow: FakeWindow = {};
  const fakeDocument = {
    createElement: vi.fn((tag: string) => ({ tagName: tag.toUpperCase() })),
    getElementsByTagName: vi.fn((tag: string) =>
      tag === "script" ? [firstScript] : []
    ),
  };
  return { inserted, fakeWindow, fakeDocument };
}

describe("Meta Pixel client loader", () => {
  let dom: ReturnType<typeof makeFakeDom>;

  beforeEach(() => {
    vi.resetModules();
    dom = makeFakeDom();
    vi.stubGlobal("window", dom.fakeWindow);
    vi.stubGlobal("document", dom.fakeDocument);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("does nothing when the pixel id is missing or invalid", async () => {
    const pixel = await import("@/lib/meta/pixel");
    pixel.configureMetaPixel(null);
    pixel.initMetaPixel();
    pixel.trackMeta("PageView");
    expect(dom.inserted).toHaveLength(0);
    expect(dom.fakeWindow.fbq).toBeUndefined();

    pixel.configureMetaPixel("abc123");
    pixel.initMetaPixel();
    pixel.trackMeta("Purchase", { value: 100 }, "evt-1");
    expect(dom.inserted).toHaveLength(0);
  });

  it("lazily initializes the pixel and queues init before the first event", async () => {
    const pixel = await import("@/lib/meta/pixel");
    pixel.configureMetaPixel("123456789012345");

    pixel.trackMeta(
      "ViewContent",
      { content_ids: ["p1"], value: 250, currency: "EGP" },
      "evt-123"
    );

    expect(dom.inserted).toHaveLength(1);
    expect(dom.inserted[0]).toMatchObject({
      async: true,
      src: "https://connect.facebook.net/en_US/fbevents.js",
    });
    expect(dom.fakeWindow.fbq?.queue).toEqual([
      ["init", "123456789012345"],
      [
        "track",
        "ViewContent",
        { content_ids: ["p1"], value: 250, currency: "EGP" },
        { eventID: "evt-123" },
      ],
    ]);
  });

  it("initializes only once and tracks PageView and subsequent events", async () => {
    const pixel = await import("@/lib/meta/pixel");
    pixel.configureMetaPixel("123456789012345");

    pixel.initMetaPixel();
    pixel.initMetaPixel();
    pixel.trackMetaPageView();
    pixel.trackMeta("AddToCart", { value: 500, currency: "EGP" });

    expect(dom.inserted).toHaveLength(1);
    expect(dom.fakeWindow.fbq?.queue).toEqual([
      ["init", "123456789012345"],
      ["track", "PageView", {}, undefined],
      ["track", "AddToCart", { value: 500, currency: "EGP" }, undefined],
    ]);
  });
});
