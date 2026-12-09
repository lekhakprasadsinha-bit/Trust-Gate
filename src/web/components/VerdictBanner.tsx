// Built with Antigravity IDE
import type { AnalysisResult } from "../../core/types.js";
import { findingWeight } from "../../core/scoring/score.js";
import { redactSecrets } from "../../core/redact.js";
import type { Mode } from "../api/client.js";
export function VerdictBanner({
  result: r,
  mode,
  label,
}: {
  result: AnalysisResult;
  mode: Mode;
  label: string;
}) {
  const rules = r.findings.filter((f) => f.source === "rule");
  const first = rules[0];
  return (
    <section className="panel verdict">
      <div className="panelhead">
        <h2>Review verdict</h2>
        <small>
          {mode === "local"
            ? "Local analysis"
            : r.ai.status === "ok"
              ? "AI-assisted"
              : "Server rules"}
        </small>
      </div>
      <div className="verdictbody">
        <div className={"decision " + r.verdict}>
          <span aria-hidden="true">
            {r.verdict === "block" ? "⊘" : r.verdict === "review" ? "△" : "✓"}
          </span>{" "}
          {r.verdict.toUpperCase()}
        </div>
        <h3>
          {r.verdict === "block"
            ? "Resolve before merging"
            : r.verdict === "review"
              ? "Review before merging"
              : "Ready for human review"}
        </h3>
        <p className="filelabel">{label}</p>
        <div className="score">
          <strong>{r.trustScore}</strong>
          <span>/ 100</span>
          <b>Trust Score</b>
        </div>
        <meter min="0" max="100" value={r.trustScore} aria-label="Trust Score" />
        <div className="counts">
          {(["critical", "high", "medium", "low"] as const).map((s) => (
            <div key={s}>
              <strong>{r.findings.filter((f) => f.severity === s).length}</strong>
              <span>
                <i className={s} />
                {s}
              </span>
            </div>
          ))}
        </div>
        <p className="metrics">
          {r.meta.detectorsRun.length} detectors ran · {r.files.length} files ·{" "}
          {Math.round(r.meta.durationMs)} ms
        </p>
        <p>
          Rule deductions: {Number(rules.reduce((sum, f) => sum + findingWeight(f), 0).toFixed(1))}{" "}
          points before rounding and the zero floor.
        </p>
        <p>
          <strong>Next action </strong>
          {redactSecrets(
            first?.fix ?? first?.message ?? "Review the diff and run the relevant tests.",
          )}
        </p>
        <ul aria-label="Detector results">
          {(
            [
              "secrets",
              "packages",
              "agentRules",
              "deprecatedModels",
              "missingTests",
              "riskyCode",
              "prSize",
            ] as const
          ).map((id) => (
            <li key={id}>
              {id}:{" "}
              {r.meta.detectorsRun.includes(id)
                ? String(rules.filter((f) => f.detector === id).length) + " findings"
                : "Did not run"}
            </li>
          ))}
        </ul>
        <p className="note">
          Trust Score and verdict are determined by rules. AI suggestions are advisory.
        </p>
      </div>
    </section>
  );
}
