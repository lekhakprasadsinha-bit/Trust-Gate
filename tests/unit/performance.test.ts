// Built with Antigravity IDE
import { expect, it } from "vitest";
import { analyzeDiff } from "../../src/core/analyze.js";
import { defaultDetectors } from "../../src/core/detectors/index.js";
const header = "diff --git a/src/a.ts b/src/a.ts\n@@ -0,0 +1 @@\n+";
it.each([
  ["single character", "x".repeat(200000)],
  ["comment prefixes", header + "<!--".repeat(20000)],
  ["key prefixes", header + "AIza".repeat(20000)],
  [
    "many files",
    Array.from(
      { length: 5000 },
      (_, i) => "diff --git a/" + String(i) + " b/" + String(i) + "\n@@ -0,0 +1 @@\n+x",
    ).join("\n"),
  ],
  ["long source line", header + "x".repeat(200000)],
])("bounds runtime for %s", (_, input) => {
  const start = performance.now();
  analyzeDiff(input, {
    maxFiles: 5000,
    detectors: defaultDetectors,
    context: { offline: true, packages: new Map(), now: "2020-01-01" },
  });
  expect(performance.now() - start).toBeLessThan(3000);
});
