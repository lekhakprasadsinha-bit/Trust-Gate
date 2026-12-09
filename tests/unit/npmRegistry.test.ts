// Built with Antigravity IDE
import { afterEach, expect, it, vi } from "vitest";
import { createNpmRegistryClient } from "../../src/server/services/npmRegistry.js";
afterEach(() => vi.useRealTimers());
function setup(
  fetchFn: typeof fetch,
  opts: Partial<Parameters<typeof createNpmRegistryClient>[0]> = {},
) {
  return createNpmRegistryClient({ fetchFn, now: Date.now, ...opts });
}
const name = "sample-module-xyz";
async function lookup(response: Response) {
  return (await setup(() => Promise.resolve(response)).lookupMany([name])).get(name);
}
it("encodes scoped slash and refuses redirects", async () => {
  const fn = vi.fn<typeof fetch>(() => Promise.resolve(Response.json({})));
  await setup(fn).lookupMany(["@example/sample"]);
  expect(fn).toHaveBeenCalledWith(
    "https://registry.npmjs.org/@example%2Fsample",
    expect.objectContaining({
      redirect: "error",
      headers: expect.objectContaining({ Accept: "application/json" }) as unknown,
    }),
  );
});
it("rejects invalid names without fetching", async () => {
  const fn = vi.fn<typeof fetch>();
  expect((await setup(fn).lookupMany(["/bad"])).get("/bad")).toBe("unknown");
  expect(fn).not.toHaveBeenCalled();
});
it("uses popular list", async () => {
  const fn = vi.fn<typeof fetch>();
  expect((await setup(fn).lookupMany(["react"])).get("react")).toEqual({ exists: true });
  expect(fn).not.toHaveBeenCalled();
});
it("recognizes missing package", async () => {
  expect(await lookup(new Response(null, { status: 404 }))).toEqual({ exists: false });
});
it("uses creation date", async () => {
  const created = "2025-01-01T00:00:00Z";
  expect(await lookup(Response.json({ time: { created } }))).toEqual({
    exists: true,
    createdAt: created,
  });
});
it("ignores invalid creation date", async () => {
  expect(await lookup(Response.json({ time: { created: "invalid" } }))).toEqual({ exists: true });
});
it("rejects malformed JSON", async () => {
  expect(await lookup(new Response("{"))).toBe("unknown");
});
it("rejects oversized advertised body", async () => {
  expect(await lookup(new Response("{}", { headers: { "content-length": "2100000" } }))).toBe(
    "unknown",
  );
});
it("rejects oversized actual body", async () => {
  expect(await lookup(new Response(new Uint8Array(2100000)))).toBe("unknown");
});
it("handles registry failure", async () => {
  expect(await lookup(new Response(null, { status: 503 }))).toBe("unknown");
});
it("handles network rejection", async () => {
  expect((await setup(() => Promise.reject(new TypeError())).lookupMany([name])).get(name)).toBe(
    "unknown",
  );
});
it("aborts a stalled request", async () => {
  vi.useFakeTimers();
  let signal: AbortSignal | null | undefined;
  const task = setup(
    (_, options) => {
      signal = options?.signal;
      return new Promise(() => undefined);
    },
    { timeoutMs: 10 },
  ).lookupMany([name]);
  await vi.advanceTimersByTimeAsync(10);
  expect((await task).get(name)).toBe("unknown");
  expect(signal?.aborted).toBe(true);
});
it("bounds whole batch", async () => {
  vi.useFakeTimers();
  const fn = vi.fn<typeof fetch>(() => new Promise(() => undefined));
  const task = setup(fn, { concurrency: 1, totalBudgetMs: 5, timeoutMs: 20 }).lookupMany([
    "p-one",
    "p-two",
  ]);
  await vi.advanceTimersByTimeAsync(5);
  expect([...(await task).values()]).toEqual(["unknown", "unknown"]);
  await vi.advanceTimersByTimeAsync(20);
  expect(fn).toHaveBeenCalledTimes(1);
});
it("limits simultaneous fetches", async () => {
  let active = 0,
    peak = 0;
  await setup(
    async () => {
      peak = Math.max(peak, ++active);
      await Promise.resolve();
      active--;
      return Response.json({});
    },
    { concurrency: 2 },
  ).lookupMany(["p-one", "p-two", "p-three"]);
  expect(peak).toBe(2);
});
it("reuses positive cache until expiry", async () => {
  let t = 0;
  const fn = vi.fn<typeof fetch>(() => Promise.resolve(Response.json({}))),
    client = setup(fn, { now: () => t });
  await client.lookupMany([name]);
  t = 599999;
  await client.lookupMany([name]);
  expect(fn).toHaveBeenCalledTimes(1);
  t++;
  await client.lookupMany([name]);
  expect(fn).toHaveBeenCalledTimes(2);
});
it("expires unknown results sooner", async () => {
  let t = 0;
  const fn = vi.fn<typeof fetch>(() => Promise.resolve(new Response(null, { status: 500 }))),
    client = setup(fn, { now: () => t });
  await client.lookupMany([name]);
  await client.lookupMany([name]);
  t = 60000;
  await client.lookupMany([name]);
  expect(fn).toHaveBeenCalledTimes(2);
});
it("shares in-flight requests", async () => {
  const fn = vi.fn<typeof fetch>(() => Promise.resolve(Response.json({}))),
    client = setup(fn);
  await Promise.all([client.lookupMany([name]), client.lookupMany([name, name])]);
  expect(fn).toHaveBeenCalledTimes(1);
});
it("caps names", async () => {
  const fn = vi.fn<typeof fetch>(() => Promise.resolve(Response.json({})));
  const results = await setup(fn, { maxNames: 1 }).lookupMany(["p-one", "p-two"]);
  expect(results.get("p-two")).toBe("unknown");
  expect(fn).toHaveBeenCalledTimes(1);
});

it("keeps credential-shaped package names off the network", async () => {
  const fn = vi.fn<typeof fetch>();
  const name = ["xo", "xb-", "12ab".repeat(6)].join("");
  expect((await setup(fn).lookupMany([name])).get(name)).toBe("unknown");
  expect(fn).not.toHaveBeenCalled();
});
