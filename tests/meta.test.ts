import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ANALYTICS_EVENT_META_NAME,
  buildMetaCustomData,
  metaContentId,
  normalizeMetaPixelId,
} from "@/lib/meta/events";
import {
  buildAnalyticsEventCustomData,
  buildMetaFbc,
  buildMetaUserData,
  buildPurchaseCustomData,
  getMetaCapiConfig,
  hashMetaField,
  hashMetaPhone,
  metaUserDataFromHeaders,
  normalizeMetaPhone,
  readCookie,
  sendMetaCapiEvent,
  sha256,
  splitMetaName,
} from "@/lib/meta/server";

describe("meta events helpers", () => {
  it("normalizes Meta Pixel IDs", () => {
    expect(normalizeMetaPixelId("123456789012345")).toBe("123456789012345");
    expect(normalizeMetaPixelId("  123456789012345 ")).toBe("123456789012345");
    expect(normalizeMetaPixelId("12345")).toBeNull();
    expect(normalizeMetaPixelId("abc1234567890")).toBeNull();
    expect(normalizeMetaPixelId("")).toBeNull();
    expect(normalizeMetaPixelId(null)).toBeNull();
  });

  it("maps id with slug fallback", () => {
    expect(metaContentId("prod-1", "slug-1")).toBe("prod-1");
    expect(metaContentId(null, "slug-1")).toBe("slug:slug-1");
    expect(metaContentId("", "")).toBeNull();
  });

  it("builds AddToCart custom data", () => {
    const data = buildMetaCustomData({
      eventType: "add_to_cart",
      productId: "prod-1",
      productSlug: "green-scrub",
      value: 500,
      metadata: { productName: "اسكراب", price: 250, quantity: 2 },
    });
    expect(data).toEqual({
      contents: [{ id: "prod-1", quantity: 2, item_price: 250 }],
      content_ids: ["prod-1"],
      content_type: "product",
      value: 500,
      currency: "EGP",
      content_name: "اسكراب",
    });
  });

  it("builds search custom data", () => {
    expect(
      buildMetaCustomData({
        eventType: "search",
        metadata: { query: "  ساعة  " },
      })
    ).toEqual({ search_string: "ساعة" });
    expect(
      buildMetaCustomData({ eventType: "search", metadata: {} })
    ).toEqual({});
  });

  it("builds InitiateCheckout custom data from contents", () => {
    const data = buildMetaCustomData({
      eventType: "initiate_checkout",
      value: 750,
      metadata: {
        contents: [
          { id: "p1", quantity: 2, item_price: 250 },
          { id: "p2", quantity: 1, item_price: 250 },
          { id: "", quantity: 1, item_price: 10 }, // dropped
        ],
      },
    });
    expect(data).toEqual({
      contents: [
        { id: "p1", quantity: 2, item_price: 250 },
        { id: "p2", quantity: 1, item_price: 250 },
      ],
      content_ids: ["p1", "p2"],
      content_type: "product",
      value: 750,
      currency: "EGP",
      num_items: 3,
    });
  });

  it("returns null for events with no standard Meta equivalent", () => {
    expect(ANALYTICS_EVENT_META_NAME.remove_from_cart).toBeUndefined();
    expect(ANALYTICS_EVENT_META_NAME.submit_review).toBeUndefined();
    expect(
      buildMetaCustomData({ eventType: "remove_from_cart", productId: "p1" })
    ).toBeNull();
    expect(
      buildAnalyticsEventCustomData({ eventType: "submit_review" })
    ).toBeNull();
  });

  it("wraps analytics custom data for mapped events", () => {
    const data = buildAnalyticsEventCustomData({
      eventType: "view_content",
      productId: "p1",
      productSlug: "slug",
      value: 250,
      metadata: { productName: "منتج" },
    });
    expect(data).toMatchObject({
      content_ids: ["p1"],
      value: 250,
      currency: "EGP",
      content_name: "منتج",
    });
  });
});

