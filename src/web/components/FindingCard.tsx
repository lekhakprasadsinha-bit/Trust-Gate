// Built with Antigravity IDE
import type { Finding } from "../../core/types.js";
import { redactSecrets } from "../../core/redact.js";
import { findingWeight } from "../../core/scoring/score.js";
export function FindingCard({ finding: f }: { finding: Finding }) {
  return (
    <article className="finding">
      <div className="tags">
        <b className={"pill " + f.severity}>{f.severity}</b>
        <span>{f.source === "ai" ? "AI advisory" : "Rule"}</span>
        <span>{f.detector}</span>
        <span>{f.confidence} confidence</span>
        <span>
          {f.source === "rule"
            ? String(Number(findingWeight(f).toFixed(1))) + " point deduction"
            : "No score deduction"}
        </span>
      </div>
      <h4>{redactSecrets(f.message)}</h4>
      <code>
        {redactSecrets(f.file)}
        {f.line !== undefined && " · L" + String(f.line)}
      </code>
      {f.evidence && <pre>{redactSecrets(f.evidence)}</pre>}
      {f.fix && (
        <p>
          <strong>Suggested fix </strong>
          {redactSecrets(f.fix)}
        </p>
      )}
    </article>
  );
}
