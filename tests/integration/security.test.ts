// Built with Antigravity IDE
import { afterAll, beforeAll, expect, it } from "vitest";
import { mkdtemp, writeFile, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../../src/server/app.js";
let root: string, app: ReturnType<typeof createApp>;
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "tg-security-"));
  const staticDir = join(root, "public");
  await mkdir(join(staticDir, "assets"), { recursive: true });
  await writeFile(join(root, "private.txt"), "outside data");
  await writeFile(join(staticDir, "assets", "app.js"), "export {}");
  await writeFile(join(staticDir, "index.html"), "home page");
  app = createApp({ staticDir, logger: () => undefined });
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});
it.each(["/api/health", "/assets/app.js", "/dashboard"])("sets headers for %s", async (path) => {
  const r = await app.request(path, { headers: { Origin: "https://example.org" } });
  for (const directive of [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ])
    expect(r.headers.get("content-security-policy")).toContain(directive);
  for (const [name, value] of Object.entries({
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "cross-origin-opener-policy": "same-origin",
    "cross-origin-resource-policy": "same-origin",
  }))
    expect(r.headers.get(name)).toBe(value);
  for (const permission of ["camera", "microphone", "geolocation"])
    expect(r.headers.get("permissions-policy")).toContain(permission + "=()");
  expect(r.headers.has("strict-transport-security")).toBe(true);
  expect(r.headers.has("x-powered-by")).toBe(false);
  expect(r.headers.has("access-control-allow-origin")).toBe(false);
  await r.arrayBuffer();
});
it.each([
  ["/api/health", "no-store"],
  ["/assets/app.js", "public, max-age=31536000, immutable"],
  ["/dashboard", "no-cache"],
])("sets cache policy for %s", async (path, policy) => {
  const r = await app.request(path);
  expect(r.headers.get("cache-control")).toBe(policy);
  await r.arrayBuffer();
});
it.each(["/%2e%2e/private.txt", "/..%2fprivate.txt", "/..%5cprivate.txt"])(
  "contains static reads for %s",
  async (path) => {
    expect(await (await app.request(path)).text()).not.toContain("outside data");
  },
);
it("serves SPA fallback", async () => {
  expect(await (await app.request("/dashboard")).text()).toBe("home page");
});
it("sends JSON for unknown API paths", async () => {
  const r = await app.request("/api/missing");
  expect(r.status).toBe(404);
  expect(await r.json()).toMatchObject({ error: { code: "NOT_FOUND" } });
});
it("returns only safe error fields", async () => {
  const r = await app.request("/api/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ diff: "private text" }),
  });
  expect(await r.json()).toEqual({
    error: {
      code: "NO_DIFF",
      message: "No diff files found.",
      requestId: r.headers.get("x-request-id"),
    },
  });
});
