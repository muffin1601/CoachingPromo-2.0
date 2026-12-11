// Fixed-window in-memory rate limiter. Adequate for a single API process; use a
// shared store (e.g. Redis) if the API is ever scaled horizontally.
const { clientIp } = require('./util');

const buckets = new Map();
let lastSweep = Date.now();

function rateLimit({ key, windowMs, max, message = 'Too many requests. Please try again shortly.' }) {
  return (req, res, next) => {
    if (process.env.NETWORK_DISABLE_RATE_LIMIT === 'true') return next();
    const now = Date.now();
    if (now - lastSweep > 60000) {
      for (const [id, bucket] of buckets) if (bucket.reset < now) buckets.delete(id);
      lastSweep = now;
    }
    const id = `${key}:${clientIp(req)}`;
    let bucket = buckets.get(id);
    if (!bucket || bucket.reset < now) { bucket = { count: 0, reset: now + windowMs }; buckets.set(id, bucket); }
    bucket.count += 1;
    if (bucket.count > max) {
      res.setHeader('Retry-After', Math.ceil((bucket.reset - now) / 1000));
      return res.status(429).json({ message });
    }
    return next();
  };
}
rateLimit.reset = () => buckets.clear();
module.exports = rateLimit;
