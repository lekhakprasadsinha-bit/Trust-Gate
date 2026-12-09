// Built with Antigravity IDE
import { describeDelta, formatDelta, type RecoveryComparison } from "../insights/recovery.js";

/** A finished recheck: the comparison and a plain description of how the change was applied. */
export interface RecoveryOutcome {
  comparison: RecoveryComparison;
  via: string;
}

const snapshot = (s: { score: number; verdict: string }) =>
  "Score " + String(s.score) + " · " + s.verdict.toUpperCase();

/** Step track plus before and after figures. Every number comes from real rule runs. */
export function RecoveryTimeline({ outcome }: { outcome?: RecoveryOutcome | undefined }) {
  const c = outcome?.comparison;
  const steps = [
    { name: "Baseline Scan", detail: c ? snapshot(c.before) : "Waiting for a recheck" },
    { name: "Patch Applied", detail: outcome ? outcome.via : "No patch applied yet" },
    { name: "Verified Recheck", detail: c ? snapshot(c.after) : "Not verified yet" },
  ];
  return (
    <div className="timeline">
      <h3>Trust Recovery Timeline</h3>
      <ol className="steps">
        {steps.map((step, index) => (
          <li key={step.name} data-state={c ? "done" : "pending"}>
            <span className="stepmark" aria-hidden="true">
              {c ? "✓" : index + 1}
            </span>
            <span>
              <strong>{step.name}</strong>
              <small>
                {c ? "Complete. " : "Pending. "}
                {step.detail}
              </small>
            </span>
          </li>
        ))}
      </ol>
      {c && (
        <dl className="deltas">
          <div>
            <dt>Score delta</dt>
            <dd className={"delta " + describeDelta(c.delta)}>
              {formatDelta(c.delta)} ({describeDelta(c.delta)})
            </dd>
          </div>
          <div>
            <dt>Resolved findings</dt>
            <dd>{c.resolved.length}</dd>
          </div>
          <div>
            <dt>Remaining findings</dt>
            <dd>{c.remaining.length}</dd>
          </div>
          <div>
            <dt>Newly introduced</dt>
            <dd>{c.introduced.length}</dd>
          </div>
        </dl>
      )}
    </div>
  );
}
