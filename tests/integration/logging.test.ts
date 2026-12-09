// Built with Antigravity IDE
import { expect, it } from "vitest";
import { createApp } from "../../src/server/app.js";
import { createLogger } from "../../src/server/services/logger.js";
import { googleApiKey } from "../fixtures/fakeSecrets.js";
async function analyze() {
  const lines: string[] = [];
  const app = createApp({
    registry: { lookupMany: () => Promise.resolve(new Map()) },
    logger: createLogger({ level: "info", write: (s) => lines.push(s) }),
  });
  const response = await app.request("/api/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      diff:
        "diff --git a/x.ts b/x.ts\n@@ -0,0 +1 @@\n+const privateValue = '" + googleApiKey() + "';",
    }),
  });
  return { lines, events: lines.map((s) => JSON.parse(s) as Record<string, unknown>), response };
}
it("emits one analysis event", async () => {
  expect((await analyze()).events.filter((e) => e.message === "analysis")).toHaveLength(1);
});
it("correlates events with response", async () => {
  const { events, response } = await analyze();
  expect(events.map((e) => e.requestId)).toEqual(
    Array(2).fill(response.headers.get("x-request-id")),
  );
});
it("keeps code and credentials out of logs", async () => {
  const { lines } = await analyze();
  expect(lines.join("")).not.toContain(googleApiKey());
  expect(lines.join("")).not.toContain("privateValue");
});
it("records counts and verdict", async () => {
  const { events } = await analyze();
  expect(events[0]).toMatchObject({
    message: "analysis",
    fileCount: 1,
    findingCounts: { secrets: 1 },
    trustScore: expect.any(Number) as unknown,
    verdict: "block",
    cacheHits: 0,
    npmLookups: 0,
    durationMs: expect.any(Number) as unknown,
  });
});
