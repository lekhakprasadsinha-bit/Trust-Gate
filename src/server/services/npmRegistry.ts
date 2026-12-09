// Built with Antigravity IDE
import { findSecrets } from "../../core/secretPatterns.js";
import { popularPackages } from "../../core/data/popularPackages.js";
import { isValidPackageName } from "../../core/detectors/packages.js";
import type { PackageLookup } from "../../core/types.js";
import { TtlCache } from "../lib/ttlCache.js";
const popular = new Set<string>(popularPackages.names);
const maxBytes = 2 * 1024 * 1024;
interface Options {
  fetchFn: typeof fetch;
  now: () => number;
  timeoutMs?: number;
  totalBudgetMs?: number;
  maxNames?: number;
  concurrency?: number;
  cache?: TtlCache<string, PackageLookup>;
  baseUrl?: string;
}
export interface Registry {
  lookupMany(names: string[]): Promise<Map<string, PackageLookup>>;
}
export const lookupStats = new WeakMap<
  Map<string, PackageLookup>,
  { npmLookups: number; cacheHits: number }
>();
async function readPackage(response: Response): Promise<PackageLookup> {
  if (response.status === 404) return { exists: false };
  if (
    response.status !== 200 ||
    Number(response.headers.get("content-length")) > maxBytes ||
    !response.body
  )
    return "unknown";
  const reader = response.body.getReader();
  let size = 0;
  let text = "";
  const decoder = new TextDecoder();
  try {
    let chunk = await reader.read();
    while (!chunk.done) {
      const { value } = chunk;

      size += value.byteLength;
      if (size > maxBytes) return "unknown";
      text += decoder.decode(value, { stream: true });
      chunk = await reader.read();
    }
    const data: unknown = JSON.parse(text + decoder.decode());
    if (typeof data !== "object" || !data || Array.isArray(data)) return "unknown";
    const created =
      "time" in data && data.time && typeof data.time === "object" && "created" in data.time
        ? data.time.created
        : undefined;
    return typeof created === "string" &&
      /^\d{4}-\d\d-\d\dT/.test(created) &&
      Number.isFinite(Date.parse(created))
      ? { exists: true, createdAt: created }
      : { exists: true };
  } finally {
    void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
/** Creates a bounded, deduplicated, TTL-cached client for verifying public npm packages. */
export function createNpmRegistryClient({
  fetchFn,
  now,
  timeoutMs = 3000,
  totalBudgetMs = 4000,
  maxNames = 50,
  concurrency = 6,
  cache = new TtlCache<string, PackageLookup>({ ttlMs: 600000, maxEntries: 500, now }),
  baseUrl = "https://registry.npmjs.org",
}: Options): Registry {
  const pending = new Map<string, Promise<PackageLookup>>();
  async function fetchName(name: string): Promise<PackageLookup> {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, timeoutMs);
    const aborted = new Promise<PackageLookup>((resolve) => {
      controller.signal.addEventListener(
        "abort",
        () => {
          resolve("unknown");
        },
        { once: true },
      );
    });
    try {
      return await Promise.race([
        aborted,
        fetchFn(baseUrl + "/" + name.replace("/", "%2F"), {
          headers: { Accept: "application/json", "User-Agent": "TrustGate/1" },
          redirect: "error",
          signal: controller.signal,
        }).then(readPackage),
      ]);
    } catch {
      return "unknown";
    } finally {
      clearTimeout(timer);
      controller.abort();
    }
  }
  return {
    async lookupMany(names) {
      const result = new Map<string, PackageLookup>();
      const stats = { npmLookups: 0, cacheHits: 0 };
      lookupStats.set(result, stats);
      const queue: string[] = [];
      for (const name of new Set(names)) {
        result.set(name, "unknown");
        if (!isValidPackageName(name) || findSecrets(name).length) continue;
        if (popular.has(name)) {
          result.set(name, { exists: true });
          continue;
        }
        if (queue.length < maxNames) queue.push(name);
      }
      let stopped = false,
        index = 0;
      const isStopped = () => stopped;
      const end = now() + totalBudgetMs;
      async function worker() {
        while (!isStopped() && now() < end && index < queue.length) {
          const name = queue[index++];
          if (name === undefined) break;
          const cached = cache.get(name);
          if (cached !== undefined) {
            stats.cacheHits++;
            result.set(name, cached);
            continue;
          }
          let task = pending.get(name);
          if (!task) {
            stats.npmLookups++;
            task = fetchName(name)
              .then((value) => {
                cache.set(name, value, value === "unknown" ? 60000 : 600000);
                return value;
              })
              .finally(() => pending.delete(name));
            pending.set(name, task);
          }
          const value = await task;
          if (!isStopped() && now() <= end) result.set(name, value);
        }
      }
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          Promise.all(Array.from({ length: Math.min(queue.length, concurrency) }, worker)),
          new Promise<void>((resolve) => {
            timer = setTimeout(resolve, totalBudgetMs);
          }),
        ]);
      } finally {
        stopped = true;
        clearTimeout(timer);
      }
      return result;
    },
  };
}
