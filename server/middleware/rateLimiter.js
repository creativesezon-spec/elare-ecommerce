/**
 * In-memory sliding-window rate limiter middleware.
 * Note: For multi-instance horizontal scaling, back this store with Redis.
 */
export function createRateLimiter({
  windowMs = 60_000,
  maxRequests = 60,
  message = 'Too many requests. Please slow down and try again shortly.',
  keyGenerator = (req) => req.ip || req.socket?.remoteAddress || 'unknown',
} = {}) {
  const buckets = new Map();

  // Periodic cleanup of expired timestamps
  const cleanupTimer = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [key, timestamps] of buckets.entries()) {
      const fresh = timestamps.filter((t) => t > cutoff);
      if (fresh.length === 0) {
        buckets.delete(key);
      } else {
        buckets.set(key, fresh);
      }
    }
  }, Math.max(windowMs, 30_000));
  cleanupTimer.unref?.();

  return function rateLimiter(req, res, next) {
    const now = Date.now();
    const cutoff = now - windowMs;
    const key = keyGenerator(req);
    const prev = buckets.get(key) || [];
    const recent = prev.filter((t) => t > cutoff);

    if (recent.length >= maxRequests) {
      const oldest = recent[0];
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((oldest + windowMs - now) / 1000)
      );
      res.set('Retry-After', String(retryAfterSeconds));
      return res.status(429).json({
        error: message,
        retryAfterSeconds,
      });
    }

    recent.push(now);
    buckets.set(key, recent);
    return next();
  };
}

export const authRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 25,
  message:
    'Too many authentication requests from your network. Please wait a minute before trying again.',
});

export const apiRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 180,
  message: 'Rate limit exceeded. Please wait briefly before continuing.',
});
