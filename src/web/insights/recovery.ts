// Built with Antigravity IDE
import type { AnalysisResult, Finding, Verdict } from "../../core/types.js";

export interface ScoreSnapshot {
  score: number;
  verdict: Verdict;
}

/** Deterministic before and after comparison of two real rule analyses. */
export interface RecoveryComparison {
  before: ScoreSnapshot;
  after: ScoreSnapshot;
  /** `after.score - before.score`. */
  delta: number;
  resolved: Finding[];
  remaining: Finding[];
  introduced: Finding[];
}

/** Compares two analyses. Findings are matched by their stable id (rule, path and line). */
export function compareRecovery(
  before: Pick<AnalysisResult, "trustScore" | "verdict" | "findings">,
  after: Pick<AnalysisResult, "trustScore" | "verdict" | "findings">,
): RecoveryComparison {
  const original = new Set(before.findings.map((f) => f.id));
  const current = new Set(after.findings.map((f) => f.id));
  return {
    before: { score: before.trustScore, verdict: before.verdict },
    after: { score: after.trustScore, verdict: after.verdict },
    delta: after.trustScore - before.trustScore,
    resolved: before.findings.filter((f) => !current.has(f.id)),
    remaining: after.findings.filter((f) => original.has(f.id)),
    introduced: after.findings.filter((f) => !original.has(f.id)),
  };
}

/** Signed delta for display: `+12`, `+0` or `-5`. */
export function formatDelta(delta: number): string {
  return delta >= 0 ? "+" + String(delta) : "-" + String(Math.abs(delta));
}

/** One word for the direction of a delta, so the change never relies on color. */
export function describeDelta(delta: number): "improved" | "regressed" | "unchanged" {
  return delta > 0 ? "improved" : delta < 0 ? "regressed" : "unchanged";
}

const messages = (findings: Finding[]) => findings.map((f) => f.message).join("; ") || "none";

/** Plain-text summary announced to screen readers and used in exports. */
export function summarizeRecovery(c: RecoveryComparison): string {
  return (
    "Local rules comparison: " +
    String(c.before.score) +
    " (" +
    c.before.verdict +
    ") to " +
    String(c.after.score) +
    " (" +
    c.after.verdict +
    "). Score change: " +
    String(c.delta) +
    ". Resolved: " +
    messages(c.resolved) +
    ". Remaining: " +
    messages(c.remaining) +
    ". Newly introduced: " +
    messages(c.introduced) +
    "."
  );
}
