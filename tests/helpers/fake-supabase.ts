import { vi } from "vitest";

/**
 * Minimal chainable fake of the Supabase JS client, shaped after the
 * subset the app actually uses (see src/lib/supabase/server.ts).
 *
 * Every query builder records its calls into `calls` so tests can
 * assert on filters/payloads, and resolves with the result configured
 * for its table (or the fallback result).
 */

export type FakeResult = {
  data?: unknown;
  error?: { message: string; code?: string } | null;
  count?: number | null;
};

export type FakeCall = {
  table: string;
  op: "select" | "insert" | "upsert" | "update" | "delete";
  filters: { col: string; op: string; value: unknown }[];
  payload?: unknown;
  select?: string;
};

export type FakeSupabaseConfig = {
  user?: { id: string; email?: string } | null;
  rpc?: Record<
    string,
    (args: Record<string, unknown>) => FakeResult | Promise<FakeResult>
  >;
  /** Result per table+op; "*" is the fallback. */
  tables?: Record<string, FakeResult>;
  authError?: { message: string } | null;
  signInError?: { message: string } | null;
  storageError?: { message: string } | null;
  onCall?: (call: FakeCall) => void;
};

class FakeQuery {
  private call: FakeCall;
  private cfg: FakeSupabaseConfig;
  private resultOverride: FakeResult | null = null;
  private isSingle = false;

  constructor(
    cfg: FakeSupabaseConfig,
    table: string,
    op: FakeCall["op"],
    payload?: unknown
  ) {
    this.cfg = cfg;
    this.call = { table, op, filters: [], payload };
  }

  select(select?: string) {
    this.call.select = select;
    return this;
  }
  eq(col: string, value: unknown) {
    this.call.filters.push({ col, op: "eq", value });
    return this;
  }
  neq(col: string, value: unknown) {
    this.call.filters.push({ col, op: "neq", value });
    return this;
  }
  in(col: string, value: unknown[]) {
    this.call.filters.push({ col, op: "in", value });
    return this;
  }
  gt(col: string, value: unknown) {
    this.call.filters.push({ col, op: "gt", value });
    return this;
  }
  lt(col: string, value: unknown) {
    this.call.filters.push({ col, op: "lt", value });
    return this;
  }
  gte(col: string, value: unknown) {
    this.call.filters.push({ col, op: "gte", value });
    return this;
  }
  or() {
    return this;
  }
  order() {
    return this;
  }
  range() {
    return this;
  }
  limit() {
    return this;
  }
  update(payload: unknown) {
    this.call.op = "update";
    this.call.payload = payload;
    return this;
  }
  insert(payload: unknown) {
    this.call.op = "insert";
    this.call.payload = payload;
    return this;
  }
  upsert(payload: unknown) {
    this.call.op = "upsert";
    this.call.payload = payload;
    return this;
  }
  delete() {
    this.call.op = "delete";
    return this;
  }

  maybeSingle() {
    this.isSingle = true;
    return this;
  }
  single() {
    this.isSingle = true;
    return this;
  }

  async resolve(): Promise<FakeResult> {
    this.cfg.onCall?.(this.call);
    if (this.resultOverride) return this.resultOverride;
    const tableMap = this.cfg.tables ?? {};
    const hit = tableMap[`${this.call.table}:${this.call.op}`] ?? tableMap[this.call.table] ?? tableMap["*"];
    const base: FakeResult = hit ?? { data: null, error: null };
    if (this.isSingle && base.data !== null && !Array.isArray(base.data)) {
      return base;
    }
    return base;
  }

  // Supabase builders are thenable — `await query` resolves here.
  then<T = FakeResult>(
    onFulfilled?: (value: FakeResult) => T,
    onRejected?: (reason: unknown) => T | Promise<T>
  ): Promise<T> {
    return this.resolve().then(onFulfilled, onRejected);
  }
}

