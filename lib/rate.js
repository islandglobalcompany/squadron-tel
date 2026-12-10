// lib/rate.js — small best-effort per-instance rate limiter. It cannot stop a
// determined attacker across many instances; it stops accidental loops and
// casual abuse of the paid AI endpoints.

const buckets = new Map();

export function clientIp(req) {
  return String((req.headers && (req.headers['x-forwarded-for'] || req.headers['x-real-ip'])) || 'unknown')
    .split(',')[0]
    .trim();
}

// Returns true when the caller is over the limit.
export function limited(key, max, windowMs = 60000, now = Date.now()) {
  let b = buckets.get(key);
  if (!b || now - b.start >= windowMs) {
    b = { start: now, n: 0 };
    buckets.set(key, b);
  }
  b.n += 1;
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) if (now - v.start >= windowMs) buckets.delete(k);
  }
  return b.n > max;
}

export function resetRate() {
  buckets.clear();
}
