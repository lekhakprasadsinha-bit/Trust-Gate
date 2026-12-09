// Built with Antigravity IDE
import type { AnalysisResult } from "../../core/types.js";
import { SEVERITY_WEIGHT, CONFIDENCE_FACTOR, findingWeight } from "../../core/scoring/score.js";
import { showInvisible } from "../../core/detectors/text.js";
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
        <p className="filelabel">{showInvisible(redactSecrets(label))}</p>
        <div className="score">
          <svg
            className={"ring " + r.verdict}
            viewBox="0 0 100 100"
            aria-hidden="true"
            focusable="false"
          >
            <circle className="ring-track" cx="50" cy="50" r="44" />
            <circle
              className="ring-fill"
              cx="50"
              cy="50"
              r="44"
              pathLength="100"
              strokeDasharray="100"
              strokeDashoffset={100 - r.trustScore}
              transform="rotate(-90 50 50)"
            />
          </svg>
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
        <details>
          <summary>Why this score?</summary>
          <p>
            Rule deductions:{" "}
            {Number(rules.reduce((sum, f) => sum + findingWeight(f), 0).toFixed(1))} points.
            Subtract the total from 100, round to the nearest integer, then apply a floor of zero.
          </p>
          <p>
            Severity weights:{" "}
            {Object.entries(SEVERITY_WEIGHT)
              .map(([name, n]) => name + " " + String(n))
              .join(", ")}
            . Confidence multipliers:{" "}
            {Object.entries(CONFIDENCE_FACTOR)
              .map(([name, n]) => name + " \u00d7" + String(n))
              .join(", ")}
            .
          </p>
          <p>
            {r.verdict === "block"
              ? "A critical rule finding has medium or high confidence."
              : r.verdict === "review"
                ? "A high-severity rule finding or a score below 60 requires review."
                : "The score is at least 60 and no rule meets a block or review condition."}{" "}
            This score is a heuristic. Review the evidence and test the change.
          </p>
        </details>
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