export type FakeSupabase = {
  auth: {
    getUser: () => Promise<{ data: { user: unknown }; error: unknown }>;
    signInWithPassword: (creds: {
      email: string;
      password: string;
    }) => Promise<{ data: unknown; error: unknown }>;
    signOut: () => Promise<{ error: unknown }>;
  };
  from: (table: string) => FakeQuery;
  rpc: (
    name: string,
    args: Record<string, unknown>
  ) => Promise<FakeResult> & { __args: Record<string, unknown> };
  storage: {
    from: (_bucket: string) => {
      upload: (path: string, _body: unknown, _opts?: unknown) => Promise<{ error: unknown }>;
      createSignedUploadUrl: (
        path: string,
        _opts?: unknown
      ) => Promise<{
        data: { signedUrl: string; token: string; path: string } | null;
        error: unknown;
      }>;
      getPublicUrl: (path: string) => { data: { publicUrl: string } };
      remove: (paths: string[]) => Promise<{ error: unknown; data: string[] }>;
    };
  };
  __storageCalls: {
    upload: string[];
    remove: string[][];
    sign: string[];
  };
  __rpcCalls: { name: string; args: Record<string, unknown> }[];
};

export function createFakeSupabase(cfg: FakeSupabaseConfig = {}): FakeSupabase {
  const storageCalls: {
    upload: string[];
    remove: string[][];
    sign: string[];
  } = {
    upload: [],
    remove: [],
    sign: [],
  };
  const rpcCalls: { name: string; args: Record<string, unknown> }[] = [];

  const rpcFn = ((name: string, args: Record<string, unknown>) => {
    rpcCalls.push({ name, args });
    const handler = cfg.rpc?.[name];
    const result = handler
      ? handler(args)
      : ({ data: null, error: { message: `no fake for rpc ${name}` } } as FakeResult);
    return Object.assign(Promise.resolve(result), { __args: args });
  }) as unknown as FakeSupabase["rpc"];

  return {
    auth: {
      getUser: async () =>
        cfg.user
          ? { data: { user: cfg.user }, error: null }
          : { data: { user: null }, error: cfg.authError ?? null },
      signInWithPassword: async () =>
        cfg.signInError
          ? { data: null, error: cfg.signInError }
          : { data: { user: { id: "u1" } }, error: null },
      signOut: async () => ({ error: null }),
    },
    from: (table: string) => new FakeQuery(cfg, table, "select"),
    rpc: rpcFn,
    storage: {
      from: () => ({
        upload: async (path: string) => {
          storageCalls.upload.push(path);
          return cfg.storageError
            ? { error: cfg.storageError }
            : { error: null };
        },
        createSignedUploadUrl: async (path: string) => {
          storageCalls.sign.push(path);
          if (cfg.storageError) return { data: null, error: cfg.storageError };
          return {
            data: {
              signedUrl: `https://storage.test/object/upload/sign/bucket/${path}?token=signed-token`,
              token: "signed-token",
              path,
            },
            error: null,
          };
        },
        getPublicUrl: (path: string) => ({
          data: { publicUrl: `https://storage.test/object/public/bucket/${path}` },
        }),
        remove: async (paths: string[]) => {
          storageCalls.remove.push(paths);
          return { error: null, data: paths };
        },
      }),
    },
    __storageCalls: storageCalls,
    __rpcCalls: rpcCalls,
  };
}

/**
 * Inserts a fake Supabase instance into the mocked
 * `@/lib/supabase/server` module. Test files must declare:
 *
 *   const state = vi.hoisted(() => ({ fake: null as unknown }));
 *   vi.mock("@/lib/supabase/server", () => ({
 *     createSupabaseServerClient: async () => state.fake,
 *   }));
 */
export function stateForMock() {
  return { fake: null as FakeSupabase | null };
}

const revalidateState = vi.hoisted(() => ({ calls: [] as string[] }));

/** Mock `next/cache` + `next/headers` + `next/navigation` for actions. */
export function mockNextServerModules() {
  vi.mock("next/cache", () => ({
    revalidatePath: (path: string) => {
      revalidateState.calls.push(path);
    },
  }));
  vi.mock("next/headers", () => ({
    headers: async () => ({
      get: (key: string) =>
        ({ "x-forwarded-for": "1.2.3.4" })[key.toLowerCase()] ?? null,
    }),
  }));
  vi.mock("next/navigation", () => ({
    redirect: (url: string) => {
      const err = new Error(`NEXT_REDIRECT:${url}`);
      Object.assign(err, { digest: `NEXT_REDIRECT;replace;${url};307;` });
      throw err;
    },
  }));
  return revalidateState;
}
