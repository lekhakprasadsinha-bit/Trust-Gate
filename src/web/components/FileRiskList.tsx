// Built with Antigravity IDE
import { useState } from "react";
import type { AnalysisResult } from "../../core/types.js";
import { showInvisible } from "../../core/detectors/text.js";
import { redactSecrets } from "../../core/redact.js";
import { FindingCard } from "./FindingCard.js";
import { RiskMatrix } from "./RiskMatrix.js";
export function FileRiskList({ result: r }: { result: AnalysisResult }) {
  const [severity, setSeverity] = useState("");
  const [detector, setDetector] = useState("");
  const [source, setSource] = useState("");
  const [query, setQuery] = useState("");
  const [matrixFile, setMatrixFile] = useState("");
  const active = Boolean(severity || detector || source || query || matrixFile);
  const visible = r.findings.filter(
    (f) =>
      (!severity || f.severity === severity) &&
      (!detector || f.detector === detector) &&
      (!source || f.source === source) &&
      (!matrixFile || f.file === matrixFile) &&
      redactSecrets(f.file).toLowerCase().includes(query.trim().toLowerCase()),
  );
  const paths = new Set(r.files.map((f) => f.path));
  const other = visible.filter((f) => !paths.has(f.file));
  return (
    <section id="findings" className="panel">
      <div className="panelhead">
        <h2>File risk</h2>
        <small>Ranked by rule risk</small>
      </div>
      <RiskMatrix
        result={r}
        detector={detector}
        file={matrixFile}
        onSelect={(nextDetector, nextFile) => {
          setDetector(nextDetector);
          setMatrixFile(nextFile);
        }}
      />
      <div className="pad filters">
        {(
          [
            ["severity", "Severity", severity, setSeverity, ["critical", "high", "medium", "low"]],
            [
              "detector",
              "Detector",
              detector,
              setDetector,
              [...new Set(r.findings.map((f) => f.detector))],
            ],
            ["source", "Source", source, setSource, ["rule", "ai"]],
          ] as const
        ).map(([key, label, value, set, options]) => (
          <div key={key} className="filter-field">
            <label htmlFor={"filter-" + key}>{label}</label>
            <select
              id={"filter-" + key}
              value={value}
              onChange={(e) => {
                set(e.target.value);
              }}
            >
              <option value="">All</option>
              {options.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </div>
        ))}
        <div className="filter-field">
          <label htmlFor="filter-file-path">File path</label>
          <input
            id="filter-file-path"
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
            }}
          />
        </div>
        <button
          type="button"
          disabled={!active}
          onClick={() => {
            setQuery("");
            setMatrixFile("");
            setSource("");
            setDetector("");
            setSeverity("");
          }}
        >
          Reset filters
        </button>
        <small role="status">
          {visible.length} of {r.findings.length} findings
        </small>
      </div>
      {active && !visible.length && <p className="pad">No findings match these filters.</p>}
      {r.files.map((f) => {
        const findings = visible.filter((item) => item.file === f.path);
        if (active && !findings.length) return null;
        return (
          <details key={f.path} open={findings.length > 0 && visible[0]?.file === f.path}>
            <summary>
              <code>{showInvisible(redactSecrets(f.path))}</code>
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
            <FindingCard finding={f} key={f.id} level={4} />
          ))}
        </div>
      )}
    </section>
  );
}