describe("meta server hashing + user data", () => {
  const ORIGINAL_ENV = { ...process.env };

  beforeEach(() => {
    delete process.env.META_CAPI_ACCESS_TOKEN;
    delete process.env.META_TEST_EVENT_CODE;
    delete process.env.META_API_VERSION;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    process.env = { ...ORIGINAL_ENV };
  });

  it("hashes fields after Meta normalization", () => {
    expect(sha256("hello")).toBe(
      "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824"
    );
    const hash = hashMetaField("  John   DOE ");
    expect(hash).toBe(sha256("john doe"));
    expect(hashMetaField("   ")).toBeNull();
    expect(hashMetaField(null)).toBeNull();
  });

  it("normalizes Egyptian phone numbers", () => {
    expect(normalizeMetaPhone("01012345678")).toBe("201012345678");
    expect(normalizeMetaPhone("+20 101 234 5678")).toBe("201012345678");
    expect(normalizeMetaPhone("00201012345678")).toBe("201012345678");
    expect(normalizeMetaPhone("1012345678")).toBe("201012345678");
  });

  it("hashes valid phones and rejects too-short ones", () => {
    const hash = hashMetaPhone("01012345678");
    expect(hash).toBe(sha256("201012345678"));
    expect(hashMetaPhone("123")).toBeNull();
    expect(hashMetaPhone("")).toBeNull();
  });

  it("splits full names into first + last", () => {
    expect(splitMetaName("محمد أحمد علي")).toEqual({
      first: "محمد",
      last: "أحمد علي",
    });
    expect(splitMetaName("محمد")).toEqual({ first: "محمد", last: null });
    expect(splitMetaName("   ")).toEqual({ first: null, last: null });
  });

  it("reads cookies safely", () => {
    expect(readCookie("_fbp=fb.1.123; _fbc=fb.1.456.abc%3D%3D", "_fbc")).toBe(
      "fb.1.456.abc=="
    );
    expect(readCookie("a=1; b=2", "missing")).toBeNull();
    expect(readCookie(null, "_fbp")).toBeNull();
    expect(readCookie("_fbp=", "_fbp")).toBeNull();
  });

  it("builds an _fbc fallback from fbclid", () => {
    expect(buildMetaFbc(null)).toBeNull();
    expect(buildMetaFbc("  ")).toBeNull();
    const fbc = buildMetaFbc("click-123");
    expect(fbc).toMatch(/^fb\.1\.\d+\.click-123$/);
  });

  it("builds hashed user data", () => {
    const userData = buildMetaUserData({
      ip: "1.2.3.4, 5.6.7.8",
      userAgent: "TestAgent/1.0",
      fbp: "fb.1.1.2",
      fbc: "fb.1.3.click",
      visitorId: "visitor-123",
      email: "User@Example.com",
      phone: "01012345678",
      fullName: "محمد أحمد",
    });
    expect(userData).toEqual({
      client_ip_address: "1.2.3.4",
      client_user_agent: "TestAgent/1.0",
      fbp: "fb.1.1.2",
      fbc: "fb.1.3.click",
      external_id: [sha256("visitor-123")],
      em: [sha256("user@example.com")],
      ph: [sha256("201012345678")],
      fn: [sha256("محمد")],
      ln: [sha256("أحمد")],
      country: [sha256("eg")],
    });
  });

  it("reads cookies/headers and prefers _fbc over fbclid", () => {
    const headers = new Headers({
      cookie: "_fbp=fb.1.1.2; _fbc=fb.1.9.cookie",
      "user-agent": "UA/1",
      "x-forwarded-for": "9.9.9.9",
    });
    const userData = metaUserDataFromHeaders(headers, {
      visitorId: "visitor-1",
      fbclid: "click-param",
    });
    expect(userData.fbc).toBe("fb.1.9.cookie");
    expect(userData.fbp).toBe("fb.1.1.2");
    expect(userData.client_ip_address).toBe("9.9.9.9");
    expect(userData.external_id).toEqual([sha256("visitor-1")]);

    const withoutFbc = metaUserDataFromHeaders(
      new Headers({ cookie: "_fbp=fb.1.1.2" }),
      { fbclid: "click-param" }
    );
    expect(withoutFbc.fbc).toMatch(/^fb\.1\.\d+\.click-param$/);
  });

  it("builds purchase custom data", () => {
    const data = buildPurchaseCustomData({
      orderNumber: "BT-100001",
      total: 299.999,
      contents: [
        { id: "p1", quantity: 2, item_price: 100 },
        { id: "p2", quantity: 1, item_price: 99.999 },
      ],
    });
    expect(data).toEqual({
      value: 300,
      currency: "EGP",
      content_ids: ["p1", "p2"],
      contents: [
        { id: "p1", quantity: 2, item_price: 100 },
        { id: "p2", quantity: 1, item_price: 99.999 },
      ],
      content_type: "product",
      num_items: 3,
      order_id: "BT-100001",
    });
  });

  it("only returns a CAPI config when token + valid pixel id exist", () => {
    expect(getMetaCapiConfig("123456789012345")).toBeNull();
    process.env.META_CAPI_ACCESS_TOKEN = "token";
    expect(getMetaCapiConfig("bad")).toBeNull();
    expect(getMetaCapiConfig("123456789012345")).toEqual({
      pixelId: "123456789012345",
      accessToken: "token",
      testEventCode: null,
      apiVersion: "v23.0",
    });

    process.env.META_TEST_EVENT_CODE = "TEST123";
    process.env.META_API_VERSION = "v99.1";
    expect(getMetaCapiConfig("123456789012345")).toMatchObject({
      testEventCode: "TEST123",
      apiVersion: "v99.1",
    });

    process.env.META_API_VERSION = "not-a-version";
    expect(
      getMetaCapiConfig("123456789012345")?.apiVersion
    ).toBe("v23.0");
  });

  it("sends one CAPI event with the shared payload shape", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await sendMetaCapiEvent(
      {
        pixelId: "123456789012345",
        accessToken: "secret-token",
        testEventCode: "TEST123",
        apiVersion: "v23.0",
      },
      {
        eventName: "AddToCart",
        eventId: "evt-1",
        eventTime: 1700000000,
        eventSourceUrl: "https://bitora.test/products/x",
        userData: { external_id: ["hashed"] },
        customData: { value: 250, currency: "EGP" },
      }
    );
    expect(result).toEqual({ ok: true });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://graph.facebook.com/v23.0/123456789012345/events");
    expect(init.method).toBe("POST");
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body).toMatchObject({
      access_token: "secret-token",
      test_event_code: "TEST123",
      data: [
        {
          event_name: "AddToCart",
          event_time: 1700000000,
          event_id: "evt-1",
          event_source_url: "https://bitora.test/products/x",
          action_source: "website",
          user_data: { external_id: ["hashed"] },
          custom_data: { value: 250, currency: "EGP" },
        },
      ],
    });
  });

  it("reports CAPI errors without throwing", async () => {
    const config = {
      pixelId: "123456789012345",
      accessToken: "secret-token",
      testEventCode: null,
      apiVersion: "v23.0",
    };
    const event = {
      eventName: "PageView" as const,
      eventId: "evt-1",
      userData: {},
    };

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("bad token", { status: 400 }))
    );
    const failed = await sendMetaCapiEvent(config, event);
    expect(failed.ok).toBe(false);
    if (!failed.ok) expect(failed.error).toContain("meta 400");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network down");
      })
    );
    const thrown = await sendMetaCapiEvent(config, event);
    expect(thrown).toEqual({ ok: false, error: "network down" });
  });
});
