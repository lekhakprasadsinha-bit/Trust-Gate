// Built with Antigravity IDE
import { describe, expect, it } from "vitest";
import { analyzeDiff } from "../../src/core/analyze.js";
import { createEmptyContext } from "../../src/core/context.js";
import { defaultDetectors, ensureUniqueDetectorIds } from "../../src/core/detectors/index.js";
import { DiffParseError } from "../../src/core/diff/errors.js";
import type { Detector, DetectorId, Finding } from "../../src/core/types.js";
import { makeFinding } from "../fixtures/findings.js";
import { loadDiff } from "../fixtures/loadDiff.js";

const NOW = "2026-01-15T00:00:00.000Z";
const context = createEmptyContext(NOW);
const diff = loadDiff("multi-file");

const emits = (id: DetectorId, ...findings: Finding[]): Detector => ({ id, run: () => findings });
const throwing: Detector = {
  id: "secrets",
  run: () => {
    throw new Error("boom");
  },
};

const analyze = (detectors: readonly Detector[], mode?: "full" | "rules") =>
  analyzeDiff(diff, { detectors, context, ...(mode ? { mode } : {}) });

describe("analyzeDiff", () => {
  it("merges an empty diff", () => {
    const result = analyzeDiff("", { detectors: [emits("prSize", makeFinding())], context });
    expect(result).toMatchObject({
      verdict: "merge",
      trustScore: 100,
      files: [],
      findings: [],
      ai: { status: "skipped" },
      meta: { detectorsRun: [], analyzedAt: NOW },
    });
    expect(result.meta.durationMs).toBeGreaterThanOrEqual(0);
  });

  it("passes parsed files and context to detectors", () => {
    const seen: unknown[] = [];
    analyze([{ id: "prSize", run: (files, ctx) => (seen.push(files.length, ctx), []) }]);
    expect(seen).toEqual([3, context]);
  });

  it("isolates a throwing detector", () => {
    const result = analyze([throwing, emits("riskyCode", makeFinding())]);
    expect(result.findings).toHaveLength(1);
    expect(result.meta.detectorsRun).toEqual(["riskyCode"]);
  });

  it("deduplicates findings by id", () => {
    const result = analyze([
      emits("riskyCode", makeFinding(), makeFinding()),
      emits("secrets", makeFinding()),
    ]);
    expect(result.findings).toHaveLength(1);
    expect(result.trustScore).toBe(92);
  });

  it("sorts by severity, confidence, file and line", () => {
    const findings = [
      makeFinding({ id: "6", severity: "low" }),
      makeFinding({ id: "5", file: "b", line: 1 }),
      makeFinding({ id: "4", file: "a", line: 9 }),
      makeFinding({ id: "3", file: "a" }),
      makeFinding({ id: "2", severity: "critical", confidence: "low" }),
      makeFinding({ id: "1", severity: "critical" }),
    ];
    const ids = analyze([emits("riskyCode", ...findings)]).findings.map((finding) => finding.id);
    expect(ids).toEqual(["1", "2", "3", "4", "5", "6"]);
  });

  it("is deterministic apart from the measured duration", () => {
    const run = () => {
      const result = analyze([emits("riskyCode", makeFinding({ file: "src/math.ts" }))]);
      return { ...result, meta: { ...result.meta, durationMs: 0 } };
    };
    expect(run()).toEqual(run());
  });

  it("gives the same rule result in both modes", () => {
    const detectors = [emits("riskyCode", makeFinding({ severity: "high" }))];
    const full = analyze(detectors, "full");
    const rules = analyze(detectors, "rules");
    expect(full.ai).toEqual({ status: "skipped" });
    expect([full.verdict, full.trustScore]).toEqual([rules.verdict, rules.trustScore]);
  });

  it("scores rule findings and lists ai findings without counting them", () => {
    const result = analyze([
      emits(
        "riskyCode",
        makeFinding({ id: "rule", severity: "high", file: "src/math.ts" }),
        makeFinding({ id: "ai", severity: "critical", source: "ai" }),
      ),
    ]);
    expect(result).toMatchObject({ verdict: "review", trustScore: 80 });
    expect(result.findings).toHaveLength(2);
    expect(result.files[0]).toMatchObject({ path: "src/math.ts", riskScore: 20 });
  });

  it("enforces the file limit", () => {
    expect(() => analyzeDiff(diff, { detectors: [], context, maxFiles: 1 })).toThrow(
      DiffParseError,
    );
  });
});

describe("detector registry and context", () => {
  it("registers the implemented detectors", () => {
    expect(defaultDetectors.map(({ id }) => id)).toEqual([
      "secrets",
      "packages",
      "agentRules",
      "deprecatedModels",
      "missingTests",
      "riskyCode",
      "prSize",
    ]);
  });

  it("rejects duplicate detector ids", () => {
    expect(() => ensureUniqueDetectorIds([throwing, throwing])).toThrow(/secrets/);
  });

  it("creates an offline empty context", () => {
    expect(context).toEqual({ packages: new Map(), offline: true, now: NOW });
    expect(Number.isNaN(Date.parse(createEmptyContext().now))).toBe(false);
  });
});
