// Built with Antigravity IDE
import { useId, useState } from "react";
import type { AnalysisResult, DetectorId } from "../../core/types.js";
import { redactSecrets } from "../../core/redact.js";
import { CONFIDENCE_FACTOR, findingWeight, SEVERITY_WEIGHT } from "../../core/scoring/score.js";
import type { Mode } from "../api/client.js";
import { CopyButton } from "./AiInsights.js";
import { sarifJson } from "../insights/sarif.js";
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
function block(value: string, indent = "    ") {
  return redactSecrets(value)
    .split(/\r\n|[\r\n]/)
    .map(
      (line) =>
        indent + line.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, " ").replace(/@/g, "@\u200b"),
    )
    .join("\n");
}
/** Formats a redacted Markdown review checklist with detector statuses, score math, and findings. */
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
                `${String(i + 1)}. [${p.severity.toUpperCase()} · ${p.source}] ${codeSpan(p.file)}: ${inline(p.action)}`,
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
          "      ",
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
/** Serializes a redacted JSON audit report including detector statuses and score breakdown. */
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
    (_key, value: unknown) =>
      typeof value === "string"
        ? redactSecrets(value).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, (ch) =>
            ch === "\n" || ch === "\t" ? ch : " ",
          )
        : value,
    2,
  );
}
const FILE_NAMES = {
  md: "trustgate-review.md",
  json: "trustgate-review.json",
  sarif: "trustgate-review.sarif",
} as const;
/** Renders checklist COPY and Markdown/JSON/SARIF 2.1.0 download controls. */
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
  function download(kind: "md" | "json" | "sarif" = "md") {
    const status = document.getElementById("download-error");
    if (status) status.textContent = "";
    let url: string | undefined;
    let link: HTMLAnchorElement | undefined;
    try {
      url = URL.createObjectURL(
        new Blob(
          [
            kind === "json"
              ? reportJson(result, mode, comparison)
              : kind === "sarif"
                ? sarifJson(result, mode)
                : text,
          ],
          { type: kind === "md" ? "text/markdown;charset=utf-8" : "application/json" },
        ),
      );
      link = document.createElement("a");
      link.href = url;
      link.download = FILE_NAMES[kind];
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
            download("json");
          }}
        >
          Download JSON
        </button>
        <button
          type="button"
          onClick={() => {
            download("sarif");
          }}
        >
          Download SARIF
        </button>
        <small id="download-error" aria-live="polite" />
      </div>
    </section>
  );
}

