import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createFakeSupabase,
  mockNextServerModules,
} from "./helpers/fake-supabase";

const state = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => state.fake,
}));

const { calls: revalidateCalls } = mockNextServerModules();

import {
  claimSafkaOrderRegistrationAction,
  heartbeatSafkaOrderRegistrationAction,
  releaseSafkaOrderRegistrationAction,
  unlinkSafkaOrderRegistrationAction,
} from "@/actions/admin/safka";
import { GET as registrationGET } from "@/app/api/admin/orders/[id]/registration/route";
import { ORDER_REGISTRATION_LEASE_SECONDS } from "@/lib/constants";
import {
  buildOrderRegistrationState,
  type OrderRegistrationFields,
} from "@/lib/safka/registration";

const ADMIN = { id: "admin-1", email: "admin@test.com" };
const OTHER_ADMIN_ID = "admin-2";
const ORDER_ID = "11111111-1111-1111-1111-111111111111";
const NOW = Date.parse("2026-12-22T12:00:00Z");

function fields(
  overrides: Partial<OrderRegistrationFields> = {}
): OrderRegistrationFields {
  return {
    id: ORDER_ID,
    safka_serial_number: null,
    safka_claim_user_id: null,
    safka_claim_user_email: null,
    safka_claim_started_at: null,
    safka_claim_expires_at: null,
    safka_registered_by_email: null,
    safka_registered_at: null,
    ...overrides,
  };
}

const ACTIVE_CLAIM = {
  safka_claim_user_id: OTHER_ADMIN_ID,
  safka_claim_user_email: "other@test.com",
  safka_claim_started_at: "2026-12-22T11:59:30Z",
  safka_claim_expires_at: "2030-01-01T00:00:00Z",
};

describe("buildOrderRegistrationState", () => {
  it("is unregistered with no serial and no active claim", () => {
    const s = buildOrderRegistrationState(fields(), ADMIN.id, NOW);
    expect(s.phase).toBe("unregistered");
    expect(s.claim).toBeNull();
    expect(s.registered).toBeNull();
  });

  it("treats an expired claim as unregistered (abandoned tab)", () => {
    const s = buildOrderRegistrationState(
      fields({
        ...ACTIVE_CLAIM,
        safka_claim_expires_at: "2026-12-22T11:59:59Z",
      }),
      ADMIN.id,
      NOW
    );
    expect(s.phase).toBe("unregistered");
    expect(s.claim).toBeNull();
  });

  it("shows registering for another admin's active claim", () => {
    const s = buildOrderRegistrationState(
      fields(ACTIVE_CLAIM),
      ADMIN.id,
      NOW
    );
    expect(s.phase).toBe("registering");
    expect(s.claim).toMatchObject({
      email: "other@test.com",
      isMine: false,
    });
  });

  it("marks an active claim as mine for the owner", () => {
    const s = buildOrderRegistrationState(
      fields({
        ...ACTIVE_CLAIM,
        safka_claim_user_id: ADMIN.id,
        safka_claim_user_email: ADMIN.email,
      }),
      ADMIN.id,
      NOW
    );
    expect(s.phase).toBe("registering");
    expect(s.claim?.isMine).toBe(true);
  });

  it("is registered when a serial exists with no active claim", () => {
    const s = buildOrderRegistrationState(
      fields({
        safka_serial_number: "sk-123",
        safka_registered_by_email: "other@test.com",
        safka_registered_at: "2026-12-22T11:55:00Z",
      }),
      ADMIN.id,
      NOW
    );
    expect(s.phase).toBe("registered");
    expect(s.registered).toEqual({
      serialNumber: "sk-123",
      byEmail: "other@test.com",
      at: "2026-12-22T11:55:00Z",
    });
  });

  it("is registered even without a serial when registered_at is set", () => {
    const s = buildOrderRegistrationState(
      fields({
        safka_registered_by_email: "other@test.com",
        safka_registered_at: "2026-12-22T11:55:00Z",
      }),
      ADMIN.id,
      NOW
    );
    expect(s.phase).toBe("registered");
    expect(s.serialNumber).toBeNull();
    expect(s.registered).toEqual({
      serialNumber: null,
      byEmail: "other@test.com",
      at: "2026-12-22T11:55:00Z",
    });
  });

  it("shows editing for an active claim on a registered order without serial", () => {
    const s = buildOrderRegistrationState(
      fields({
        safka_registered_at: "2026-12-22T11:55:00Z",
        ...ACTIVE_CLAIM,
      }),
      ADMIN.id,
      NOW
    );
    expect(s.phase).toBe("editing");
    expect(s.serialNumber).toBeNull();
  });

  it("shows editing while someone holds an edit claim on a registered order", () => {
    const s = buildOrderRegistrationState(
      fields({ safka_serial_number: "sk-123", ...ACTIVE_CLAIM }),
      ADMIN.id,
      NOW
    );
    expect(s.phase).toBe("editing");
    expect(s.claim?.email).toBe("other@test.com");
    expect(s.serialNumber).toBe("sk-123");
  });
});

