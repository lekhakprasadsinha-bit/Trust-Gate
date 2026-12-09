// Built with Antigravity IDE
/**
 * Single source of truth for secret detection. Patterns are stored as source strings so
 * each use gets a fresh RegExp with no shared lastIndex. None nests quantifiers, which
 * keeps matching linear on hostile input.
 */
export type SecretKind =
  | "googleApiKey"
  | "githubToken"
  | "awsAccessKeyId"
  | "privateKeyHeader"
  | "slackToken"
  | "urlPassword"
  | "passwordAssignment";

export interface SecretPattern {
  readonly kind: SecretKind;
  readonly description: string;
  /** Quoted capture groups, when present, limit a match to its sensitive value. */
  readonly source: string;
  readonly flags: string;
}

export interface SecretMatch {
  kind: SecretKind;
  start: number;
  end: number;
}

/** Ordered from most to least specific: when matches overlap, the earlier kind wins. */
export const SECRET_PATTERNS: readonly SecretPattern[] = [
  {
    kind: "googleApiKey",
    description: "Google API key",
    source: "AIza[0-9A-Za-z_-]{35,}",
    flags: "g",
  },
  {
    kind: "githubToken",
    description: "GitHub token",
    source: "(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{22,})",
    flags: "g",
  },
  {
    kind: "awsAccessKeyId",
    description: "AWS access key id",
    source: "\\b(?:AKIA|ASIA)[0-9A-Z]{16}\\b",
    flags: "g",
  },
  {
    kind: "privateKeyHeader",
    description: "Private key",
    // Also consumes any key material that follows the header, so it cannot leak.
    source:
      "-----BEGIN (?:(?:RSA|EC|DSA|OPENSSH|ENCRYPTED|PGP) )?PRIVATE KEY(?: BLOCK)?-----[A-Za-z0-9+/=\\\\\\s-]*",
    flags: "g",
  },
  {
    kind: "slackToken",
    description: "Slack token",
    source: "xox[abprs]-[A-Za-z0-9-]{10,}",
    flags: "g",
  },
  {
    kind: "urlPassword",
    description: "Password in URL credentials",
    source:
      "\\b(?:https?|postgres(?:ql)?|mysql|mongodb(?:\\+srv)?|rediss?):\\/\\/[^\\s/@:?#]+:(?<urlPassword>[^\\s/@?#]+)@",
    flags: "dgi",
  },
  {
    kind: "passwordAssignment",
    description: "Hard-coded password, secret, API key or token",
    // The closing quote may be missing when a very long line was cut short.
    source:
      "(?:password|passwd|secret(?:[_-]?key)?|api[ _-]?key|token)[\"']?\\s{0,10}(?::=|=>|=|:)\\s{0,10}" +
      "(?:\"(?<doubleQuoted>[^\"]{8,})(?:\"|$)|'(?<singleQuoted>[^']{8,})(?:'|$)|`(?<backtickQuoted>[^`]{8,})(?:`|$))",
    flags: "dgi",
  },
];

const REDACTION_MARKER = /^\[REDACTED:[A-Za-z]+\]$/;

export function findSecrets(line: string): SecretMatch[] {
  const candidates = SECRET_PATTERNS.flatMap(({ kind, source, flags }, priority) =>
    Array.from(line.matchAll(new RegExp(source, flags)), (match) => {
      const [start, end] = match.indices?.groups?.doubleQuoted ??
        match.indices?.groups?.singleQuoted ??
        match.indices?.groups?.backtickQuoted ??
        match.indices?.groups?.urlPassword ?? [match.index, match.index + match[0].length];
      return { kind, start, end, priority };
    }),
  )
    // Already-redacted text must stay as it is, so redacting twice never changes a label.
    .filter(({ start, end }) => !REDACTION_MARKER.test(line.slice(start, end)))
    .sort((a, b) => a.start - b.start || a.priority - b.priority);

  // Overlapping matches are merged rather than dropped so no part of a secret stays visible.
  const merged: typeof candidates = [];
  for (const candidate of candidates) {
    const previous = merged.at(-1);
    if (!previous || candidate.start >= previous.end) {
      merged.push(candidate);
      continue;
    }
    previous.end = Math.max(previous.end, candidate.end);
    if (candidate.priority < previous.priority) {
      previous.kind = candidate.kind;
      previous.priority = candidate.priority;
    }
  }
  return merged.map(({ kind, start, end }) => ({ kind, start, end }));
}
