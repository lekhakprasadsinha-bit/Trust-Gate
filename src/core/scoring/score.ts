// Built with Antigravity IDE
import type { Confidence, DiffFile, FileRisk, Finding, Severity } from "../types.js";

export const SEVERITY_WEIGHT: Readonly<Record<Severity, number>> = {
  critical: 40,
  high: 20,
  medium: 8,
  low: 3,
};

export const CONFIDENCE_FACTOR: Readonly<Record<Confidence, number>> = {
  high: 1,
  medium: 0.7,
  low: 0.4,
};

const MAX_SCORE = 100;
const MAX_REASONS = 3;

export function findingWeight(finding: Finding): number {
  return SEVERITY_WEIGHT[finding.severity] * CONFIDENCE_FACTOR[finding.confidence];
}

function totalWeight(findings: readonly Finding[]): number {
  return findings.reduce((sum, finding) => sum + findingWeight(finding), 0);
}

function ruleFindings(findings: readonly Finding[]): Finding[] {
  return findings.filter((finding) => finding.source === "rule");
}

export function computeTrustScore(findings: readonly Finding[]): number {
  return Math.max(0, Math.round(MAX_SCORE - totalWeight(ruleFindings(findings))));
}

function toFileRisk(path: string, findings: readonly Finding[]): FileRisk {
  const heaviestFirst = [...findings].sort((a, b) => findingWeight(b) - findingWeight(a));
  const reasons = [...new Set(heaviestFirst.map((finding) => finding.message))];
  return {
    path,
    riskScore: Math.min(MAX_SCORE, Math.round(totalWeight(findings))),
    reasons: reasons.slice(0, MAX_REASONS),
  };
}

function comparePaths(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export function computeFileRisks(
  files: readonly DiffFile[],
  findings: readonly Finding[],
): FileRisk[] {
  const counted = ruleFindings(findings);
  return files
    .map(({ path }) =>
      toFileRisk(
        path,
        counted.filter((finding) => finding.file === path),
      ),
    )
    .sort((a, b) => b.riskScore - a.riskScore || comparePaths(a.path, b.path));
}
