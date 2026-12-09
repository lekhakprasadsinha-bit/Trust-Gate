// Built with Antigravity IDE
import { expect, it } from "vitest";
import { mergeAiResult } from "../../src/core/mergeAi.js";
import type { AnalysisResult, Finding } from "../../src/core/types.js";
const finding: Finding = {
  file: "a",
  id: "a",
  severity: "low",
  confidence: "high",
  detector: "packages",
  message: "issue",
  source: "rule",
  evidence: "",
};
const original: AnalysisResult = {
  findings: [finding],
  ai: { status: "skipped" },
  files: [],
  trustScore: 95,
  verdict: "merge",
  meta: { analyzedAt: "", durationMs: 1, detectorsRun: [] },
};
const extra: Finding = { ...finding, id: "b", severity: "critical" };
const merged = mergeAiResult(original, {
  extraFindings: [extra, extra, finding],
  ai: {
    status: "ok",
    summary: "s".repeat(2500),
    fixes: ["b", "unknown"].map((findingId) => ({ findingId, patch: "p".repeat(9000) })),
    tests: [{ file: "t", code: "c".repeat(9000) }],
  },
});
it("forces source", () => {
  expect(merged.findings[0]?.source).toBe("ai");
});
it("deduplicates", () => {
  expect(merged.findings).toHaveLength(2);
});
it("sorts by severity", () => {
  expect(merged.findings.map((f) => f.id)).toEqual(["b", "a"]);
});
it("keeps known fixes", () => {
  expect(merged.ai.fixes?.map((f) => f.findingId)).toEqual(["b"]);
});
it("bounds patch", () => {
  expect(merged.ai.fixes?.[0]?.patch).toHaveLength(8000);
});
it("bounds tests", () => {
  expect(merged.ai.tests?.[0]?.code).toHaveLength(8000);
});
it("bounds summary", () => {
  expect(merged.ai.summary).toHaveLength(2000);
});
it("preserves score and verdict", () => {
  expect(merged).toMatchObject({ trustScore: 95, verdict: "merge" });
});
it("preserves file risks and inputs", () => {
  expect(merged.files).toBe(original.files);
  expect(original.findings).toEqual([finding]);
});
