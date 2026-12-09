// Built with Antigravity IDE
import type { GenerateContentParameters, GoogleGenAIOptions } from "@google/genai";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApp } from "../../src/server/app.js";
import { loadEnv } from "../../src/server/config/env.js";
import { googleApiKey } from "../fixtures/fakeSecrets.js";
const sdk = vi.hoisted(() => ({
  generate: vi.fn<(request: GenerateContentParameters) => Promise<unknown>>(),
  construct: vi.fn<(options: GoogleGenAIOptions) => void>(),
}));
vi.mock("@google/genai", () => ({
  FinishReason: { STOP: "STOP" },
  GoogleGenAI: class {
    readonly models = { generateContent: sdk.generate };
    constructor(options: GoogleGenAIOptions) {
      sdk.construct(options);
    }
  },
}));
beforeEach(() => {
  vi.resetAllMocks();
});
afterEach(() => {
  vi.useRealTimers();
});
const summary = "Review the changed documentation.";
const valid = JSON.stringify({ summary, findings: [], fixes: [], tests: [] });
function candidate(text = valid, finishReason = "STOP") {
  return {
    candidates: [
      { finishReason, content: { parts: [{ thought: true, text: "hidden" }, { text }] } },
    ],
  };
}
function setup(env: Record<string, string> = {}) {
  const config = loadEnv({ GEMINI_API_KEY: "placeholder", NPM_LOOKUP_ENABLED: "false", ...env });
  const app = createApp({ config, logger: () => undefined });
  const post = (line = "hello", mode = "full") =>
    app.request("/api/analyze", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        mode,
        diff: "diff --git a/notes.md b/notes.md\n@@ -0,0 +1 @@\n+" + line,
      }),
    });
  return { app, config, post };
}
it("wires the default client to a single bounded JSON request", async () => {
  sdk.generate.mockResolvedValue(candidate());
  const { post, config } = setup();
  const res = await post();
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({
    ai: { status: "ok", summary },
    trustScore: 100,
    verdict: "merge",
    findings: [],
  });
  expect(sdk.construct.mock.calls[0]?.[0]).toMatchObject({
    enterprise: false,
    httpOptions: { retryOptions: { attempts: 1 } },
  });
  expect(sdk.generate).toHaveBeenCalledTimes(1);
  const request = sdk.generate.mock.calls[0]?.[0];
  expect(request?.model).toBe(config.GEMINI_MODEL);
  expect(request?.config?.responseMimeType).toBe("application/json");
  expect(request?.config?.systemInstruction).not.toContain("hello");
  expect(request?.contents).toContain("hello");
  expect(request?.config?.tools).toBeUndefined();
  expect(request?.config?.responseSchema).toBeUndefined();
});
it("redacts secrets before transmission and retains critical rule verdicts", async () => {
  const secret = googleApiKey();
  sdk.generate.mockResolvedValue(candidate(JSON.stringify({ trustScore: 100, verdict: "merge" })));
  const result = await setup().post(secret);
  expect(await result.json()).toMatchObject({ verdict: "block", ai: { status: "unavailable" } });
  expect(sdk.generate.mock.calls[0]?.[0].contents).not.toContain(secret);
});
it.each([401, 403])("rejects authentication failure %i without fallback", async (status) => {
  sdk.generate.mockRejectedValue({ status });
  expect(await (await setup().post()).json()).toMatchObject({
    ai: { status: "unavailable" },
    verdict: "merge",
  });
  expect(sdk.generate).toHaveBeenCalledTimes(1);
});
it("charges the configured fallback against the global limit", async () => {
  sdk.generate.mockRejectedValueOnce({ status: 429 }).mockResolvedValueOnce(candidate());
  const { post, config } = setup({ AI_GLOBAL_PER_MINUTE: "2" });
  expect(await (await post()).json()).toMatchObject({ ai: { status: "ok" } });
  expect(sdk.generate.mock.calls.map(([p]) => p.model)).toEqual([
    config.GEMINI_MODEL,
    config.GEMINI_FALLBACK_MODEL,
  ]);
  expect(await (await post()).json()).toMatchObject({ ai: { status: "skipped" } });
  expect(sdk.generate).toHaveBeenCalledTimes(2);
});
it.each([
  candidate("{"),
  candidate(valid, "MAX_TOKENS"),
  { promptFeedback: { blockReason: "SAFETY" } },
  { candidates: [] },
])("rejects incomplete or invalid response %#", async (response) => {
  sdk.generate.mockResolvedValue(response);
  expect(await (await setup().post()).json()).toMatchObject({
    ai: { status: "unavailable" },
    trustScore: 100,
  });
  expect(sdk.generate).toHaveBeenCalledTimes(1);
});
it("passes a shared cancellation signal to a stalled fallback", async () => {
  vi.useFakeTimers();
  sdk.generate
    .mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          setTimeout(() => {
            reject(new TypeError());
          }, 5000);
        }),
    )
    .mockImplementationOnce(() => new Promise(() => undefined));
  const task = setup().post();
  await vi.advanceTimersByTimeAsync(12000);
  const signals = sdk.generate.mock.calls.map(([p]) => p.config?.abortSignal);
  expect(signals).toHaveLength(2);
  expect(signals[0]).toBe(signals[1]);
  expect(signals[1]?.aborted).toBe(true);
  expect(await (await task).json()).toMatchObject({ ai: { status: "unavailable" } });
});
it("describes local availability without a generation request", async () => {
  const { app, post } = setup();
  expect(await (await app.request("/api/capabilities")).json()).toMatchObject({
    aiAvailable: true,
  });
  await post("hello", "rules");
  expect(sdk.generate).not.toHaveBeenCalled();
});
it("disables external review for missing configuration or initialization failure", async () => {
  const absent = setup({ GEMINI_API_KEY: "" });
  expect(await (await absent.app.request("/api/capabilities")).json()).toMatchObject({
    aiAvailable: false,
  });
  expect(sdk.construct).not.toHaveBeenCalled();
  sdk.construct.mockImplementationOnce(() => {
    throw Error();
  });
  const unavailable = setup();
  expect(await (await unavailable.post()).json()).toMatchObject({ ai: { status: "unavailable" } });
  expect(sdk.generate).not.toHaveBeenCalled();
});
