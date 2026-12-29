import { describe, expect, it } from "vitest";

import { MemoryRateLimiter, getClientIp } from "~/server/trpc/rate-limit";

describe("MemoryRateLimiter", () => {
  it("allows requests up to the limit and blocks after", () => {
    const limiter = new MemoryRateLimiter({ maxRequests: 2, windowMs: 1000 });
    const now = 10_000;

    expect(limiter.check("ip-1", now).allowed).toBe(true);
    expect(limiter.check("ip-1", now + 1).allowed).toBe(true);
    expect(limiter.check("ip-1", now + 2)).toEqual({
      allowed: false,
      retryAfterMs: 998,
    });
  });

  it("resets the window after expiry", () => {
    const limiter = new MemoryRateLimiter({ maxRequests: 1, windowMs: 1000 });

    expect(limiter.check("ip-1", 1000).allowed).toBe(true);
    expect(limiter.check("ip-1", 1500).allowed).toBe(false);
    expect(limiter.check("ip-1", 2000).allowed).toBe(true);
  });

  it("keeps separate buckets per key", () => {
    const limiter = new MemoryRateLimiter({ maxRequests: 1, windowMs: 1000 });

    expect(limiter.check("ip-1", 1000).allowed).toBe(true);
    expect(limiter.check("ip-2", 1000).allowed).toBe(true);
    expect(limiter.size).toBe(2);
  });

  it("evicts expired entries when the map reaches capacity", () => {
    const limiter = new MemoryRateLimiter({
      maxRequests: 1,
      windowMs: 1000,
      maxEntries: 2,
    });

    limiter.check("ip-1", 1000);
    limiter.check("ip-2", 1000);

    expect(limiter.size).toBe(2);
    limiter.check("ip-3", 5000);
    expect(limiter.size).toBeLessThanOrEqual(2);
    expect(limiter.check("ip-3", 5000).allowed).toBe(false);
  });

  it("caps size even when all entries are still active", () => {
    const limiter = new MemoryRateLimiter({
      maxRequests: 5,
      windowMs: 10_000,
      maxEntries: 2,
    });

    limiter.check("ip-1", 1000);
    limiter.check("ip-2", 1000);
    limiter.check("ip-3", 1000);
    limiter.check("ip-4", 1000);

    expect(limiter.size).toBe(2);
  });
});

describe("getClientIp", () => {
  it("returns the first forwarded address", () => {
    const headers = new Headers({ "x-forwarded-for": " 1.2.3.4, 5.6.7.8 " });
    expect(getClientIp(headers)).toBe("1.2.3.4");
  });

  it("falls back to unknown and caps the length", () => {
    expect(getClientIp(new Headers())).toBe("unknown");
    expect(
      getClientIp(new Headers({ "x-forwarded-for": "a".repeat(200) })),
    ).toHaveLength(64);
  });
});
