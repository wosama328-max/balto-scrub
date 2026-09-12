/**
 * Lightweight in-memory rate limiter.
 *
 * Practical abuse protection for a single Node server instance.
 * For serverless / multi-instance deployments, swap this module for a
 * shared store (e.g. Upstash Redis) — the call signature is kept tiny
 * on purpose. See README "Known limitations".
 */

type Entry = {
  count: number;
  resetAt: number;
};

const store = new Map<string, Entry>();
const MAX_TRACKED_KEYS = 10_000;

export type RateLimitResult = {
  ok: boolean;
  remaining: number;
  retryAfterSeconds: number;
};

export function rateLimit(
  key: string,
  limit: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();

  if (store.size > MAX_TRACKED_KEYS) {
    for (const [k, v] of store) {
      if (v.resetAt <= now) store.delete(k);
    }
  }

  const entry = store.get(key);

  if (!entry || entry.resetAt <= now) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, remaining: limit - 1, retryAfterSeconds: 0 };
  }

  if (entry.count >= limit) {
    return {
      ok: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }

  entry.count += 1;
  return { ok: true, remaining: limit - entry.count, retryAfterSeconds: 0 };
}

/** Test helper — not used by application code. */
export function clearRateLimits(): void {
  store.clear();
}
