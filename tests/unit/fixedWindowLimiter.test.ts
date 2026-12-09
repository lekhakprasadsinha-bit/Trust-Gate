// Built with Antigravity IDE
import { expect, it, beforeEach } from "vitest";
import { FixedWindowLimiter } from "../../src/server/lib/fixedWindowLimiter.js";
let time = 0,
  limiter: FixedWindowLimiter;
beforeEach(() => {
  time = 0;
  limiter = new FixedWindowLimiter({ limit: 2, windowMs: 2000, maxKeys: 2, now: () => time });
});
it("admits first", () => {
  expect(limiter.hit("a").allowed).toBe(true);
});
it("counts remaining", () => {
  expect(limiter.hit("a").remaining).toBe(1);
});
it("admits final slot", () => {
  limiter.hit("a");
  expect(limiter.hit("a").remaining).toBe(0);
});
it("rejects excess", () => {
  limiter.hit("a");
  limiter.hit("a");
  expect(limiter.hit("a").allowed).toBe(false);
});
it("rounds retry upward", () => {
  limiter.hit("a");
  time = 999;
  expect(limiter.hit("a").retryAfterSeconds).toBe(2);
});
it("resets expired bucket", () => {
  limiter.hit("a");
  time = 2000;
  expect(limiter.hit("a").remaining).toBe(1);
});
it("preserves active limits and shares a bounded overflow bucket", () => {
  for (const key of ["a", "b", "a", "c", "d"]) limiter.hit(key);
  expect(limiter.hit("a").allowed).toBe(false);
  expect(limiter.hit("e").allowed).toBe(false);
  time = 2000;
  expect(limiter.hit("e").allowed).toBe(true);
});
it("keeps fresh buckets when pruning", () => {
  limiter.hit("a");
  time = 1000;
  limiter.hit("b");
  time = 2000;
  limiter.hit("c");
  expect(limiter.hit("b").remaining).toBe(0);
});
