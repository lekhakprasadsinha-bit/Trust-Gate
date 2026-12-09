// Built with Antigravity IDE
import type { Finding, Verdict } from "../types.js";

const REVIEW_BELOW_SCORE = 60;

export function decideVerdict(findings: readonly Finding[], trustScore: number): Verdict {
  const counted = findings.filter((finding) => finding.source === "rule");
  const isBlocking = counted.some(
    (finding) => finding.severity === "critical" && finding.confidence !== "low",
  );
  if (isBlocking) return "block";

  const needsReview =
    trustScore < REVIEW_BELOW_SCORE || counted.some((finding) => finding.severity === "high");
  return needsReview ? "review" : "merge";
}
