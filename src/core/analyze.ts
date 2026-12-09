// Built with Antigravity IDE
import { redactSecrets } from "./redact.js";
import { parseDiff } from "./diff/parseDiff.js";
import { computeFileRisks, computeTrustScore } from "./scoring/score.js";
import { decideVerdict } from "./scoring/verdict.js";
import type {
  AnalysisResult,
  Confidence,
  Detector,
  DetectorContext,
  DetectorId,
  DiffFile,
  Finding,
  Severity,
} from "./types.js";

export interface AnalyzeOptions {
  detectors: readonly Detector[];
  context: DetectorContext;
  /** Chooses whether the caller adds AI results later; the rule analysis is the same. */
  mode?: "full" | "rules";
  maxFiles?: number;
}

const SEVERITY_RANK: Record<Severity, number> = { critical: 3, high: 2, medium: 1, low: 0 };
const CONFIDENCE_RANK: Record<Confidence, number> = { high: 2, medium: 1, low: 0 };

/** Sorts findings by severity, confidence, file path, and line number. */
export function compareFindings(a: Finding, b: Finding): number {
  const byRank =
    SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] ||
    CONFIDENCE_RANK[b.confidence] - CONFIDENCE_RANK[a.confidence];
  if (byRank !== 0) return byRank;
  if (a.file !== b.file) return a.file < b.file ? -1 : 1;
  return (a.line ?? 0) - (b.line ?? 0);
}

function runDetectors(
  detectors: readonly Detector[],
  files: readonly DiffFile[],
  context: DetectorContext,
): { findings: Finding[]; detectorsRun: DetectorId[] } {
  const findingsById = new Map<string, Finding>();
  const detectorsRun: DetectorId[] = [];
  for (const detector of detectors) {
    try {
      for (const finding of detector.run(files, context)) {
        if (!findingsById.has(finding.id)) findingsById.set(finding.id, finding);
      }
      detectorsRun.push(detector.id);
    } catch {
      // One faulty detector must not hide the results of the others; its absence
      // from detectorsRun records the failure without logging diff content.
    }
  }
  return { findings: [...findingsById.values()].sort(compareFindings), detectorsRun };
}

/** Parses a unified diff and evaluates all configured deterministic detectors. */
export function analyzeDiff(diffText: string, options: AnalyzeOptions): AnalysisResult {
  return analyzeParsedDiff(parseDiff(diffText, { maxFiles: options.maxFiles }), options);
}

/** Runs deterministic detectors over pre-parsed files and redacts all output fields. */
export function analyzeParsedDiff(files: DiffFile[], options: AnalyzeOptions): AnalysisResult {
  const startedAt = performance.now();
  const detectors = files.length > 0 ? options.detectors : [];
  const { findings, detectorsRun } = runDetectors(detectors, files, options.context);
  const trustScore = computeTrustScore(findings);

  return {
    verdict: decideVerdict(findings, trustScore),
    trustScore,
    files: computeFileRisks(files, findings).map((file) => ({
      ...file,
      path: redactSecrets(file.path),
      reasons: file.reasons.map(redactSecrets),
    })),
    findings: findings.map((finding) => ({
      ...finding,
      id: redactSecrets(finding.id),
      file: redactSecrets(finding.file),
      evidence: redactSecrets(finding.evidence),
      message: redactSecrets(finding.message),
      ...(finding.fix !== undefined && { fix: redactSecrets(finding.fix) }),
    })),
    ai: { status: "skipped" },
    meta: {
      durationMs: performance.now() - startedAt,
      detectorsRun,
      analyzedAt: options.context.now,
    },
  };
}
