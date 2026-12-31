/**
 * Bounded sliding-window rate limiter with periodic stale-bucket pruning.
 * Injectable clock supports deterministic unit tests without sleeping.
 */
export class RateLimiter {
  private readonly buckets = new Map<string, number[]>();
  private lastPruneMs = 0;

  constructor(
    private readonly maxRequests: number,
    private readonly windowMs: number,
    private readonly maxBuckets = 5000,
    private readonly nowFn: () => number = () => Date.now()
  ) {}

  allow(key: string): boolean {
    const now = this.nowFn();
    const cutoff = now - this.windowMs;
    const prev = this.buckets.get(key);
    const list = prev ? prev.filter((ts) => ts > cutoff) : [];

    if (list.length >= this.maxRequests) {
      this.buckets.set(key, list);
      this.maybePrune(now, cutoff);
      return false;
    }

    list.push(now);
    this.buckets.set(key, list);
    this.maybePrune(now, cutoff);
    return true;
  }

  get size(): number {
    return this.buckets.size;
  }

  private maybePrune(now: number, cutoff: number): void {
    if (this.buckets.size <= this.maxBuckets && now - this.lastPruneMs < this.windowMs) {
      return;
    }
    this.lastPruneMs = now;
    for (const [k, v] of this.buckets.entries()) {
      const fresh = v.filter((ts) => ts > cutoff);
      if (fresh.length === 0) {
        this.buckets.delete(k);
      } else if (fresh.length !== v.length) {
        this.buckets.set(k, fresh);
      }
    }
  }
}
