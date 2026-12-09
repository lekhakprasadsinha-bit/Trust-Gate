// Built with Antigravity IDE
import type { AnalysisResult } from "../../core/types.js";
import { redactSecrets } from "../../core/redact.js";
import type { Mode } from "../api/client.js";
import { CopyButton } from "./AiInsights.js";
function block(value: string) {
  return redactSecrets(value)
    .split(/\r\n|[\r\n]/)
    .map((line) => "    " + line)
    .join("\n");
}
export function checklist(result: AnalysisResult, mode: Mode) {
  const lines = [
    "# TrustGate review checklist",
    result.verdict.toUpperCase() + " · Trust Score " + String(result.trustScore) + "/100",
    "Analysis mode: " + mode,
  ];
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
export function ChecklistExport({ result, mode }: { result: AnalysisResult; mode: Mode }) {
  const text = checklist(result, mode);
  function download() {
    const url = URL.createObjectURL(new Blob([text], { type: "text/markdown;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "trustgate-review.md";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
  }
  return (
    <section className="panel export">
      <div>
        <h2>Review checklist</h2>
        <p>Take the findings and recommended actions into your code review.</p>
      </div>
      <div className="actions">
        <CopyButton text={text} label="Copy checklist" />
        <button onClick={download} type="button">
          ↓ Download Markdown
        </button>
      </div>
    </section>
  );
}
