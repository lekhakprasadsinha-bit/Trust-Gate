// Built with Antigravity IDE
import type { AnalysisResult } from "../../core/types.js";
import { redactSecrets } from "../../core/redact.js";
import { FindingCard } from "./FindingCard.js";
export function FileRiskList({ result: r }: { result: AnalysisResult }) {
  const paths = new Set(r.files.map((f) => f.path));
  const other = r.findings.filter((f) => !paths.has(f.file));
  return (
    <section id="findings" className="panel">
      <div className="panelhead">
        <h2>File risk</h2>
        <small>Ranked by rule risk</small>
      </div>
      {r.files.map((f) => {
        const findings = r.findings.filter((item) => item.file === f.path);
        return (
          <details key={f.path} open={findings.length > 0 && r.findings[0]?.file === f.path}>
            <summary>
              <code>{redactSecrets(f.path)}</code>
              <span>{findings.length} findings</span>
              <b>Risk {f.riskScore}</b>
            </summary>
            {findings.length ? (
              findings.map((item) => <FindingCard key={item.id} finding={item} />)
            ) : (
              <p className="pad">No findings in this file.</p>
            )}
          </details>
        );
      })}
      {other.length > 0 && (
        <div className="pad">
          <h3>Pull request findings</h3>
          {other.map((f) => (
            <FindingCard finding={f} key={f.id} />
          ))}
        </div>
      )}
    </section>
  );
}
