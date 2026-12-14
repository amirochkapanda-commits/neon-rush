export class FixedWindowRateLimiter {
  constructor({ limit, windowMs, maxKeys = 10_000, clock = () => Date.now() }) {
    if (!Number.isSafeInteger(limit) || limit < 1) {
      throw new TypeError("limit must be a positive safe integer");
    }
    if (!Number.isSafeInteger(windowMs) || windowMs < 1) {
      throw new TypeError("windowMs must be a positive safe integer");
    }
    if (!Number.isSafeInteger(maxKeys) || maxKeys < 1) {
      throw new TypeError("maxKeys must be a positive safe integer");
    }
    if (typeof clock !== "function") throw new TypeError("clock must be a function");

    this.limit = limit;
    this.windowMs = windowMs;
    this.maxKeys = maxKeys;
    this.clock = clock;
    this.buckets = new Map();
    this.nextSweepAt = 0;
  }

  consume(key) {
    if (typeof key !== "string" || key.length === 0 || key.length > 256) {
      throw new TypeError("key must be a non-empty string of at most 256 characters");
    }

    const now = this.clock();
    if (!Number.isFinite(now)) throw new TypeError("clock must return a finite timestamp");

    if (now >= this.nextSweepAt || this.buckets.size >= this.maxKeys) {
      for (const [entryKey, entry] of this.buckets) {
        if (entry.resetAt <= now) this.buckets.delete(entryKey);
      }
      this.nextSweepAt = now + Math.min(this.windowMs, 10_000);
    }

    let bucket = this.buckets.get(key);
    if (!bucket || now >= bucket.resetAt) {
      if (!bucket && this.buckets.size >= this.maxKeys) {
        return { allowed: false, remaining: 0, retryAfterSeconds: 1, reason: "capacity" };
      }
      bucket = { count: 0, resetAt: now + this.windowMs };
      this.buckets.set(key, bucket);
    }

    if (bucket.count >= this.limit) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
        reason: "rate"
      };
    }

    bucket.count += 1;
    return {
      allowed: true,
      remaining: this.limit - bucket.count,
      retryAfterSeconds: 0,
      reason: null
    };
  }

  get keyCount() {
    return this.buckets.size;
  }
}
