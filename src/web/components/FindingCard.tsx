// Built with Antigravity IDE
import type { Finding } from "../../core/types.js";
import { redactSecrets } from "../../core/redact.js";
import { findingWeight } from "../../core/scoring/score.js";
/** `level` keeps heading order sequential: 3 under an h2 section, 4 under an h3 group. */
export function FindingCard({ finding: f, level = 3 }: { finding: Finding; level?: 3 | 4 }) {
  const Heading = level === 4 ? "h4" : "h3";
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
      <Heading>{redactSecrets(f.message)}</Heading>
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
