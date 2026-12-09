// Built with Antigravity IDE
import { expect, it, vi } from "vitest";
import { createApp, type AppDeps } from "../../src/server/app.js";
import { loadEnv } from "../../src/server/config/env.js";
import { googleApiKey } from "../fixtures/fakeSecrets.js";
import { createDisabledReviewer } from "../../src/server/services/aiReviewer.js";
const diff = (path = "notes.md", line = "hello") =>
  "diff --git a/" + path + " b/" + path + "\n@@ -0,0 +1 @@\n+" + line;
const clean = diff();
function harness(deps: AppDeps = {}) {
  const app = createApp({
    config: loadEnv({}),
    logger: () => undefined,
    registry: { lookupMany: () => Promise.resolve(new Map()) },
    ...deps,
  });
  const post = (value: unknown, ip = "192.0.2.1") =>
    app.request("/api/analyze", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": ip },
      body: JSON.stringify(value),
    });
  return { app, post };
}
it("returns rules result", async () => {
  const r = await harness().post({ diff: clean, mode: "rules" });
  expect(await r.json()).toMatchObject({
    verdict: "merge",
    trustScore: 100,
    findings: [],
    ai: { status: "skipped" },
    files: expect.any(Array) as unknown,
    meta: { detectorsRun: expect.any(Array) as unknown },
  });
});
it.each([
  {},
  null,
  [],
  { diff: "" },
  { diff: 1 },
  { diff: clean, mode: "bad" },
  { diff: clean, extra: 1 },
  { diff: "x".repeat(200001) },
])("rejects invalid request %#", async (value) => {
  const r = await harness().post(value);
  expect(r.status).toBe(400);
  expect(await r.json()).toMatchObject({ error: { code: "INVALID_REQUEST" } });
});
it("accepts exactly 200000 characters", async () => {
  expect((await harness().post({ diff: clean.padEnd(200000) })).status).toBe(200);
});
it("rejects large body", async () => {
  expect((await harness().post({ diff: "x".repeat(1048576) })).status).toBe(413);
});
it("rejects wrong content type", async () => {
  expect((await harness().app.request("/api/analyze", { method: "POST", body: "{}" })).status).toBe(
    415,
  );
});
it("rejects broken JSON", async () => {
  expect(
    (
      await harness().app.request("/api/analyze", {
        method: "POST",
        body: "{",
        headers: { "content-type": "application/json" },
      })
    ).status,
  ).toBe(400);
});
it.each(["GET", "PUT", "PATCH", "DELETE"])("rejects %s", async (method) => {
  const r = await harness().app.request("/api/analyze", { method });
  expect(r.status).toBe(405);
  expect(r.headers.get("allow")).toBe("POST");
});
it("rejects unknown route", async () => {
  expect((await harness().app.request("/api/missing")).status).toBe(404);
});
it("rejects missing diff", async () => {
  const r = await harness().post({ diff: "just text" });
  expect(r.status).toBe(422);
  expect(await r.json()).toMatchObject({ error: { code: "NO_DIFF" } });
});
it("rejects 301 files", async () => {
  const r = await harness().post({
    diff: Array.from({ length: 301 }, (_, i) => diff(String(i) + ".md")).join("\n"),
  });
  expect(r.status).toBe(422);
  expect(await r.json()).toMatchObject({ error: { code: "TOO_MANY_FILES" } });
});
it("ignores spoofed X-Forwarded-For headers by default on direct connections", async () => {
  const { post } = harness({
    config: loadEnv({ RATE_LIMIT_PER_MINUTE: "1" }),
    now: () => 0,
  });
  expect((await post({ diff: clean }, "192.0.2.1")).status).toBe(200);
  const denied = await post({ diff: clean }, "192.0.2.2");
  expect(denied.status).toBe(429);
  expect(denied.headers.get("retry-after")).toBe("60");
});
it("enforces client limit, ignores prefixes and resets with trusted proxy hops", async () => {
  let t = 0;
  const { post } = harness({
    config: loadEnv({ RATE_LIMIT_PER_MINUTE: "1", TRUST_PROXY_HOPS: "1" }),
    now: () => t,
  });
  expect((await post({ diff: clean }, "a, 192.0.2.1")).status).toBe(200);
  const denied = await post({ diff: clean }, "b, 192.0.2.1");
  expect(denied.status).toBe(429);
  expect(denied.headers.get("retry-after")).toBe("60");
  expect((await post({ diff: clean }, "192.0.2.2")).status).toBe(200);
  t = 60000;
  expect((await post({ diff: clean })).status).toBe(200);
});
it("extracts client IP across a 2-hop Cloud Run load balancer chain while blocking spoofed prefixes", async () => {
  const { post } = harness({
    config: loadEnv({ RATE_LIMIT_PER_MINUTE: "1", TRUST_PROXY_HOPS: "2" }),
    now: () => 0,
  });
  expect((await post({ diff: clean }, "203.0.113.10, 198.51.100.7, 35.191.0.1")).status).toBe(200);
  const denied = await post({ diff: clean }, "203.0.113.99, 198.51.100.7, 35.191.0.2");
  expect(denied.status).toBe(429);
  expect((await post({ diff: clean }, "198.51.100.8, 35.191.0.1")).status).toBe(200);
});
it("blocks a missing dependency", async () => {
  const r = await harness({
    registry: {
      lookupMany: (names) => Promise.resolve(new Map(names.map((n) => [n, { exists: false }]))),
    },
  }).post({ diff: diff("package.json", '"sample-module-xyz": "^1.0.0"') });
  expect(await r.json()).toMatchObject({ verdict: "block" });
});
it("blocks a leaked key", async () => {
  expect(await (await harness().post({ diff: diff("a.ts", googleApiKey()) })).json()).toMatchObject(
    { verdict: "block" },
  );
});
it.each(["true", "false"])(
  "reports unverified dependencies when lookups enabled = %s",
  async (enabled) => {
    const lookupMany = vi.fn(() => Promise.resolve(new Map()));
    const r = await harness({
      config: loadEnv({ NPM_LOOKUP_ENABLED: enabled }),
      registry: { lookupMany },
    }).post({ diff: diff("package.json", '"sample-module-xyz": "^1.0.0"') });
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({
      findings: [expect.objectContaining({ detector: "packages" })],
    });
    expect(lookupMany).toHaveBeenCalledTimes(enabled === "true" ? 1 : 0);
  },
);
it("skips unavailable reviewer", async () => {
  expect(await (await harness().post({ diff: clean })).json()).toMatchObject({
    ai: { status: "unavailable" },
  });
});
it("rules bypass reviewer", async () => {
  const review = vi.fn(createDisabledReviewer().review);
  await harness({ reviewer: { isAvailable: () => true, review } }).post({
    diff: clean,
    mode: "rules",
  });
  expect(review).not.toHaveBeenCalled();
});
it("recovers from reviewer failure", async () => {
  const { post } = harness({
    reviewer: {
      isAvailable: () => true,
      review: () => Promise.reject(Error()),
    },
  });
  expect(await (await post({ diff: clean })).json()).toMatchObject({
    ai: { status: "unavailable" },
  });
});
it("applies global budget across clients", async () => {
  const { post } = harness({
    config: loadEnv({ AI_GLOBAL_PER_MINUTE: "1", TRUST_PROXY_HOPS: "1" }),
    reviewer: { ...createDisabledReviewer(), isAvailable: () => true },
  });
  await post({ diff: clean });
  expect(await (await post({ diff: clean }, "192.0.2.2")).json()).toMatchObject({
    ai: { status: "skipped", summary: expect.stringContaining("capacity") as unknown },
  });
});
it("merges review without affecting score", async () => {
  const { post } = harness({
    reviewer: {
      isAvailable: () => true,
      review: () =>
        Promise.resolve({
          extraFindings: [
            {
              id: "review",
              detector: "packages",
              severity: "critical",
              confidence: "high",
              source: "rule",
              file: "notes.md",
              evidence: "",
              message: "check",
            },
          ],
          ai: { status: "ok", fixes: [{ findingId: "review", patch: "patch" }] },
        }),
    },
  });
  expect(await (await post({ diff: clean })).json()).toMatchObject({
    verdict: "merge",
    trustScore: 100,
    findings: [{ source: "ai" }],
    ai: { fixes: [{ findingId: "review" }] },
  });
});
it("hides unexpected failures", async () => {
  const r = await harness({
    registry: {
      lookupMany: () => Promise.reject(Error("private")),
    },
  }).post({ diff: clean });
  expect(r.status).toBe(500);
  expect(await r.text()).not.toContain("private");
});
it("describes capabilities", async () => {
  expect(await (await harness().app.request("/api/capabilities")).json()).toMatchObject({
    aiAvailable: false,
    npmLookups: true,
    limits: { maxFiles: 300, maxDiffChars: 200000 },
    detectors: expect.any(Array) as unknown,
    modelListUpdated: expect.any(String) as unknown,
  });
});
