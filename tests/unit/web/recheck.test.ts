// Built with Antigravity IDE
import { expect, it } from "vitest";
import { applySuggestions } from "../../../src/web/api/recheck.js";
import { analyzeLocal } from "../../../src/web/api/client.js";
const original =
  "diff --git a/app.ts b/app.ts\n--- a/app.ts\n+++ b/app.ts\n@@ -1 +1 @@\n-old\n+eval(input)";
const patch = "--- a/app.ts\n+++ b/app.ts\n@@ -1 +1 @@\n-eval(input)\n+parse(input)";
it("rechecks exact additions and preserves the original", () => {
  const candidate = applySuggestions(original, [patch]);
  expect(candidate).toBe(original.replace("eval(input)", "parse(input)"));
  expect(analyzeLocal(candidate).trustScore).toBeGreaterThan(analyzeLocal(original).trustScore);
});
it.each([
  patch.replace("eval", "other"),
  patch.replace("a/app", "a/../app"),
  patch.replace("+1 @@", "+2 @@"),
  patch.replace("-1 +1", "-1,2 +1"),
  patch + "\n+extra",
  patch.replace("@@", "bad"),
  patch.replace("-eval", " eval"),
])("rejects an unmatched replacement", (value) => {
  expect(() => applySuggestions(original, [value])).toThrow();
});
it("rejects overlapping suggestions and ambiguous files", () => {
  expect(() => applySuggestions(original, [patch, patch])).toThrow();
  expect(() => applySuggestions(original + "\n" + original, [patch])).toThrow();
});

it.each([".env", ".Git/config", "src/NUL.ts"])(
  "refuses sensitive or ambiguous patch paths (%s)",
  (path) => {
    expect(() =>
      applySuggestions(original.replaceAll("app.ts", path), [patch.replaceAll("app.ts", path)]),
    ).toThrow();
  },
);
