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
