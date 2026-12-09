// Built with Antigravity IDE
import type { AnalysisResult } from "../../core/types.js";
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
        <p className="note">
          Trust Score and verdict are determined by rules. AI suggestions are advisory.
        </p>
      </div>
    </section>
  );
}
