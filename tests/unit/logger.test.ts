// Built with Antigravity IDE
import { expect, it } from "vitest";
import { createLogger } from "../../src/server/services/logger.js";
import type { Env } from "../../src/server/config/env.js";
function record(level: Env["LOG_LEVEL"] = "info") {
  const lines: string[] = [];
  const log = createLogger({ level, write: (s) => lines.push(s), now: () => 0 });
  return { lines, log };
}
const event = {
  requestId: "id",
  message: "request",
  status: 200,
  durationMs: 4,
  body: "private text",
} as const;
it.each(["warn", "error"] as const)("filters info at %s", (level) => {
  const { lines, log } = record(level);
  log(event);
  expect(lines).toEqual([]);
});
it.each([
  ["debug", "DEBUG"],
  ["info", "INFO"],
  ["warn", "WARNING"],
  ["error", "ERROR"],
] as const)("maps %s severity", (priority, severity) => {
  const { lines, log } = record("debug");
  log(event, priority);
  expect(JSON.parse(lines[0] ?? "")).toEqual({
    requestId: "id",
    message: "request",
    timestamp: new Date(0).toISOString(),
    durationMs: 4,
    status: 200,
    severity,
  });
  expect(lines[0]).toMatch(/\n$/);
});
it("drops untrusted error fields", () => {
  const { lines, log } = record();
  const e = {
    requestId: "id",
    message: "error",
    stack: "private",
    errorName: "private",
    body: "private",
  } as const;
  log(e);
  expect(lines.join("")).not.toContain("private");
});
