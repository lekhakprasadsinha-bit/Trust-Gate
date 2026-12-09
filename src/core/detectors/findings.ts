// Built with Antigravity IDE
import { toEvidence } from "../redact.js";
import { findingWeight } from "../scoring/score.js";
import type { Confidence, DetectorId, Finding, Severity } from "../types.js";
import { showInvisible } from "./text.js";

const MAX_FINDINGS_PER_FILE = 50;
const MAX_FINDINGS_PER_DETECTOR = 200;

export interface FindingDraft {
  rule: string;
  file: string;
  line?: number | undefined;
  severity: Severity;
  confidence: Confidence;
  /** Raw source text; it is made visible and redacted before being stored. */
  evidence: string;
  message: string;
  fix: string;
}

export function findingId(detector: DetectorId, rule: string, file: string, line: number): string {
  return `${detector}:${rule}:${file}:${line}`;
}

export function createFinding(detector: DetectorId, draft: FindingDraft): Finding {
  const { rule, file, line, severity, confidence, evidence, message, fix } = draft;
  return {
    id: findingId(detector, rule, file, line ?? 0),
    detector,
    severity,
    confidence,
    file,
    ...(line === undefined ? {} : { line }),
    evidence: toEvidence(showInvisible(evidence)),
    message: showInvisible(message),
    fix,
    source: "rule",
  };
}

/**
 * Drops duplicate ids and applies the safety caps. The heaviest findings are kept first,
 * so a flood of minor matches cannot push a serious one out of the result.
 */
export function capFindings(findings: readonly Finding[]): Finding[] {
  const unique = new Map(findings.map((finding) => [finding.id, finding]));
  const heaviestFirst = [...unique.values()].sort((a, b) => findingWeight(b) - findingWeight(a));
  const perFile = new Map<string, number>();
  const kept: Finding[] = [];
  for (const finding of heaviestFirst) {
    const count = perFile.get(finding.file) ?? 0;
    if (count >= MAX_FINDINGS_PER_FILE) continue;
    perFile.set(finding.file, count + 1);
    kept.push(finding);
    if (kept.length === MAX_FINDINGS_PER_DETECTOR) break;
  }
  return kept;
}
