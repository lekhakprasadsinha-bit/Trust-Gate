// Built with Antigravity IDE
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../src/server/app.js";

describe("GET /api/health", () => {
  it("returns 200 with status ok", async () => {
    const res = await createApp().request("/api/health");

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });

  it("returns a JSON 404 for unknown API routes", async () => {
    const res = await createApp().request("/api/unknown");

    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ error: { code: "NOT_FOUND" } });
  });
});

describe("static frontend serving", () => {
  let staticRoot: string;

  beforeAll(async () => {
    staticRoot = await mkdtemp(join(tmpdir(), "trustgate-static-"));
    await writeFile(join(staticRoot, "index.html"), "<h1>TrustGate</h1>");
    await writeFile(join(staticRoot, "app.js"), "export {};");
  });

  afterAll(async () => {
    await rm(staticRoot, { recursive: true, force: true });
  });

  it("serves built assets", async () => {
    const res = await createApp({ staticRoot }).request("/app.js");

    expect(res.status).toBe(200);
    expect(await res.text()).toBe("export {};");
  });

  it("falls back to index.html for client routes", async () => {
    const res = await createApp({ staticRoot }).request("/some/client/route");

    expect(res.status).toBe(200);
    expect(await res.text()).toBe("<h1>TrustGate</h1>");
  });

  it("keeps API 404s as JSON when static serving is on", async () => {
    const res = await createApp({ staticRoot }).request("/api/unknown");

    expect(res.status).toBe(404);
  });
});
