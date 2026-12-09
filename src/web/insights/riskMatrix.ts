// Built with Antigravity IDE
import type { AnalysisResult, DetectorId, Finding, Severity } from "../../core/types.js";

/** Every deterministic detector, in the order the matrix lists them. */
export const DETECTOR_IDS: readonly DetectorId[] = [
  "secrets",
  "packages",
  "agentRules",
  "deprecatedModels",
  "missingTests",
  "riskyCode",
  "prSize",
];

/** Severities from most to least severe. */
export const SEVERITY_ORDER: readonly Severity[] = ["critical", "high", "medium", "low"];

/** Text symbols that carry severity without relying on color. */
export const SEVERITY_SYMBOL: Readonly<Record<Severity, string>> = {
  critical: "\u2298",
  high: "\u25b2",
  medium: "\u25c6",
  low: "\u25cf",
};

export interface MatrixCell {
  detector: DetectorId;
  file: string;
  count: number;
  /** Most severe finding in the cell. */
  top: Severity;
}

export interface MatrixTotal {
  count: number;
  top: Severity;
}

export interface RiskMatrix {
  /** One entry per detector, including detectors without findings. */
  detectors: { id: DetectorId; total: MatrixTotal | undefined }[];
  /** The most affected files, at most `maxFiles`. */
  files: { path: string; total: MatrixTotal }[];
  /** Affected files that did not fit in `files`. */
  hiddenFiles: number;
  cells: MatrixCell[];
}

const rank = (severity: Severity) => SEVERITY_ORDER.indexOf(severity);

function worst(a: Severity, b: Severity): Severity {
  return rank(a) <= rank(b) ? a : b;
}

function add(map: Map<string, MatrixTotal>, key: string, finding: Finding): void {
  const current = map.get(key);
  map.set(key, {
    count: (current?.count ?? 0) + 1,
    top: current ? worst(current.top, finding.severity) : finding.severity,
  });
}

/**
 * Aggregates findings into detector by file counts. The result depends only on the
 * findings, so equal input always yields the same matrix.
 */
export function buildRiskMatrix(
  result: Pick<AnalysisResult, "findings">,
  maxFiles = 5,
): RiskMatrix {
  const byDetector = new Map<string, MatrixTotal>();
  const byFile = new Map<string, MatrixTotal>();
  const byCell = new Map<string, MatrixTotal>();
  for (const finding of result.findings) {
    add(byDetector, finding.detector, finding);
    add(byFile, finding.file, finding);
    add(byCell, finding.detector + "\u0000" + finding.file, finding);
  }
  const ranked = [...byFile.entries()].sort(
    ([pathA, a], [pathB, b]) =>
      rank(a.top) - rank(b.top) ||
      b.count - a.count ||
      (pathA < pathB ? -1 : pathA > pathB ? 1 : 0),
  );
  const files = ranked.slice(0, maxFiles).map(([path, total]) => ({ path, total }));
  const cells: MatrixCell[] = [];
  for (const { path } of files)
    for (const detector of DETECTOR_IDS) {
      const total = byCell.get(detector + "\u0000" + path);
      if (total) cells.push({ detector, file: path, ...total });
    }
  return {
    detectors: DETECTOR_IDS.map((id) => ({ id, total: byDetector.get(id) })),
    files,
    hiddenFiles: ranked.length - files.length,
    cells,
  };
}

/** Looks up one cell of a matrix. */
export function cellAt(matrix: RiskMatrix, detector: DetectorId, file: string) {
  return matrix.cells.find((cell) => cell.detector === detector && cell.file === file);
}
