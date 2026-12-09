// Built with Antigravity IDE
import type { AnalysisResult } from "../../core/types.js";
import { showInvisible } from "../../core/detectors/text.js";
import { redactSecrets } from "../../core/redact.js";
import { buildRiskMatrix, cellAt, SEVERITY_SYMBOL } from "../insights/riskMatrix.js";

interface Props {
  result: Pick<AnalysisResult, "findings">;
  /** Detector currently filtering the findings, or an empty string. */
  detector: string;
  /** File currently filtering the findings, or an empty string. */
  file: string;
  /** Receives the next detector and file filter values. */
  onSelect: (detector: string, file: string) => void;
}

function Count({ top, count }: { top: keyof typeof SEVERITY_SYMBOL; count: number }) {
  return (
    <>
      <span aria-hidden="true">{SEVERITY_SYMBOL[top]} </span>
      {top} · {count}
    </>
  );
}

/**
 * Detector by file matrix. Every header and cell is a native button, so Enter and Space
 * work, and each button reports its state with `aria-pressed`.
 */
export function RiskMatrix({ result, detector, file, onSelect }: Props) {
  const matrix = buildRiskMatrix(result);
  if (!matrix.files.length)
    return (
      <div className="pad matrix-wrap">
        <h3>Risk Intelligence Matrix</h3>
        <p>No findings to map. All seven detectors are clear for this diff.</p>
      </div>
    );
  return (
    <div className="pad matrix-wrap">
      <div className="matrix-head">
        <h3>Risk Intelligence Matrix</h3>
        {(detector || file) && (
          <button
            type="button"
            onClick={() => {
              onSelect("", "");
            }}
          >
            Clear matrix filter
          </button>
        )}
      </div>
      <p className="matrix-help">
        Select a detector, a file or a cell to filter the findings below.
        {matrix.hiddenFiles > 0 &&
          " Showing the " +
            String(matrix.files.length) +
            " most affected files; " +
            String(matrix.hiddenFiles) +
            " more are listed below."}
      </p>
      <table className="matrix">
        <caption className="sr">Findings by detector and file</caption>
        <thead>
          <tr>
            <th scope="col">Detector</th>
            {matrix.files.map(({ path, total }) => (
              <th scope="col" key={path}>
                <button
                  type="button"
                  aria-pressed={file === path}
                  onClick={() => {
                    onSelect(detector, file === path ? "" : path);
                  }}
                >
                  <code>{showInvisible(redactSecrets(path))}</code> ({total.count})
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {matrix.detectors.map(({ id, total }) => (
            <tr key={id}>
              <th scope="row">
                <button
                  type="button"
                  disabled={!total}
                  aria-pressed={detector === id}
                  onClick={() => {
                    onSelect(detector === id ? "" : id, file);
                  }}
                >
                  {id} ({total?.count ?? 0})
                </button>
              </th>
              {matrix.files.map(({ path }) => {
                const cell = cellAt(matrix, id, path);
                const displayPath = showInvisible(redactSecrets(path));
                return (
                  <td key={path} data-file={displayPath} data-empty={!cell}>
                    {cell ? (
                      <button
                        type="button"
                        aria-pressed={detector === id && file === path}
                        onClick={() => {
                          onSelect(id, path);
                        }}
                      >
                        <span className="sr">
                          {id} in {displayPath},{" "}
                        </span>
                        <Count top={cell.top} count={cell.count} />
                      </button>
                    ) : (
                      <span aria-hidden="true">–</span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
