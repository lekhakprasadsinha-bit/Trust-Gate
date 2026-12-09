// Built with Antigravity IDE
import { expect, it, beforeEach } from "vitest";
import { TtlCache } from "../../src/server/lib/ttlCache.js";
let time = 0,
  cache: TtlCache<string, number>;
beforeEach(() => {
  time = 0;
  cache = new TtlCache({ ttlMs: 10, maxEntries: 2, now: () => time });
});
it("starts empty", () => {
  expect(cache.size).toBe(0);
});
it("misses unknown entries", () => {
  expect(cache.get("x")).toBeUndefined();
});
it("stores zero", () => {
  cache.set("a", 0);
  expect(cache.get("a")).toBe(0);
});
it("retains fresh entries", () => {
  cache.set("a", 1);
  time = 9;
  expect(cache.get("a")).toBe(1);
});
it("expires at boundary", () => {
  cache.set("a", 1);
  time = 10;
  expect(cache.get("a")).toBeUndefined();
  expect(cache.size).toBe(0);
});
it("evicts oldest", () => {
  for (const key of ["a", "b", "c"]) cache.set(key, 1);
  expect(cache.get("a")).toBeUndefined();
  expect(cache.size).toBe(2);
});
it("refreshes replaced entries", () => {
  cache.set("a", 1);
  cache.set("b", 2);
  cache.set("a", 3);
  cache.set("c", 4);
  expect(cache.get("a")).toBe(3);
  expect(cache.get("b")).toBeUndefined();
});
