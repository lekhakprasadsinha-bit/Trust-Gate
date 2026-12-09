// Built with Antigravity IDE
import { compareFindings } from "./analyze.js";
import type { AnalysisResult, Finding } from "./types.js";
export interface ReviewOutput {
  ai: AnalysisResult["ai"];
  extraFindings: Finding[];
}
export function mergeAiResult(
  result: AnalysisResult,
  { ai, extraFindings }: ReviewOutput,
): AnalysisResult {
  const ids = new Set(result.findings.map((f) => f.id));
  const findings = [...result.findings];
  for (const f of extraFindings) {
    if (ids.has(f.id)) continue;
    ids.add(f.id);
    findings.push({ ...f, source: "ai" });
  }
  return {
    ...result,
    findings: findings.sort(compareFindings),
    ai: {
      status: ai.status,
      ...(ai.summary !== undefined && { summary: ai.summary.slice(0, 2000) }),
      ...(ai.fixes && {
        fixes: ai.fixes
          .filter((f) => ids.has(f.findingId))
          .map((f) => ({ ...f, patch: f.patch.slice(0, 8000) })),
      }),
      ...(ai.tests && { tests: ai.tests.map((t) => ({ ...t, code: t.code.slice(0, 8000) })) }),
    },
  };
}
