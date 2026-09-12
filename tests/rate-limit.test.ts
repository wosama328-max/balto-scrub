import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearRateLimits, rateLimit } from "@/lib/rate-limit";

describe("rateLimit", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    clearRateLimits();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("allows requests up to the limit", () => {
    for (let i = 0; i < 5; i++) {
      const result = rateLimit("order:1.2.3.4", 5, 60_000);
      expect(result.ok).toBe(true);
    }
  });

  it("blocks requests beyond the limit", () => {
    for (let i = 0; i < 5; i++) {
      rateLimit("order:1.2.3.4", 5, 60_000);
    }
    const blocked = rateLimit("order:1.2.3.4", 5, 60_000);
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("resets after the window passes", () => {
    for (let i = 0; i < 5; i++) {
      rateLimit("order:1.2.3.4", 5, 60_000);
    }
    expect(rateLimit("order:1.2.3.4", 5, 60_000).ok).toBe(false);

    vi.advanceTimersByTime(61_000);
    expect(rateLimit("order:1.2.3.4", 5, 60_000).ok).toBe(true);
  });

  it("tracks keys independently", () => {
    for (let i = 0; i < 5; i++) {
      rateLimit("order:user-a", 5, 60_000);
    }
    expect(rateLimit("order:user-a", 5, 60_000).ok).toBe(false);
    expect(rateLimit("order:user-b", 5, 60_000).ok).toBe(true);
  });

  it("counts remaining correctly", () => {
    expect(rateLimit("k", 3, 60_000).remaining).toBe(2);
    expect(rateLimit("k", 3, 60_000).remaining).toBe(1);
    expect(rateLimit("k", 3, 60_000).remaining).toBe(0);
    expect(rateLimit("k", 3, 60_000).ok).toBe(false);
  });
});
