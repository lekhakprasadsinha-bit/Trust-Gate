// Built with Antigravity IDE
import { safePath as isReviewPath } from "../../src/server/prompts/reviewPrompt.js";
import { afterEach, expect, it, vi } from "vitest";
import { createApp } from "../../src/server/app.js";
import { loadEnv } from "../../src/server/config/env.js";
import {
  createReviewGeneration,
  type Generate,
} from "../../src/server/services/reviewGeneration.js";
import { createLogger } from "../../src/server/services/logger.js";
import { googleApiKey, privateKeyHeader } from "../fixtures/fakeSecrets.js";
afterEach(() => vi.useRealTimers());
const clean = "diff --git a/notes.md b/notes.md\n@@ -0,0 +1 @@\n+hello";
const good = JSON.stringify({
  summary: "Check boundary conditions.",
  findings: [],
  fixes: [],
  tests: [],
});
function harness(generate: Generate, overrides: Record<string, string> = {}) {
  const config = loadEnv({
    GEMINI_API_KEY: "placeholder",
    GEMINI_MODEL: "primary",
    GEMINI_FALLBACK_MODEL: "backup",
    NPM_LOOKUP_ENABLED: "false",
    ...overrides,
  });
  const lines: string[] = [];
  const reviewer = createReviewGeneration(config, generate);
  const app = createApp({
    config,
    reviewer,
    logger: createLogger({ level: "info", write: (s) => lines.push(s) }),
  });
  const post = (diff = clean, mode = "full") =>
    app.request("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ diff, mode }),
    });
  return { app, post, lines };
}
it("makes one generation on success", async () => {
  const generate = vi.fn<Generate>().mockResolvedValue(good);
  const { post } = harness(generate);
  expect(await (await post()).json()).toMatchObject({
    trustScore: 100,
    verdict: "merge",
    ai: { status: "ok", summary: "Check boundary conditions." },
  });
  expect(generate).toHaveBeenCalledTimes(1);
});
it("uses no generation for rules, health or capabilities", async () => {
  const generate = vi.fn<Generate>();
  const { app, post } = harness(generate);
  await app.request("/api/health");
  expect(await (await app.request("/api/capabilities")).json()).toMatchObject({
    aiAvailable: true,
  });
  expect(await (await post(clean, "rules")).json()).toMatchObject({ ai: { status: "skipped" } });
  expect(generate).not.toHaveBeenCalled();
});
it("missing credentials disable reviews", async () => {
  const generate = vi.fn<Generate>();
  const { post, app } = harness(generate, { GEMINI_API_KEY: "" });
  expect(await (await app.request("/api/capabilities")).json()).toMatchObject({
    aiAvailable: false,
  });
  expect(await (await post()).json()).toMatchObject({ ai: { status: "unavailable" } });
  expect(generate).not.toHaveBeenCalled();
});
it.each([404, 429, 500, 503])("uses one fallback for %i", async (status) => {
  const generate = vi.fn<Generate>().mockRejectedValueOnce({ status }).mockResolvedValue(good);
  const { post } = harness(generate);
  expect(await (await post()).json()).toMatchObject({ ai: { status: "ok" } });
  expect(generate.mock.calls.map(([request]) => request.model)).toEqual(["primary", "backup"]);
});
it.each([400, 401, 403])("skips fallback on %i and sanitizes errors", async (status) => {
  const generate = vi.fn<Generate>().mockRejectedValue({ status, message: googleApiKey() });
  const { lines, post } = harness(generate);
  expect(await (await post()).json()).toMatchObject({ ai: { status: "unavailable" } });
  expect(generate).toHaveBeenCalledTimes(1);
  expect(lines.join("")).not.toContain(googleApiKey());
  expect(lines.join("")).toContain("ReviewRejected");
});
it.each([{ GEMINI_FALLBACK_MODEL: "primary" }, { AI_GLOBAL_PER_MINUTE: "1" }])(
  "limits fallback %#",
  async (config) => {
    const generate = vi.fn<Generate>().mockRejectedValue({ status: 503 });
    const { post } = harness(generate, config);
    expect(await (await post()).json()).toMatchObject({ ai: { status: "unavailable" } });
    expect(generate).toHaveBeenCalledTimes(1);
  },
);
it("accounts for two failed attempts", async () => {
  const generate = vi.fn<Generate>().mockRejectedValue(new TypeError());
  const { post } = harness(generate, { AI_GLOBAL_PER_MINUTE: "2" });
  expect(await (await post()).json()).toMatchObject({ ai: { status: "unavailable" } });
  expect(await (await post()).json()).toMatchObject({ ai: { status: "skipped" } });
  expect(generate).toHaveBeenCalledTimes(2);
});
it("cancels stalled generation at shared deadline", async () => {
  vi.useFakeTimers();
  const generate = vi.fn<Generate>(() => new Promise(() => undefined));
  const { post } = harness(generate);
  const task = post();
  await vi.advanceTimersByTimeAsync(12000);
  expect(await (await task).json()).toMatchObject({ ai: { status: "unavailable" } });
  expect(generate.mock.calls[0]?.[0].signal.aborted).toBe(true);
});
it("keeps critical rule decision after contradictory output", async () => {
  const generate = vi
    .fn<Generate>()
    .mockResolvedValue(JSON.stringify({ verdict: "merge", trustScore: 100 }));
  const { post } = harness(generate);
  const diff = clean.replace("+hello", "+" + googleApiKey());
  const rules: unknown = await (await post(diff, "rules")).json();
  const full: unknown = await (await post(diff)).json();
  expect(full).toMatchObject({ verdict: "block", ai: { status: "unavailable" } });
  expect(rules).toMatchObject({ verdict: "block" });
  if (!rules || typeof rules !== "object" || !("findings" in rules) || !("trustScore" in rules))
    throw Error();
  expect(full).toMatchObject({ findings: rules.findings, trustScore: rules.trustScore });
  expect(generate).toHaveBeenCalledTimes(1);
});

it.each([
  ".env",
  "config/.env.production",
  ".git/config",
  "keys/.ssh/id_rsa",
  ".aws/credentials",
  ".npmrc",
])("omits sensitive file %s from advisory context", (file) => {
  expect(isReviewPath(file)).toBe(false);
});

it("cancels pending generation without using a fallback", async () => {
  const caller = new AbortController();
  const generate = vi.fn<Generate>(({ signal }) => {
    caller.abort();
    expect(signal.aborted).toBe(true);
    return Promise.reject(new TypeError("canceled"));
  });
  const { app } = harness(generate);
  const response = await app.request("/api/analyze", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ diff: clean }),
    signal: caller.signal,
  });
  expect(await response.json()).toMatchObject({ ai: { status: "unavailable" }, trustScore: 100 });
  expect(generate).toHaveBeenCalledTimes(1);
});

it("withholds a changed key body when the delimiter appears only in hunk context", async () => {
  const generate = vi.fn<Generate>().mockResolvedValue(good);
  const body = "MIIEow".repeat(8);
  const pem = [
    "diff --git a/key.txt b/key.txt",
    "@@ -1 +1,2 @@",
    " " + privateKeyHeader(),
    "+" + body,
  ].join("\n");
  const response = await harness(generate).post(pem + "\n" + clean);
  expect(response.status).toBe(200);
  expect(generate).toHaveBeenCalledTimes(1);
  expect(generate.mock.calls[0]?.[0].contents).not.toContain(body);
});
