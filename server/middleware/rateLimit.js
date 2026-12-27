/**
 * Sliding-window in-memory rate limiter.
 * Default for fan chat (M5): 5 messages per 10 seconds per user.
 */
export function createSlidingWindowRateLimiter({ maxRequests = 5, windowMs = 10000 } = {}) {
  const buckets = new Map(); // key -> number[] (timestamps in ms)

  // Occasional cleanup to prevent unbounded growth
  const cleanup = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [key, stamps] of buckets.entries()) {
      const fresh = stamps.filter((t) => t > cutoff);
      if (fresh.length === 0) buckets.delete(key);
      else buckets.set(key, fresh);
    }
  }, Math.max(windowMs * 2, 30000));
  cleanup.unref?.();

  function check(key) {
    const now = Date.now();
    const cutoff = now - windowMs;
    const stamps = (buckets.get(key) || []).filter((t) => t > cutoff);

    if (stamps.length >= maxRequests) {
      const oldest = stamps[0];
      const retryAfterMs = Math.max(100, oldest + windowMs - now);
      buckets.set(key, stamps);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec: Math.ceil(retryAfterMs / 1000),
      };
    }

    stamps.push(now);
    buckets.set(key, stamps);
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - stamps.length),
      retryAfterSec: 0,
    };
  }

  return { check };
}
