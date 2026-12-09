// Built with Antigravity IDE
import { PR_LEVEL_FILE } from "../../core/detectors/constants.js";
import { safePath } from "../../core/diff/safePath.js";
import { redactSecrets } from "../../core/redact.js";
import type { AnalysisResult, DetectorId, Finding, Severity } from "../../core/types.js";
import { DETECTOR_IDS } from "./riskMatrix.js";

export const SARIF_VERSION = "2.1.0";
export const SARIF_SCHEMA = "https://json.schemastore.org/sarif-2.1.0.json";
const MAX_TEXT = 1000;

export type SarifLevel = "error" | "warning" | "note";

export interface SarifResult {
  ruleId: DetectorId;
  ruleIndex: number;
  level: SarifLevel;
  message: { text: string };
  locations?: {
    physicalLocation: {
      artifactLocation: { uri: string; uriBaseId: "%SRCROOT%" };
      region?: { startLine: number };
    };
  }[];
  properties: { severity: Severity; confidence: Finding["confidence"]; source: Finding["source"] };
}

export interface SarifLog {
  $schema: string;
  version: typeof SARIF_VERSION;
  runs: {
    tool: {
      driver: {
        name: "TrustGate";
        rules: {
          id: DetectorId;
          name: string;
          shortDescription: { text: string };
          defaultConfiguration: { level: SarifLevel };
        }[];
      };
    };
    invocations: { executionSuccessful: true }[];
    results: SarifResult[];
    properties: { trustScore: number; verdict: AnalysisResult["verdict"]; mode: string };
  }[];
}

const LEVEL: Readonly<Record<Severity, SarifLevel>> = {
  critical: "error",
  high: "error",
  medium: "warning",
  low: "note",
};

const RULE_TITLES: Readonly<Record<DetectorId, string>> = {
  secrets: "Hard-coded credentials",
  packages: "Unknown or risky packages",
  agentRules: "Unsafe agent rule files",
  deprecatedModels: "Deprecated model identifiers",
  missingTests: "Source changes without tests",
  riskyCode: "Risky code constructs",
  prSize: "Oversized pull request",
};

/** Redacts credentials, removes control and invisible characters and bounds the length. */
export function sanitizeText(value: string): string {
  const clean = redactSecrets(value)
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, " ")
    .trim();
  return clean.length > MAX_TEXT ? clean.slice(0, MAX_TEXT - 1) + "\u2026" : clean;
}

/** Relative, percent-encoded URI, or undefined when the path is unsafe or not a file path. */
export function artifactUri(file: string): string | undefined {
  if (file === PR_LEVEL_FILE) return undefined;
  const path = redactSecrets(file);
  if (!safePath(path)) return undefined;
  return path.split("/").map(encodeURIComponent).join("/");
}

function toResult(finding: Finding): SarifResult {
  const uri = artifactUri(finding.file);
  const advisory = finding.source === "ai";
  const fix = finding.fix ? " Fix: " + finding.fix : "";
  return {
    ruleId: finding.detector,
    ruleIndex: DETECTOR_IDS.indexOf(finding.detector),
    level: advisory ? "note" : LEVEL[finding.severity],
    message: { text: sanitizeText((advisory ? "Advisory (AI): " : "") + finding.message + fix) },
    ...(uri && {
      locations: [
        {
          physicalLocation: {
            artifactLocation: { uri, uriBaseId: "%SRCROOT%" as const },
            ...(finding.line !== undefined &&
              finding.line > 0 && {
                region: { startLine: finding.line },
              }),
          },
        },
      ],
    }),
    properties: {
      severity: finding.severity,
      confidence: finding.confidence,
      source: finding.source,
    },
  };
}

/** Builds a SARIF 2.1.0 log suitable for GitHub code scanning upload. */
export function toSarif(result: AnalysisResult, mode: string): SarifLog {
  return {
    $schema: SARIF_SCHEMA,
    version: SARIF_VERSION,
    runs: [
      {
        tool: {
          driver: {
            name: "TrustGate",
            rules: DETECTOR_IDS.map((id) => ({
              id,
              name: id,
              shortDescription: { text: RULE_TITLES[id] },
              defaultConfiguration: { level: "warning" as const },
            })),
          },
        },
        invocations: [{ executionSuccessful: true }],
        results: result.findings.map(toResult),
        properties: {
          trustScore: result.trustScore,
          verdict: result.verdict,
          mode: sanitizeText(mode),
        },
      },
    ],
  };
}

/** Serialized SARIF. A final pass redacts every string, so the output is safe to share. */
export function sarifJson(result: AnalysisResult, mode: string): string {
  return JSON.stringify(
    toSarif(result, mode),
    (_key, value: unknown) => (typeof value === "string" ? redactSecrets(value) : value),
    2,
  );
}
