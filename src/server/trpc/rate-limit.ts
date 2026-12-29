export type RateLimitEntry = {
  count: number;
  resetAt: number;
};

export type RateLimitResult = {
  allowed: boolean;
  retryAfterMs: number;
};

export const RATE_LIMIT_WINDOW_MS = 60 * 1000;
export const RATE_LIMIT_MAX_ENTRIES = 10_000;
const MAX_IP_LENGTH = 64;

export function getClientIp(headers: Headers | null | undefined): string {
  const forwarded = headers?.get("x-forwarded-for");
  const ip = forwarded?.split(",")[0]?.trim();
  if (!ip) return "unknown";
  return ip.slice(0, MAX_IP_LENGTH);
}

export class MemoryRateLimiter {
  private readonly store = new Map<string, RateLimitEntry>();
  private readonly windowMs: number;
  private readonly maxRequests: number;
  private readonly maxEntries: number;

  constructor(options: {
    maxRequests: number;
    windowMs?: number;
    maxEntries?: number;
  }) {
    this.maxRequests = options.maxRequests;
    this.windowMs = options.windowMs ?? RATE_LIMIT_WINDOW_MS;
    this.maxEntries = options.maxEntries ?? RATE_LIMIT_MAX_ENTRIES;
  }

  check(key: string, now = Date.now()): RateLimitResult {
    if (this.store.size >= this.maxEntries) {
      this.sweep(now);
    }

    if (this.store.size >= this.maxEntries && !this.store.has(key)) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }

    const entry = this.store.get(key);

    if (!entry || entry.resetAt <= now) {
      this.store.set(key, { count: 1, resetAt: now + this.windowMs });
      return { allowed: true, retryAfterMs: 0 };
    }

    entry.count += 1;

    if (entry.count > this.maxRequests) {
      return { allowed: false, retryAfterMs: entry.resetAt - now };
    }

    return { allowed: true, retryAfterMs: 0 };
  }

  get size(): number {
    return this.store.size;
  }

  clear(): void {
    this.store.clear();
  }

  private sweep(now: number): void {
    for (const [key, entry] of this.store) {
      if (entry.resetAt <= now) {
        this.store.delete(key);
      }
    }
  }
}