const TRUSTGATE_REPO = "lekhakprasadsinha-bit/Trust-Gate";
const MAX_COMMENT_FINDINGS = 25;
const SEVERITY_ICON = { critical: "🔴", high: "🟠", medium: "🟡", low: "🔵" } as const;
const VERDICT_ICON = { merge: "✅", review: "⚠️", block: "⛔" } as const;
const BADGE_COLOR = { merge: "brightgreen", review: "yellow", block: "red" } as const;
/** Redacts secrets and neutralises Markdown/HTML, mentions and line breaks for a single table cell or line. */
function inline(value: string) {
  return redactSecrets(value)
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/([\\`*_[\]|~])/g, "\\$1")
    .replace(/@/g, "@\u200b")
    .trim();
}
function codeSpan(value: string) {
  return "`" + redactSecrets(value).replace(/[`\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, "") + "`";
}
/** Builds an escaped, mention-safe GitHub pull request summary comment with redacted findings. */
export function prComment(result: AnalysisResult, mode: Mode) {
  const rules = result.findings.filter((f) => f.source === "rule");
  const ai = result.findings.filter((f) => f.source === "ai");
  const count = (s: keyof typeof SEVERITY_RANK) => rules.filter((f) => f.severity === s).length;
  const verdict = result.verdict.toUpperCase();
  const badge = `![TrustGate ${verdict}](https://img.shields.io/badge/TrustGate-${verdict}%20${String(result.trustScore)}%2F100-${BADGE_COLOR[result.verdict]})`;
  const ran = result.meta.detectorsRun.length;
  const lines = [
    `## ${VERDICT_ICON[result.verdict]} TrustGate review: ${verdict}`,
    badge,
    "",
    "| Metric | Value |",
    "| --- | --- |",
    `| Trust Score | **${String(result.trustScore)}/100** |`,
    `| Verdict | ${verdict} |`,
    `| Rule findings | ${String(rules.length)} (${(["critical", "high", "medium", "low"] as const).map((s) => `${String(count(s))} ${s}`).join(", ")}) |`,
    `| Advisory AI findings | ${String(ai.length)} (AI review: ${inline(result.ai.status)}) |`,
    `| Detectors run | ${String(ran)}/${String(ALL_DETECTORS.length)} |`,
    `| Files analyzed | ${String(result.files.length)} |`,
    `| Analysis mode | ${inline(mode)} |`,
  ];
  for (const severity of ["critical", "high", "medium", "low"] as const) {
    const group = rules.filter((f) => f.severity === severity);
    if (!group.length) continue;
    lines.push(
      "",
      `<details${severity === "critical" || severity === "high" ? " open" : ""}><summary>${SEVERITY_ICON[severity]} ${severity[0]?.toUpperCase() ?? ""}${severity.slice(1)} (${String(group.length)})</summary>`,
      "",
      ...group
        .slice(0, MAX_COMMENT_FINDINGS)
        .map(
          (f) =>
            `- [ ] **${f.detector}** · ${codeSpan(f.file + (f.line === undefined ? "" : ":" + String(f.line)))} · ${f.confidence} confidence: ${inline(f.message)}` +
            `<br>Fix: ${inline(f.fix ?? "Review this change manually.")}`,
        ),
      ...(group.length > MAX_COMMENT_FINDINGS
        ? [`- …and ${String(group.length - MAX_COMMENT_FINDINGS)} more in the full report.`]
        : []),
      "",
      "</details>",
    );
  }
  if (ai.length)
    lines.push(
      "",
      `<details><summary>🤖 Advisory AI findings (${String(ai.length)}, zero score weight)</summary>`,
      "",
      ...ai
        .slice(0, MAX_COMMENT_FINDINGS)
        .map(
          (f) =>
            `- ${f.severity} · ${codeSpan(f.file + (f.line === undefined ? "" : ":" + String(f.line)))}: ${inline(f.message)}`,
        ),
      "",
      "</details>",
    );
  const next = remediationPriorities(result)
    .filter((p) => p.source === "rule")
    .slice(0, 5);
  lines.push(
    "",
    "### Next actions",
    next.length
      ? next
          .map(
            (p, i) =>
              `${String(i + 1)}. **${p.severity.toUpperCase()}** ${codeSpan(p.file)}: ${inline(p.action)}`,
          )
          .join("\n")
      : result.verdict === "merge"
        ? "No blocking rule findings. Proceed with normal human review."
        : "Review the flagged files manually before merging.",
    "",
    "<sub>Rule detectors determine the score and verdict; AI findings are advisory. Secrets are redacted. Human review is still required.</sub>",
  );
  return lines.join("\n");
}
/** Generates a SHA-pinned, least-privilege GitHub Actions CI workflow enforcing `--min-score`. */
export function ciWorkflow(minScore: number, failOn: "block" | "review") {
  return `name: TrustGate
on:
  pull_request:
permissions:
  contents: read
concurrency:
  group: trustgate-\${{ github.event.pull_request.number }}
  cancel-in-progress: true
jobs:
  trust-gate:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683
        with:
          fetch-depth: 0
          persist-credentials: false
      - uses: actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683
        with:
          repository: ${TRUSTGATE_REPO}
          path: .trustgate
          persist-credentials: false
      - uses: actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020
        with:
          node-version: "22"
      - name: Build TrustGate CLI
        working-directory: .trustgate
        run: npm ci --no-audit --no-fund && npx tsc -p tsconfig.server.json
      - name: Enforce Trust Score >= ${String(minScore)}
        shell: bash
        env:
          BASE_SHA: \${{ github.event.pull_request.base.sha }}
          HEAD_SHA: \${{ github.event.pull_request.head.sha }}
        run: |
          set -euo pipefail
          base=$(git merge-base "$BASE_SHA" "$HEAD_SHA")
          if git diff --quiet "$base" "$HEAD_SHA" --; then
            echo "No changed files to scan."; exit 0
          fi
          git diff --no-ext-diff --no-textconv --no-renames "$base" "$HEAD_SHA" -- \\
            | node .trustgate/dist/node/cli/scan.js --stdin --fail-on ${failOn} --min-score ${String(minScore)}
`;
}
/** Interactive panel for copying PR comments and configuring a TrustGate CI gate workflow. */
export function TeamExports({ result, mode }: { result: AnalysisResult; mode: Mode }) {
  const id = useId();
  const [minScore, setMinScore] = useState(70);
  const [failOn, setFailOn] = useState<"block" | "review">("block");
  const yaml = ciWorkflow(minScore, failOn);
  return (
    <section className="panel team-exports" aria-labelledby={id + "-title"}>
      <div className="team-row">
        <div>
          <h2 id={id + "-title"}>Team workflow</h2>
          <p>Post the verdict on the pull request, or enforce it on every PR in CI.</p>
        </div>
        <div className="actions">
          <CopyButton text={prComment(result, mode)} label="Copy PR comment" />
        </div>
      </div>
      <details className="ci-gate">
        <summary>
          CI gate: <code>.github/workflows/trustgate.yml</code>
        </summary>
        <div className="ci-controls">
          <label htmlFor={id + "-min"}>
            Minimum Trust Score
            <input
              id={id + "-min"}
              type="number"
              min={0}
              max={100}
              step={1}
              value={minScore}
              onChange={(e) => {
                const value = Math.round(Number(e.target.value));
                setMinScore(Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 0);
              }}
            />
          </label>
          <label htmlFor={id + "-fail"}>
            Fail on verdict
            <select
              id={id + "-fail"}
              value={failOn}
              onChange={(e) => {
                setFailOn(e.target.value === "review" ? "review" : "block");
              }}
            >
              <option value="block">Block only</option>
              <option value="review">Review or block</option>
            </select>
          </label>
          <div className="actions">
            <CopyButton text={yaml} label="Copy workflow YAML" />
          </div>
        </div>
        {/* A scrollable code region must be keyboard focusable (WCAG 2.1.1). */}
        {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
        <pre tabIndex={0} role="region" aria-label="Generated GitHub Actions workflow">
          <code>{yaml}</code>
        </pre>
      </details>
    </section>
  );
}
