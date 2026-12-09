// Built with Antigravity IDE
import { compareFindings } from "./analyze.js";
import { redactSecrets } from "./redact.js";
import type { AnalysisResult, Finding } from "./types.js";
export interface ReviewOutput {
  ai: AnalysisResult["ai"];
  extraFindings: Finding[];
}
/** Merges redacted advisory AI insights into an existing analysis without altering score or verdict. */
export function mergeAiResult(
  result: AnalysisResult,
  { ai, extraFindings }: ReviewOutput,
): AnalysisResult {
  const ids = new Set(result.findings.map((f) => f.id));
  const findings = [...result.findings];
  for (const f of extraFindings) {
    if (ids.has(f.id)) continue;
    ids.add(f.id);
    findings.push({
      ...f,
      id: redactSecrets(f.id),
      file: redactSecrets(f.file),
      evidence: redactSecrets(f.evidence),
      message: redactSecrets(f.message),
      ...(f.fix !== undefined && { fix: redactSecrets(f.fix) }),
      source: "ai",
    });
  }
  return {
    ...result,
    findings: findings.sort(compareFindings),
    ai: {
      status: ai.status,
      ...(ai.summary !== undefined && { summary: redactSecrets(ai.summary).slice(0, 2000) }),
      ...(ai.fixes && {
        fixes: ai.fixes
          .filter((f) => ids.has(f.findingId))
          .map((f) => ({
            findingId: redactSecrets(f.findingId),
            patch: redactSecrets(f.patch).slice(0, 8000),
          })),
      }),
      ...(ai.tests && {
        tests: ai.tests.map((t) => ({
          ...t,
          file: redactSecrets(t.file),
          code: redactSecrets(t.code).slice(0, 8000),
          ...(t.purpose !== undefined && { purpose: redactSecrets(t.purpose) }),
          ...(t.expected !== undefined && { expected: redactSecrets(t.expected) }),
          ...(t.edgeCases !== undefined && { edgeCases: t.edgeCases.map(redactSecrets) }),
        })),
      }),
    },
  };
}
