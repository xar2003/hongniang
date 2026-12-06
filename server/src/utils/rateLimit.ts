export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, number[]>();
  private readonly maxKeys = 10000;

  constructor(
    private readonly maxRequests: number,
    private readonly windowMs: number,
    private readonly disabled = false
  ) {}

  consume(key: string, now = Date.now()): RateLimitResult {
    if (this.disabled) {
      return { allowed: true, remaining: this.maxRequests, retryAfterSec: 0 };
    }

    const cutoff = now - this.windowMs;
    const timestamps = this.buckets.get(key) ?? [];
    const active = timestamps.filter((ts) => ts > cutoff);

    if (active.length >= this.maxRequests) {
      this.buckets.set(key, active);
      const oldest = active[0] ?? now;
      const retryAfterMs = Math.max(1000, oldest + this.windowMs - now);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec: Math.ceil(retryAfterMs / 1000),
      };
    }

    active.push(now);
    this.buckets.set(key, active);

    if (this.buckets.size > this.maxKeys) {
      this.prune(now);
    }

    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - active.length),
      retryAfterSec: 0,
    };
  }

  reset(key?: string): void {
    if (key) {
      this.buckets.delete(key);
    } else {
      this.buckets.clear();
    }
  }

  private prune(now: number): void {
    const cutoff = now - this.windowMs;
    for (const [k, list] of this.buckets.entries()) {
      const kept = list.filter((ts) => ts > cutoff);
      if (kept.length === 0) {
        this.buckets.delete(k);
      } else {
        this.buckets.set(k, kept);
      }
    }
  }
}
