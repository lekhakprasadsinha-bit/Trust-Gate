// Built with Antigravity IDE
import { findSecrets } from "./secretPatterns.js";

const ELLIPSIS = "…";

export function redactSecrets(text: string): string {
  let result = "";
  let copiedUpTo = 0;
  for (const { kind, start, end } of findSecrets(text)) {
    result += `${text.slice(copiedUpTo, start)}[REDACTED:${kind}]`;
    copiedUpTo = end;
  }
  return result + text.slice(copiedUpTo);
}

/** Redaction runs before truncation: a cut secret would no longer match its pattern. */
export function toEvidence(line: string, maxLength = 160): string {
  const safe = redactSecrets(line.trim());
  return safe.length <= maxLength ? safe : safe.slice(0, maxLength - 1) + ELLIPSIS;
}
