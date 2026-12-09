// Built with Antigravity IDE
import { it, expect, vi } from "vitest";
import { createApp } from "../../src/server/app.js";
import { loadEnv } from "../../src/server/config/env.js";
import { cleanDiff } from "../../src/web/samples/diffs.js";
const url = "https://github.com/example/site/pull/12";
function setup(reply: () => Promise<Response>) {
  const fetchPr = vi.fn<typeof fetch>(reply);
  const app = createApp({ config: loadEnv({ LOG_LEVEL: "error" }), fetchPr });
  return {
    fetchPr,
    get: (value: string) => app.request("/api/public-pr?url=" + encodeURIComponent(value)),
  };
}
it("imports an anonymous diff from a fixed endpoint", async () => {
  const { get, fetchPr } = setup(() => Promise.resolve(new Response(cleanDiff)));
  expect(await (await get(url)).json()).toEqual({ reference: "example/site#12", diff: cleanDiff });
  expect(fetchPr).toHaveBeenCalledWith(
    "https://api.github.com/repos/example/site/pulls/12",
    expect.objectContaining({ redirect: "error", credentials: "omit" }),
  );
});
it.each([
  url + "?url=x",
  url + "/../",
  url.replace("github.com", "localhost"),
  url.replace("site", ".."),
  url.replace("site", "."),
  url + "\n",
])("rejects noncanonical URLs", async (input) => {
  const { get, fetchPr } = setup(() => Promise.resolve(new Response("")));
  expect((await get(input)).status).toBe(400);
  expect(fetchPr).not.toHaveBeenCalled();
});
it.each([
  [404, "", 404],
  [500, "", 502],
  [200, "a".repeat(200001), 413],
  [200, "unreadable", 422],
  [200, "diff --git a/a b/a\n".repeat(301), 422],
] as const)("bounds and validates upstream responses", async (status, body, expected) => {
  const { get } = setup(() => Promise.resolve(new Response(body, { status })));
  expect((await get(url)).status).toBe(expected);
});
it.each([410, 451])("maps a removed or blocked PR (%i) to 404", async (status) => {
  const { get } = setup(() => Promise.resolve(new Response("", { status })));
  const response = await get(url);
  expect(response.status).toBe(404);
  expect(await response.json()).toMatchObject({ error: { code: "NOT_FOUND" } });
});
it.each([
  [429, { "retry-after": "30" }, "30"],
  [429, { "retry-after": "99999" }, null],
  [429, { "retry-after": "soon" }, null],
  [403, { "x-ratelimit-remaining": "0", "retry-after": "5" }, "5"],
] as const)("reports GitHub rate limits (%i)", async (status, headers, retryAfter) => {
  const { get } = setup(() => Promise.resolve(new Response("", { status, headers })));
  const response = await get(url);
  expect(response.status).toBe(429);
  expect(response.headers.get("retry-after")).toBe(retryAfter);
  expect(await response.json()).toMatchObject({ error: { code: "PR_RATE_LIMITED" } });
});
it("treats a plain 403 as unavailable rather than rate limited", async () => {
  const { get } = setup(() => Promise.resolve(new Response("", { status: 403 })));
  expect((await get(url)).status).toBe(502);
});
it("maps an upstream 504 gateway timeout to PR_UNAVAILABLE", async () => {
  const { get } = setup(() => Promise.resolve(new Response("", { status: 504 })));
  const response = await get(url);
  expect(response.status).toBe(502);
  expect(await response.json()).toMatchObject({ error: { code: "PR_UNAVAILABLE" } });
});
it("returns 504 PR_TIMEOUT when GitHub does not answer in time", async () => {
  vi.useFakeTimers();
  try {
    const hanging = vi.fn<typeof fetch>(
      (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("aborted", "AbortError"));
          });
        }),
    );
    const app = createApp({ config: loadEnv({ LOG_LEVEL: "error" }), fetchPr: hanging });
    const pending = app.request("/api/public-pr?url=" + encodeURIComponent(url));
    await vi.advanceTimersByTimeAsync(6000);
    const response = await pending;
    expect(response.status).toBe(504);
    expect(await response.json()).toMatchObject({ error: { code: "PR_TIMEOUT" } });
  } finally {
    vi.useRealTimers();
  }
});
it("rejects a declared oversize body before reading it", async () => {
  const { get } = setup(() =>
    Promise.resolve(new Response(cleanDiff, { headers: { "content-length": "900000" } })),
  );
  expect((await get(url)).status).toBe(413);
});
it("handles transport errors", async () => {
  const { get } = setup(() => Promise.reject(new Error()));
  expect((await get(url)).status).toBe(502);
});

it("shares a rate limit across public PR URLs", async () => {
  const fetchPr = vi.fn<typeof fetch>(() => Promise.resolve(new Response(cleanDiff)));
  const app = createApp({
    config: loadEnv({ RATE_LIMIT_PER_MINUTE: "1" }),
    fetchPr,
    logger: () => undefined,
  });
  const path = "/api/public-pr?url=" + encodeURIComponent(url);
  expect((await app.request(path)).status).toBe(200);
  expect((await app.request(path + "0")).status).toBe(429);
  expect(fetchPr).toHaveBeenCalledTimes(1);
});

it("stops the upstream fetch when its incoming request is canceled", async () => {
  const caller = new AbortController();
  let notify: () => void = () => undefined;
  const started = new Promise<void>((resolve) => {
    notify = resolve;
  });
  const fetchPr: typeof fetch = (_url, init) =>
    new Promise((_resolve, reject) => {
      notify();
      init?.signal?.addEventListener(
        "abort",
        () => {
          reject(new Error("canceled"));
        },
        { once: true },
      );
    });
  const app = createApp({ config: loadEnv({ LOG_LEVEL: "error" }), fetchPr });
  const pending = app.request("/api/public-pr?url=" + encodeURIComponent(url), {
    signal: caller.signal,
  });
  await started;
  caller.abort();
  await expect(pending).resolves.toHaveProperty("status", 502);
});
