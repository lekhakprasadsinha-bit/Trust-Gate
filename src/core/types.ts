// Built with Antigravity IDE
/**
 * Shared domain types. This module is pure: it must run unchanged in Node and in the browser.
 */

export type Severity = "critical" | "high" | "medium" | "low";

export type Confidence = "high" | "medium" | "low";

export type Verdict = "merge" | "review" | "block";

export type DetectorId =
  | "secrets"
  | "packages"
  | "agentRules"
  | "deprecatedModels"
  | "missingTests"
  | "riskyCode"
  | "prSize";

export type FindingSource = "rule" | "ai";

export interface Finding {
  id: string;
  detector: DetectorId;
  severity: Severity;
  confidence: Confidence;
  file: string;
  line?: number;
  /** Snippet that triggered the finding. Always redacted before it is stored here. */
  evidence: string;
  message: string;
  fix?: string;
  source: FindingSource;
}

export type DiffFileStatus = "added" | "modified" | "deleted" | "renamed";

export interface AddedLine {
  /** Original text of a clipped line, used only for credential scanning. */
  fullText?: string;
  line: number;
  text: string;
}

export interface DiffFile {
  containsPrivateKeyBoundary?: boolean;
  path: string;
  status: DiffFileStatus;
  isTest: boolean;
  addedLines: AddedLine[];
  removedCount: number;
}

export interface FileRisk {
  path: string;
  riskScore: number;
  reasons: string[];
}

export type AiStatus = "ok" | "skipped" | "unavailable";

export interface AiFix {
  findingId: string;
  patch: string;
}

export interface AiTest {
  findingId?: string;
  purpose?: string;
  expected?: string;
  edgeCases?: string[];
  file: string;
  code: string;
}

export interface AiResult {
  status: AiStatus;
  summary?: string;
  fixes?: AiFix[];
  tests?: AiTest[];
}

export interface AnalysisMeta {
  durationMs: number;
  detectorsRun: DetectorId[];
  /** ISO 8601 timestamp. */
  analyzedAt: string;
}

export interface AnalysisResult {
  verdict: Verdict;
  trustScore: number;
  files: FileRisk[];
  findings: Finding[];
  ai: AiResult;
  meta: AnalysisMeta;
}

/**
 * Outcome of looking up one package name on the npm registry.
 * "unknown" means existence could not be verified.
 */
export type PackageLookup = { exists: boolean; createdAt?: string } | "unknown";

/**
 * Data a detector needs from the outside world, resolved before detectors run
 * so that every detector stays a pure function of its inputs.
 */
export interface DetectorContext {
  /** Registry results keyed by package name. */
  packages: ReadonlyMap<string, PackageLookup>;
  /** True when no registry access is available. */
  offline: boolean;
  /** ISO 8601 reference time for age checks, injected for deterministic results. */
  now: string;
}

export interface Detector {
  id: DetectorId;
  run(files: readonly DiffFile[], ctx: DetectorContext): Finding[];
}