describe("claimSafkaOrderRegistrationAction", () => {
  beforeEach(() => {
    revalidateCalls.length = 0;
  });

  it("rejects unauthenticated callers and invalid ids", async () => {
    state.fake = createFakeSupabase({ user: null });
    expect((await claimSafkaOrderRegistrationAction(ORDER_ID)).ok).toBe(false);
    state.fake = createFakeSupabase({ user: ADMIN });
    expect((await claimSafkaOrderRegistrationAction("bad-id")).ok).toBe(false);
  });

  it("claims the order with the lease and returns fresh state", async () => {
    const fake = createFakeSupabase({
      user: ADMIN,
      rpc: {
        safka_claim_order_registration: () => ({
          data: { ok: true, code: "claimed" },
          error: null,
        }),
      },
      tables: {
        "orders:select": {
          data: {
            ...fields({
              safka_claim_user_id: ADMIN.id,
              safka_claim_user_email: ADMIN.email,
              safka_claim_started_at: "2026-12-22T11:59:50Z",
              safka_claim_expires_at: "2030-01-01T00:00:00Z",
            }),
          },
          error: null,
        },
      },
    });
    state.fake = fake;
    const res = await claimSafkaOrderRegistrationAction(ORDER_ID);
    expect(res.ok).toBe(true);
    expect(fake.__rpcCalls[0]).toMatchObject({
      name: "safka_claim_order_registration",
      args: {
        p_order_id: ORDER_ID,
        p_allow_registered: false,
        p_lease_seconds: ORDER_REGISTRATION_LEASE_SECONDS,
      },
    });
    if (res.ok) {
      expect(res.state?.phase).toBe("registering");
      expect(res.state?.claim?.isMine).toBe(true);
    }
    expect(revalidateCalls).toContain(`/admin/orders/${ORDER_ID}`);
  });

  it("passes allowRegistered for the explicit edit flow", async () => {
    const fake = createFakeSupabase({
      user: ADMIN,
      rpc: {
        safka_claim_order_registration: () => ({
          data: { ok: true, code: "claimed" },
          error: null,
        }),
      },
      tables: {
        "orders:select": {
          data: fields({
            safka_serial_number: "sk-123",
            safka_claim_user_id: ADMIN.id,
            safka_claim_user_email: ADMIN.email,
            safka_claim_expires_at: "2030-01-01T00:00:00Z",
          }),
          error: null,
        },
      },
    });
    state.fake = fake;
    const res = await claimSafkaOrderRegistrationAction(ORDER_ID, {
      allowRegistered: true,
    });
    expect(res.ok).toBe(true);
    expect(fake.__rpcCalls[0]?.args.p_allow_registered).toBe(true);
  });

  it("explains when another admin currently holds the order", async () => {
    state.fake = createFakeSupabase({
      user: ADMIN,
      rpc: {
        safka_claim_order_registration: () => ({
          data: {
            ok: false,
            code: "locked",
            locked_by_email: "other@test.com",
          },
          error: null,
        }),
      },
      tables: {
        "orders:select": {
          data: fields(ACTIVE_CLAIM),
          error: null,
        },
      },
    });
    const res = await claimSafkaOrderRegistrationAction(ORDER_ID);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toContain("other@test.com");
      expect(res.state?.phase).toBe("registering");
      expect(res.state?.claim?.isMine).toBe(false);
    }
  });

  it("refuses already-registered orders for normal claims", async () => {
    state.fake = createFakeSupabase({
      user: ADMIN,
      rpc: {
        safka_claim_order_registration: () => ({
          data: { ok: false, code: "already_registered" },
          error: null,
        }),
      },
      tables: {
        "orders:select": {
          data: fields({ safka_serial_number: "sk-123" }),
          error: null,
        },
      },
    });
    const res = await claimSafkaOrderRegistrationAction(ORDER_ID);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toContain("بالفعل");
      expect(res.state?.phase).toBe("registered");
    }
  });
});

