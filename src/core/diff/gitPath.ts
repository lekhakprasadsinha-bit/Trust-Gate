// Built with Antigravity IDE
const SIMPLE_ESCAPES: Record<string, string> = { t: "\t", n: "\n", r: "\r" };
const OCTAL_BYTE = /^[0-7]{3}/;

/**
 * Reads a C-style quoted path starting at the opening quote. Git writes non-ASCII
 * characters as octal UTF-8 bytes, so the bytes are collected before decoding.
 */
function readQuoted(text: string): { value: string; length: number } {
  const encoder = new TextEncoder();
  const bytes: number[] = [];
  let index = 1;
  while (index < text.length && text[index] !== '"') {
    let character = String.fromCodePoint(text.codePointAt(index) ?? 0);
    if (character === "\\") {
      const octal = OCTAL_BYTE.exec(text.slice(index + 1, index + 4));
      if (octal) {
        bytes.push(parseInt(octal[0], 8));
        index += 4;
        continue;
      }
      index += 1;
      const escaped = text[index] ?? "";
      character = SIMPLE_ESCAPES[escaped] ?? escaped;
    }
    bytes.push(...encoder.encode(character));
    index += character.length;
  }
  return { value: new TextDecoder().decode(new Uint8Array(bytes)), length: index + 1 };
}

function stripPrefix(path: string, prefix: "a/" | "b/"): string {
  return path.startsWith(prefix) ? path.slice(prefix.length) : path;
}

/** Path from a "---", "+++" or "rename" line; a trailing tab separates optional metadata. */
export function readPath(raw: string, prefix?: "a/" | "b/"): string {
  const path = raw.startsWith('"') ? readQuoted(raw).value : (raw.split("\t", 1)[0] ?? "");
  return prefix ? stripPrefix(path, prefix) : path;
}

/**
 * Splits the two paths of a "diff --git" header. Unquoted paths with spaces are
 * ambiguous, so the split where both sides name the same file is preferred.
 */
export function readGitHeaderPaths(rest: string): { oldPath: string; newPath: string } {
  let rawOld: string;
  let rawNew: string;
  if (rest.startsWith('"')) {
    const quoted = readQuoted(rest);
    rawOld = quoted.value;
    rawNew = readPath(rest.slice(quoted.length + 1));
  } else {
    const middle = (rest.length - 1) / 2;
    const isSameFile = rest.slice(2, middle) === rest.slice(middle + 3);
    const quotedStart = rest.indexOf(' "');
    let split = isSameFile ? middle : rest.indexOf(" b/");
    if (quotedStart !== -1) split = quotedStart;
    if (split === -1) split = rest.indexOf(" ");
    rawOld = rest.slice(0, split);
    rawNew = readPath(rest.slice(split + 1));
  }
  return { oldPath: stripPrefix(rawOld, "a/"), newPath: stripPrefix(rawNew, "b/") };
}
