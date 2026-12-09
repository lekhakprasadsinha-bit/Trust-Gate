// Built with Antigravity IDE
import { useState } from "react";
import { showInvisible } from "../core/detectors/text.js";
import { redactSecrets } from "../core/redact.js";
import { useAnalyze } from "./hooks/useAnalyze.js";
import { SkipLink } from "./components/SkipLink.js";
import { DiffInput } from "./components/DiffInput.js";
import { VerdictBanner } from "./components/VerdictBanner.js";
import { FileRiskList } from "./components/FileRiskList.js";
import { AiInsights } from "./components/AiInsights.js";
import { Recheck } from "./components/Recheck.js";
import { ChecklistExport, TeamExports } from "./components/ChecklistExport.js";
import "./styles/dashboard.css";
/** Root TrustGate workspace coordinating diff intake, analysis results, remediation, and exports. */
export function App() {
  const review = useAnalyze();
  const [comparison, setComparison] = useState({ snapshot: review.snapshot, summary: "" });
  const { result, mode, label } = review.snapshot;
  return (
    <>
      <SkipLink />
      <header>
        <div className="shell nav">
          <a className="brand" href="#main-content">
            <img src="/trustgate-icon.png" width={32} height={32} alt="" />
            TrustGate
          </a>
          <span className="tagline">Know what you're merging.</span>
          <nav aria-label="Workspace">
            <a href="#input">Diff input</a>
            <a href="#results">Results</a>
            <a href="#remediation">Remediation</a>
          </nav>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="shell">
        <div className="intro">
          <h1>Pull request review</h1>
          <p>Review code changes for security, reliability, and risks in AI-generated code.</p>
        </div>
        <div className="workspace">
          <DiffInput review={review} />
          <VerdictBanner result={result} mode={mode} label={label} />
        </div>
        <p className="status" role="status">
          {review.notice}
        </p>
        <section aria-labelledby="results" aria-busy={review.busy}>
          <div className="resulttitle">
            <h2 id="results" tabIndex={-1}>
              Analysis results
            </h2>
            <span>Last analyzed · {showInvisible(redactSecrets(label))}</span>
          </div>
          <div className="stack">
            <FileRiskList key={review.snapshot.id} result={result} />
            <div id="remediation">
              <AiInsights result={result} local={mode === "local"} />
            </div>
            {review.snapshot.diff ? (
              <Recheck
                key={review.snapshot.id}
                diff={review.snapshot.diff}
                fixes={result.ai.fixes ?? []}
                onComparison={(summary) => {
                  setComparison({ snapshot: review.snapshot, summary });
                }}
              />
            ) : null}
            <ChecklistExport
              result={result}
              mode={mode}
              comparison={comparison.snapshot === review.snapshot ? comparison.summary : ""}
            />
          </div>
        </section>
        <TeamExports result={result} mode={mode} />
      </main>
      <footer className="shell">Sample diffs are synthetic and use fabricated credentials.</footer>
    </>
  );
}
