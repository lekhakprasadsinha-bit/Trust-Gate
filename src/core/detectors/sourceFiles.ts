// Built with Antigravity IDE
import { isDocPath, isTestPath } from "../diff/pathClassifier.js";

const SOURCE_EXTENSION = /\.(?:ts|tsx|js|jsx|mjs|cjs|py|go|java|kt|rb|rs|php|cs)$/i;
const HASH_COMMENT_EXTENSION = /\.(?:py|rb|php)$/i;
const BLOCK_CONTINUATION = /^\*(?:\s|\/|$)/;

/** True for program code that is neither a test nor documentation. */
export function isSourcePath(path: string): boolean {
  return SOURCE_EXTENSION.test(path) && !isTestPath(path) && !isDocPath(path);
}

export function isCommentLine(text: string, path: string): boolean {
  const code = text.trim();
  if (code.startsWith("//") || code.startsWith("<!--")) return true;
  if (code.startsWith("#")) return HASH_COMMENT_EXTENSION.test(path);
  if (!code.startsWith("/*") && !BLOCK_CONTINUATION.test(code)) return false;
  // Code after the closing marker means the line is not only a comment.
  const close = code.indexOf("*/");
  return close === -1 || close === code.length - 2;
}