describe("heartbeat / release actions", () => {
  it("sends the heartbeat RPC for the owner", async () => {
    const fake = createFakeSupabase({
      user: ADMIN,
      rpc: {
        safka_heartbeat_order_registration: () => ({
          data: { ok: true },
          error: null,
        }),
      },
    });
    state.fake = fake;
    expect(await heartbeatSafkaOrderRegistrationAction(ORDER_ID)).toEqual({
      ok: true,
    });
    expect(fake.__rpcCalls[0]).toMatchObject({
      name: "safka_heartbeat_order_registration",
      args: {
        p_order_id: ORDER_ID,
        p_lease_seconds: ORDER_REGISTRATION_LEASE_SECONDS,
      },
    });
  });

  it("returns ok=false for unauthenticated heartbeat", async () => {
    state.fake = createFakeSupabase({ user: null });
    expect(await heartbeatSafkaOrderRegistrationAction(ORDER_ID)).toEqual({
      ok: false,
    });
  });

  it("releases the claim and returns the refreshed state", async () => {
    const fake = createFakeSupabase({
      user: ADMIN,
      rpc: {
        safka_release_order_registration: () => ({
          data: { ok: true, released: true },
          error: null,
        }),
      },
      tables: {
        "orders:select": { data: fields(), error: null },
      },
    });
    state.fake = fake;
    const res = await releaseSafkaOrderRegistrationAction(ORDER_ID);
    expect(res.ok).toBe(true);
    expect(fake.__rpcCalls[0]).toMatchObject({
      name: "safka_release_order_registration",
      args: { p_order_id: ORDER_ID },
    });
    if (res.ok) expect(res.state?.phase).toBe("unregistered");
  });

  it("unlinks a confirmed registration through the dedicated RPC", async () => {
    const fake = createFakeSupabase({
      user: ADMIN,
      rpc: {
        safka_unlink_order_registration: () => ({
          data: { ok: true, code: "unlinked" },
          error: null,
        }),
      },
      tables: { "orders:select": { data: fields(), error: null } },
    });
    state.fake = fake;
    const res = await unlinkSafkaOrderRegistrationAction(ORDER_ID);
    expect(res.ok).toBe(true);
    expect(fake.__rpcCalls[0]).toMatchObject({
      name: "safka_unlink_order_registration",
      args: { p_order_id: ORDER_ID },
    });
    if (res.ok) expect(res.state?.phase).toBe("unregistered");
  });

  it("rejects unlink without an active edit claim", async () => {
    state.fake = createFakeSupabase({
      user: ADMIN,
      rpc: {
        safka_unlink_order_registration: () => ({
          data: { ok: false, code: "claim_required" },
          error: null,
        }),
      },
    });
    const res = await unlinkSafkaOrderRegistrationAction(ORDER_ID);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain("تعديل رقم صفقة");
  });
});

describe("GET /api/admin/orders/[id]/registration", () => {
  function call(id: string) {
    return registrationGET(new Request("http://test"), {
      params: Promise.resolve({ id }),
    });
  }

  it("rejects invalid ids and unauthenticated callers", async () => {
    state.fake = createFakeSupabase({ user: ADMIN });
    expect((await call("bad-id")).status).toBe(400);

    state.fake = createFakeSupabase({ user: null });
    expect((await call(ORDER_ID)).status).toBe(401);
  });

  it("returns 404 when the order is missing", async () => {
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: { "orders:select": { data: null, error: null } },
    });
    expect((await call(ORDER_ID)).status).toBe(404);
  });

  it("returns the live registration state", async () => {
    state.fake = createFakeSupabase({
      user: ADMIN,
      tables: {
        "orders:select": {
          data: fields({
            safka_claim_user_id: OTHER_ADMIN_ID,
            safka_claim_user_email: "other@test.com",
            safka_claim_started_at: "2026-12-22T11:59:30Z",
            safka_claim_expires_at: "2030-01-01T00:00:00Z",
          }),
          error: null,
        },
      },
    });
    const res = await call(ORDER_ID);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      state: {
        phase: string;
        claim: { email: string; isMine: boolean };
      };
    };
    expect(body.state.phase).toBe("registering");
    expect(body.state.claim).toMatchObject({
      email: "other@test.com",
      isMine: false,
    });
  });
});
