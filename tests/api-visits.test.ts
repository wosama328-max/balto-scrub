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

  it("inserts a visit on start with landing info", async () => {
    const calls: unknown[] = [];
    state.fake = createFakeSupabase({
      tables: { "site_visits:upsert": { data: null, error: null } },
      onCall: (call) => calls.push(call),
    });

    const res = await POST(makeRequest(START));
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ ok: true });

    const call = calls[0] as { table: string; op: string; payload?: Record<string, unknown> };
    expect(call.table).toBe("site_visits");
    expect(call.op).toBe("upsert");
    expect(call.payload?.visit_id).toBe(START.visitId);
    expect(call.payload?.visitor_id).toBe(START.visitorId);
    expect(call.payload?.landing_path).toBe("/");
    expect(call.payload?.referrer).toBe("https://google.com/");
  });

  it("refreshes duration on beat with a forward-only filter", async () => {
    const calls: unknown[] = [];
    state.fake = createFakeSupabase({
      tables: { "site_visits:update": { data: null, error: null } },
      onCall: (call) => calls.push(call),
    });

    const res = await POST(
      makeRequest({ ...START, event: "beat", durationSeconds: 42 })
    );
    expect(res.status).toBe(200);

    const call = calls[0] as {
      op: string;
      payload?: Record<string, unknown>;
      filters: { col: string; op: string; value: unknown }[];
    };
    expect(call.op).toBe("update");
    expect(call.payload?.duration_seconds).toBe(42);
    expect(call.filters).toContainEqual({ col: "visit_id", op: "eq", value: START.visitId });
    // never shrinks an already-stored duration
    expect(call.filters).toContainEqual({ col: "duration_seconds", op: "lt", value: 42 });
  });

  it("returns 500 on db failure", async () => {
    state.fake = createFakeSupabase({
      tables: { "site_visits:upsert": { data: null, error: { message: "boom" } } },
    });
    const res = await POST(makeRequest(START));
    expect(res.status).toBe(500);
  });
});
