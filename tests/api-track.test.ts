import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase } from "./helpers/fake-supabase";
import { clearRateLimits } from "@/lib/rate-limit";

const state = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => state.fake,
}));

import { POST } from "@/app/api/track/route";

function makeRequest(body: unknown | string): Request {
  return new Request("http://localhost:3000/api/track", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "user-agent": "VitestAgent/1.0",
      "x-forwarded-for": "1.2.3.4",
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const VISIT_ID = "visit12345678";
const VISITOR_ID = "visitor12345678";
const PAGEVIEW_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const EVENT_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const META_EVENT_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const PRODUCT_ID = "11111111-1111-1111-1111-111111111111";

const VISIT_START = {
  type: "visit_start",
  visitId: VISIT_ID,
  visitorId: VISITOR_ID,
  landingPath: "/products/green-scrub?utm_source=meta&utm_campaign=launch",
  referrer: "https://facebook.com/",
  source: "meta",
  medium: "paid_social",
  campaign: "launch",
  content: "ad-a",
  term: "scrub",
  fbclid: "click-1",
  gclid: "g-1",
  deviceType: "mobile",
  browser: "Chrome",
  os: "Android",
  screen: "390x844",
  language: "ar-EG",
  timezone: "Africa/Cairo",
  referrerHost: "facebook.com",
};

beforeEach(() => {
  clearRateLimits();
  delete process.env.META_CAPI_ACCESS_TOKEN;
  delete process.env.META_TEST_EVENT_CODE;
  delete process.env.META_API_VERSION;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("POST /api/track", () => {
  it("rejects invalid JSON", async () => {
    state.fake = createFakeSupabase();
    const res = await POST(makeRequest("not-json"));
    expect(res.status).toBe(400);
  });

  it("rejects payloads that fail validation", async () => {
    state.fake = createFakeSupabase();
    const res = await POST(
      makeRequest({ type: "pageview_start", pageviewId: "not-a-uuid" })
    );
    expect(res.status).toBe(400);
  });

  it("rejects unknown payload types and server-only purchase events", async () => {
    state.fake = createFakeSupabase();
    const unknown = await POST(makeRequest({ type: "explode" }));
    expect(unknown.status).toBe(400);

    const purchase = await POST(
      makeRequest({
        type: "event",
        eventId: EVENT_ID,
        eventType: "purchase",
        value: 250,
      })
    );
    expect(purchase.status).toBe(400);
  });

  it("records visit_start through track_visit_start", async () => {
    const fake = createFakeSupabase({
      rpc: { track_visit_start: () => ({ data: null, error: null }) },
    });
    state.fake = fake;

    const res = await POST(makeRequest(VISIT_START));
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ ok: true });

    expect(fake.__rpcCalls).toHaveLength(1);
    expect(fake.__rpcCalls[0]).toEqual({
      name: "track_visit_start",
      args: {
        p_visit_id: VISIT_ID,
        p_visitor_id: VISITOR_ID,
        p_landing_path: VISIT_START.landingPath,
        p_referrer: VISIT_START.referrer,
        p_source: "meta",
        p_medium: "paid_social",
        p_campaign: "launch",
        p_content: "ad-a",
        p_term: "scrub",
        p_fbclid: "click-1",
        p_gclid: "g-1",
        p_device_type: "mobile",
        p_browser: "Chrome",
        p_os: "Android",
        p_screen: "390x844",
        p_language: "ar-EG",
        p_timezone: "Africa/Cairo",
        p_referrer_host: "facebook.com",
      },
    });
  });

  it("records visit_beat through track_visit_beat", async () => {
    const fake = createFakeSupabase({
      rpc: { track_visit_beat: () => ({ data: null, error: null }) },
    });
    state.fake = fake;

    const res = await POST(
      makeRequest({
        type: "visit_beat",
        visitId: VISIT_ID,
        visitorId: VISITOR_ID,
        durationSeconds: 45,
      })
    );
    expect(res.status).toBe(200);
    expect(fake.__rpcCalls[0]).toEqual({
      name: "track_visit_beat",
      args: {
        p_visit_id: VISIT_ID,
        p_visitor_id: VISITOR_ID,
        p_duration_seconds: 45,
      },
    });
  });

  it("records pageview_start through track_pageview", async () => {
    const fake = createFakeSupabase({
      rpc: { track_pageview: () => ({ data: null, error: null }) },
    });
    state.fake = fake;

    const res = await POST(
      makeRequest({
        type: "pageview_start",
        pageviewId: PAGEVIEW_ID,
        visitId: VISIT_ID,
        visitorId: VISITOR_ID,
        path: "/products/green-scrub",
        title: "اسكراب أخضر",
        referrer: "https://google.com/",
        productSlug: "green-scrub",
      })
    );
    expect(res.status).toBe(200);
    expect(fake.__rpcCalls[0]).toEqual({
      name: "track_pageview",
      args: {
        p_event: "start",
        p_pageview_id: PAGEVIEW_ID,
        p_visit_id: VISIT_ID,
        p_visitor_id: VISITOR_ID,
        p_path: "/products/green-scrub",
        p_title: "اسكراب أخضر",
        p_referrer: "https://google.com/",
        p_product_id: null,
        p_product_slug: "green-scrub",
        p_duration_seconds: 0,
        p_max_scroll: 0,
      },
    });
  });

  it("records pageview_update through track_pageview", async () => {
    const fake = createFakeSupabase({
      rpc: { track_pageview: () => ({ data: null, error: null }) },
    });
    state.fake = fake;

    const res = await POST(
      makeRequest({
        type: "pageview_update",
        pageviewId: PAGEVIEW_ID,
        visitId: VISIT_ID,
        visitorId: VISITOR_ID,
        durationSeconds: 32,
        maxScroll: 80,
      })
    );
    expect(res.status).toBe(200);
    expect(fake.__rpcCalls[0]).toEqual({
      name: "track_pageview",
      args: {
        p_event: "update",
        p_pageview_id: PAGEVIEW_ID,
        p_visit_id: VISIT_ID,
        p_visitor_id: VISITOR_ID,
        p_path: null,
        p_title: null,
        p_referrer: null,
        p_product_id: null,
        p_product_slug: null,
        p_duration_seconds: 32,
        p_max_scroll: 80,
      },
    });
  });

  it("records an analytics event with the shared Meta event id", async () => {
    const fake = createFakeSupabase({
      rpc: { track_analytics_event: () => ({ data: null, error: null }) },
    });
    state.fake = fake;

    const res = await POST(
      makeRequest({
        type: "event",
        eventId: EVENT_ID,
        visitId: VISIT_ID,
        visitorId: VISITOR_ID,
        eventType: "add_to_cart",
        productId: PRODUCT_ID,
        productSlug: "green-scrub",
        path: "/products/green-scrub",
        value: 500,
        currency: "EGP",
        metadata: { productName: "اسكراب", price: 250, quantity: 2 },
        metaEventId: META_EVENT_ID,
        fbclid: "click-1",
      })
    );
    expect(res.status).toBe(200);
    expect(fake.__rpcCalls[0]).toEqual({
      name: "track_analytics_event",
      args: {
        p_event_id: EVENT_ID,
        p_visit_id: VISIT_ID,
        p_visitor_id: VISITOR_ID,
        p_event_type: "add_to_cart",
        p_product_id: PRODUCT_ID,
        p_product_slug: "green-scrub",
        p_path: "/products/green-scrub",
        p_value: 500,
        p_currency: "EGP",
        p_metadata: { productName: "اسكراب", price: 250, quantity: 2 },
        p_meta_event_id: META_EVENT_ID,
      },
    });
  });

  it("sets p_meta_event_id to null for non-Meta events", async () => {
    const fake = createFakeSupabase({
      rpc: { track_analytics_event: () => ({ data: null, error: null }) },
    });
    state.fake = fake;

    const res = await POST(
      makeRequest({
        type: "event",
        eventId: EVENT_ID,
        eventType: "remove_from_cart",
        productId: PRODUCT_ID,
        value: 250,
      })
    );
    expect(res.status).toBe(200);
    expect(fake.__rpcCalls[0]?.args).toMatchObject({
      p_event_type: "remove_from_cart",
      p_event_id: EVENT_ID,
      p_meta_event_id: null,
    });
  });

  it("returns 500 on db failure", async () => {
    state.fake = createFakeSupabase({
      rpc: {
        track_visit_start: () => ({ data: null, error: { message: "boom" } }),
      },
    });
    const res = await POST(makeRequest(VISIT_START));
    expect(res.status).toBe(500);
  });

  it("forwards mapped events to Meta CAPI when the token is configured", async () => {
    process.env.META_CAPI_ACCESS_TOKEN = "secret-token";
    process.env.META_TEST_EVENT_CODE = "TEST123";
    process.env.NEXT_PUBLIC_SITE_URL = "https://bitora.test";

    const fake = createFakeSupabase({
      tables: {
        settings: {
          data: [{ key: "meta_pixel_id", value: "123456789012345" }],
          error: null,
        },
      },
      rpc: { track_analytics_event: () => ({ data: null, error: null }) },
    });
    state.fake = fake;

    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const res = await POST(
      makeRequest({
        type: "event",
        eventId: EVENT_ID,
        visitId: VISIT_ID,
        visitorId: VISITOR_ID,
        eventType: "view_content",
        productId: PRODUCT_ID,
        productSlug: "green-scrub",
        path: "/products/green-scrub",
        value: 250,
        metadata: { productName: "اسكراب", price: 250 },
        metaEventId: META_EVENT_ID,
        fbclid: "click-1",
      })
    );
    expect(res.status).toBe(200);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://graph.facebook.com/v23.0/123456789012345/events");
    const body = JSON.parse(String(init.body)) as {
      access_token: string;
      test_event_code: string;
      data: Array<Record<string, unknown>>;
    };
    expect(body.access_token).toBe("secret-token");
    expect(body.test_event_code).toBe("TEST123");
    expect(body.data[0]).toMatchObject({
      event_name: "ViewContent",
      event_id: META_EVENT_ID,
      event_source_url: "https://bitora.test/products/green-scrub",
      action_source: "website",
    });
    expect(body.data[0]?.custom_data).toMatchObject({
      content_ids: [PRODUCT_ID],
      value: 250,
      currency: "EGP",
    });
  });

  it("does not call Meta CAPI for non-mapped events", async () => {
    process.env.META_CAPI_ACCESS_TOKEN = "secret-token";
    state.fake = createFakeSupabase({
      tables: {
        settings: {
          data: [{ key: "meta_pixel_id", value: "123456789012345" }],
          error: null,
        },
      },
      rpc: { track_analytics_event: () => ({ data: null, error: null }) },
    });
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const res = await POST(
      makeRequest({
        type: "event",
        eventId: EVENT_ID,
        eventType: "remove_from_cart",
        productId: PRODUCT_ID,
      })
    );
    expect(res.status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
