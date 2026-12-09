// Built with Antigravity IDE
import type { AnalysisResult, DetectorId } from "../../core/types.js";
import { redactSecrets } from "../../core/redact.js";
import { CONFIDENCE_FACTOR, findingWeight, SEVERITY_WEIGHT } from "../../core/scoring/score.js";
import type { Mode } from "../api/client.js";
import { CopyButton } from "./AiInsights.js";
const ALL_DETECTORS: readonly DetectorId[] = [
  "secrets",
  "packages",
  "agentRules",
  "deprecatedModels",
  "missingTests",
  "riskyCode",
  "prSize",
];
const SEVERITY_RANK = { critical: 0, high: 1, medium: 2, low: 3 } as const;
function detectorStatus(result: AnalysisResult) {
  const rules = result.findings.filter((f) => f.source === "rule");
  return ALL_DETECTORS.map((id) => {
    const ran = result.meta.detectorsRun.includes(id);
    const findings = rules.filter((f) => f.detector === id).length;
    return {
      detector: id,
      status: !ran ? "not-run" : findings > 0 ? "flagged" : "passed",
      findings,
    };
  });
}
function scoreBreakdown(result: AnalysisResult) {
  const rules = result.findings.filter((f) => f.source === "rule");
  const ruleDeductions = Number(rules.reduce((sum, f) => sum + findingWeight(f), 0).toFixed(1));
  return {
    trustScore: result.trustScore,
    verdict: result.verdict,
    ruleDeductions,
    severityWeights: SEVERITY_WEIGHT,
    confidenceMultipliers: CONFIDENCE_FACTOR,
    formula: "100 - ruleDeductions, rounded to nearest integer, floored at 0",
    note: "AI advisory findings carry zero score weight.",
  };
}
function remediationPriorities(result: AnalysisResult) {
  return [...result.findings]
    .sort((a, b) => {
      if (a.source !== b.source) return a.source === "rule" ? -1 : 1;
      return SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    })
    .map((f) => ({
      severity: f.severity,
      source: f.source,
      detector: f.detector,
      file: redactSecrets(f.file),
      action: redactSecrets(f.fix ?? f.message),
    }));
}
function block(value: string) {
  return redactSecrets(value)
    .split(/\r\n|[\r\n]/)
    .map((line) => "    " + line)
    .join("\n");
}
export function checklist(result: AnalysisResult, mode: Mode, comparison = "") {
  const statuses = detectorStatus(result);
  const breakdown = scoreBreakdown(result);
  const priorities = remediationPriorities(result);
  const lines = [
    "# TrustGate review checklist",
    result.verdict.toUpperCase() + " · Trust Score " + String(result.trustScore) + "/100",
    "Analysis mode: " + mode,
    "## Detector status\n" +
      statuses
        .map((s) => `- ${s.detector}: ${s.status} (${String(s.findings)} findings)`)
        .join("\n"),
    "## Score breakdown\n" +
      `Trust Score: ${String(breakdown.trustScore)}/100 (${breakdown.verdict.toUpperCase()})\n` +
      `Rule deductions: ${String(breakdown.ruleDeductions)} points (${breakdown.formula}). ${breakdown.note}`,
    "## Remediation priorities\n" +
      (priorities.length
        ? priorities
            .map(
              (p, i) =>
                `${String(i + 1)}. [${p.severity.toUpperCase()} · ${p.source}] ${p.file}: ${p.action}`,
            )
            .join("\n")
        : "No remediation actions needed."),
  ];
  if (comparison) lines.push("## Candidate recheck", block(comparison));
  for (const source of ["rule", "ai"] as const) {
    lines.push(source === "rule" ? "## Rule findings" : "## Advisory AI findings");
    const group = result.findings.filter((f) => f.source === source);
    if (!group.length) lines.push("No findings.");
    for (const f of group)
      lines.push(
        "- [ ] Review finding",
        block(
          [
            f.detector + " · " + f.severity + " · " + f.confidence + " confidence",
            f.file + (f.line === undefined ? "" : " · L" + String(f.line)),
            f.message,
            "Evidence: " + f.evidence,
            "Action: " + (f.fix ?? "Review this change manually."),
          ].join("\n"),
        ),
      );
  }
  if (result.ai.summary) lines.push("## Review summary", block(result.ai.summary));
  for (const fix of result.ai.fixes ?? [])
    lines.push("### Unverified patch", block(fix.findingId + "\n" + fix.patch));
  for (const test of result.ai.tests ?? [])
    lines.push("### Unverified test", block(test.file + "\n" + test.code));
  lines.push(
    "## Limitations",
    "Rules determine the score and verdict. Human review is still required. AI review status: " +
      result.ai.status +
      ". Suggestions have not been applied or tested.",
    mode === "local"
      ? "Local analysis does not verify packages against the registry."
      : "Registry and external review availability can vary.",
  );
  return lines.join("\n\n");
}
export function reportJson(result: AnalysisResult, mode: Mode, comparison = "") {
  return JSON.stringify(
    {
      version: 1,
      mode,
      verdict: result.verdict,
      trustScore: result.trustScore,
      meta: result.meta,
      detectorStatus: detectorStatus(result),
      scoreBreakdown: scoreBreakdown(result),
      remediationPriorities: remediationPriorities(result),
      files: result.files,
      findings: result.findings,
      ai: result.ai,
      candidateRecheck: comparison || null,
      limitations: checklist(result, mode).split("## Limitations").at(-1)?.trim(),
    },
    (_key, value: unknown) => (typeof value === "string" ? redactSecrets(value) : value),
    2,
  );
}
export function ChecklistExport({
  result,
  mode,
  comparison = "",
}: {
  result: AnalysisResult;
  mode: Mode;
  comparison?: string;
}) {
  const text = checklist(result, mode, comparison);
  function download(json = false) {
    const status = document.getElementById("download-error");
    if (status) status.textContent = "";
    let url: string | undefined;
    let link: HTMLAnchorElement | undefined;
    try {
      url = URL.createObjectURL(
        new Blob([json ? reportJson(result, mode, comparison) : text], {
          type: json ? "application/json" : "text/markdown;charset=utf-8",
        }),
      );
      link = document.createElement("a");
      link.href = url;
      link.download = json ? "trustgate-review.json" : "trustgate-review.md";
      document.body.append(link);
      link.click();
    } catch {
      if (status) status.textContent = "Download failed. Use Copy checklist or retry.";
    } finally {
      link?.remove();
      if (url) {
        const objectUrl = url;
        setTimeout(() => {
          URL.revokeObjectURL(objectUrl);
        }, 1000);
      }
    }
  }
  return (
    <section className="panel export">
      <div>
        <h2>Review checklist</h2>
        <p>Take the findings and recommended actions into your code review.</p>
      </div>
      <div className="actions">
        <CopyButton text={text} label="Copy checklist" />
        <button
          onClick={() => {
            download();
          }}
          type="button"
        >
          ↓ Download Markdown
        </button>
        <button
          type="button"
          onClick={() => {
            download(true);
          }}
        >
          Download JSON
        </button>
        <small id="download-error" aria-live="polite" />
      </div>
    </section>
  );
}
