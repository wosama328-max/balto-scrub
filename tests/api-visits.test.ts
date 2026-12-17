import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase } from "./helpers/fake-supabase";
import { clearRateLimits } from "@/lib/rate-limit";

const state = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => state.fake,
}));

import { POST } from "@/app/api/visits/route";

function makeRequest(body: unknown | string): Request {
  return new Request("http://localhost:3000/api/visits", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const START = {
  event: "start",
  visitId: "abcdefgh12345678",
  visitorId: "visitorid12345678",
  durationSeconds: 0,
  landingPath: "/",
  referrer: "https://google.com/",
};

beforeEach(() => clearRateLimits());

describe("POST /api/visits", () => {
  it("rejects invalid JSON", async () => {
    state.fake = createFakeSupabase();
    const res = await POST(makeRequest("not-json"));
    expect(res.status).toBe(400);
  });

  it("rejects payloads that fail validation", async () => {
    state.fake = createFakeSupabase();
    const res = await POST(
      makeRequest({ event: "start", visitId: "short", visitorId: "also-short" })
    );
    expect(res.status).toBe(400);
  });

  it("rejects unknown event types", async () => {
    state.fake = createFakeSupabase();
    const res = await POST(
      makeRequest({
        ...START,
        event: "explode",
      })
    );
    expect(res.status).toBe(400);
  });

  it("records a visit start with landing info through the track_visit RPC", async () => {
    const fake = createFakeSupabase({
      rpc: { track_visit: () => ({ data: null, error: null }) },
    });
    state.fake = fake;

    const res = await POST(makeRequest(START));
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ ok: true });

    expect(fake.__rpcCalls).toHaveLength(1);
    expect(fake.__rpcCalls[0]).toEqual({
      name: "track_visit",
      args: {
        p_event: "start",
        p_visit_id: START.visitId,
        p_visitor_id: START.visitorId,
        p_duration_seconds: 0,
        p_landing_path: "/",
        p_referrer: "https://google.com/",
      },
    });
  });

  it("sends beat events with the duration to the track_visit RPC", async () => {
    const fake = createFakeSupabase({
      rpc: { track_visit: () => ({ data: null, error: null }) },
    });
    state.fake = fake;

    const res = await POST(
      makeRequest({ ...START, event: "beat", durationSeconds: 42 })
    );
    expect(res.status).toBe(200);

    expect(fake.__rpcCalls[0]).toEqual({
      name: "track_visit",
      args: {
        p_event: "beat",
        p_visit_id: START.visitId,
        p_visitor_id: START.visitorId,
        p_duration_seconds: 42,
        p_landing_path: "/",
        p_referrer: "https://google.com/",
      },
    });
  });

  it("returns 500 on db failure", async () => {
    state.fake = createFakeSupabase({
      rpc: {
        track_visit: () => ({ data: null, error: { message: "boom" } }),
      },
    });
    const res = await POST(makeRequest(START));
    expect(res.status).toBe(500);
  });
});
