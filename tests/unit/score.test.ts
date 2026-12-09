// Built with Antigravity IDE
import { describe, expect, it } from "vitest";
import {
  CONFIDENCE_FACTOR,
  computeFileRisks,
  computeTrustScore,
  findingWeight,
  SEVERITY_WEIGHT,
} from "../../src/core/scoring/score.js";
import type { DiffFile } from "../../src/core/types.js";
import { makeFinding } from "../fixtures/findings.js";

const file = (path: string): DiffFile => ({
  path,
  status: "modified",
  isTest: false,
  addedLines: [],
  removedCount: 0,
});

describe("weights", () => {
  it("exposes the documented constants", () => {
    expect(SEVERITY_WEIGHT).toEqual({ critical: 40, high: 20, medium: 8, low: 3 });
    expect(CONFIDENCE_FACTOR).toEqual({ high: 1, medium: 0.7, low: 0.4 });
  });

  it("multiplies severity by confidence", () => {
    const finding = makeFinding({ severity: "critical", confidence: "medium" });
    expect(findingWeight(finding)).toBe(28);
  });
});

describe("computeTrustScore", () => {
  it("is 100 without findings", () => {
    expect(computeTrustScore([])).toBe(100);
  });

  it("rounds the result", () => {
    expect(computeTrustScore([makeFinding({ severity: "medium", confidence: "medium" })])).toBe(94);
    expect(computeTrustScore([makeFinding({ severity: "low", confidence: "low" })])).toBe(99);
  });

  it("never drops below zero", () => {
    const findings = Array.from({ length: 4 }, () => makeFinding({ severity: "critical" }));
    expect(computeTrustScore(findings)).toBe(0);
  });

  it("ignores ai findings", () => {
    expect(computeTrustScore([makeFinding({ severity: "critical", source: "ai" })])).toBe(100);
  });
});

describe("computeFileRisks", () => {
  it("gives every file an entry, sorted by risk then path", () => {
    const risks = computeFileRisks([file("c"), file("b"), file("a")], [makeFinding({ file: "c" })]);
    expect(risks.map((risk) => [risk.path, risk.riskScore])).toEqual([
      ["c", 8],
      ["a", 0],
      ["b", 0],
    ]);
  });

  it("caps a file at 100", () => {
    const findings = Array.from({ length: 5 }, () => makeFinding({ severity: "critical" }));
    expect(computeFileRisks([file("src/a.ts")], findings)[0]?.riskScore).toBe(100);
  });

  it("lists up to three unique reasons, heaviest first", () => {
    const findings = [
      makeFinding({ severity: "low", message: "low" }),
      makeFinding({ severity: "critical", message: "critical" }),
      makeFinding({ severity: "high", message: "high" }),
      makeFinding({ severity: "high", message: "high" }),
      makeFinding({ severity: "medium", message: "medium" }),
    ];
    expect(computeFileRisks([file("src/a.ts")], findings)[0]?.reasons).toEqual([
      "critical",
      "high",
      "medium",
    ]);
  });

  it("ignores ai findings and files outside the diff", () => {
    const findings = [makeFinding({ source: "ai" }), makeFinding({ file: "elsewhere" })];
    expect(computeFileRisks([file("src/a.ts")], findings)).toEqual([
      { path: "src/a.ts", riskScore: 0, reasons: [] },
    ]);
    expect(computeTrustScore(findings)).toBe(92);
  });

  it("keeps duplicate paths stable", () => {
    expect(computeFileRisks([file("a"), file("a")], [])).toHaveLength(2);
  });
});
