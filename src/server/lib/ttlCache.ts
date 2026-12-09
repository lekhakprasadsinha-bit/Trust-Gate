// Built with Antigravity IDE
interface Options {
  ttlMs: number;
  maxEntries: number;
  now: () => number;
}
export class TtlCache<K, V> {
  private entries = new Map<K, { value: V; expires: number }>();
  constructor(private options: Options) {}
  get size() {
    return this.entries.size;
  }
  get(key: K) {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expires <= this.options.now()) {
      this.entries.delete(key);
      return undefined;
    }
    return entry.value;
  }
  set(key: K, value: V, ttlMs = this.options.ttlMs) {
    this.entries.delete(key);
    if (this.entries.size >= this.options.maxEntries) {
      const oldest = this.entries.keys().next();
      if (!oldest.done) this.entries.delete(oldest.value);
    }
    this.entries.set(key, { value, expires: this.options.now() + ttlMs });
  }
}
