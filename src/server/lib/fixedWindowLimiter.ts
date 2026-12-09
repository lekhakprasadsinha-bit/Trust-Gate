// Built with Antigravity IDE
interface Options {
  limit: number;
  windowMs: number;
  maxKeys: number;
  now: () => number;
}
export class FixedWindowLimiter {
  private buckets = new Map<string, { count: number; end: number }>();
  private overflow?: { count: number; end: number };
  constructor(private options: Options) {}
  hit(key: string) {
    const { now, limit, windowMs, maxKeys } = this.options;
    const time = now();
    let bucket = this.buckets.get(key);
    if (!bucket || bucket.end <= time) {
      this.buckets.delete(key);
      if (this.buckets.size >= maxKeys) {
        for (const [k, b] of this.buckets) {
          if (b.end > time) break;
          this.buckets.delete(k);
        }
      }
      bucket = { count: 0, end: time + windowMs };
      if (this.buckets.size < maxKeys) this.buckets.set(key, bucket);
      else {
        if (!this.overflow || this.overflow.end <= time) this.overflow = bucket;
        bucket = this.overflow;
      }
    }
    const allowed = bucket.count < limit;
    if (allowed) bucket.count++;
    return {
      allowed,
      remaining: limit - bucket.count,
      retryAfterSeconds: Math.ceil((bucket.end - time) / 1000),
    };
  }
}
