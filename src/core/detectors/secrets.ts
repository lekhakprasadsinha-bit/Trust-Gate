// Built with Antigravity IDE
import { isDocPath } from "../diff/pathClassifier.js";
import { findSecrets, type SecretKind } from "../secretPatterns.js";
import type { Confidence, Detector, DiffFile, Finding, Severity } from "../types.js";
import { capFindings, createFinding } from "./findings.js";

interface SecretRule {
  severity: Severity;
  confidence: Confidence;
  message: string;
}

const ROTATE_FIX =
  "Remove the value from the code, load it from an environment variable or a secret manager, and rotate it.";

const SECRET_RULES: Readonly<Record<SecretKind, SecretRule>> = {
  googleApiKey: {
    severity: "critical",
    confidence: "high",
    message:
      "Google API key committed. Such keys can also authenticate to the Gemini API: restrict the key to the APIs and callers that need it, and rotate it.",
  },
  githubToken: {
    severity: "critical",
    confidence: "high",
    message: "GitHub token committed. Anyone who reads it can act as its owner: revoke it now.",
  },
  awsAccessKeyId: {
    severity: "critical",
    confidence: "high",
    message: "AWS access key id committed. Deactivate the key pair and check its recent activity.",
  },
  privateKeyHeader: {
    severity: "critical",
    confidence: "high",
    message: "Private key committed. Treat the key as compromised and replace it everywhere.",
  },
  slackToken: {
    severity: "high",
    confidence: "high",
    message: "Slack token committed. Revoke it in the workspace and issue a new one.",
  },
  urlPassword: {
    severity: "high",
    confidence: "high",
    message: "A connection URL contains an embedded password.",
  },
  passwordAssignment: {
    severity: "high",
    confidence: "medium",
    message: "Hard-coded password, secret, API key or token assigned in code.",
  },
};

/** "test" counts only as a whole word, so real values such as "contest2024" are still reported. */
const PLACEHOLDER =
  /example|changeme|your_|xxxx|placeholder|dummy|(?<![a-z])test(?![a-z])|<[^<>]*>|\$\{[^{}]*\}|^(.)\1*$/i;
const ENV_FILE = /(?:^|\/)\.env(?:\.[^/]+)?$/i;
const ENV_TEMPLATE = /\.(?:example|sample|template)$/i;

function scanLines(file: DiffFile): Finding[] {
  const isLowRiskPath = file.isTest || isDocPath(file.path);
  // Secret patterns are linear-time, so unlike other detectors every added line is scanned.
  // Skipping long lines would let padding hide a credential.
  return file.addedLines.flatMap(({ line, text, fullText }) =>
    findSecrets(fullText ?? text).flatMap(({ kind, start, end }, index) => {
      const isPassword = kind === "passwordAssignment";
      if (isPassword && PLACEHOLDER.test((fullText ?? text).slice(start, end))) return [];
      const { severity, confidence, message } = SECRET_RULES[kind];
      const downgrade = isPassword && isLowRiskPath;
      return createFinding("secrets", {
        rule: `${kind}#${index}`,
        file: file.path,
        line,
        severity: downgrade ? "low" : severity,
        confidence: downgrade ? "low" : confidence,
        evidence: fullText ? `[REDACTED:${kind}]` : text,
        message,
        fix: ROTATE_FIX,
      });
    }),
  );
}

function scanFileName(file: DiffFile): Finding[] {
  const isNewEnvFile =
    file.status === "added" && ENV_FILE.test(file.path) && !ENV_TEMPLATE.test(file.path);
  if (!isNewEnvFile) return [];
  return [
    createFinding("secrets", {
      rule: "envFile",
      file: file.path,
      severity: "high",
      confidence: "high",
      evidence: file.path,
      message: "Environment file added. These files usually hold live credentials.",
      fix: "Remove the file, add it to .gitignore, commit an .env.example without values, and rotate anything it contained.",
    }),
  ];
}

export const secretsDetector: Detector = {
  id: "secrets",
  run(files) {
    return capFindings(files.flatMap((file) => [...scanFileName(file), ...scanLines(file)]));
  },
};
