// Built with Antigravity IDE
import { validatedFiles } from "./client.js";

// Only replace lines already added by a canonical diff. Equal line counts preserve
// every later hunk coordinate, even when several selected fixes target one file.
function reject(): never {
  throw new Error("Patch cannot be matched exactly to the supplied additions.");
}
export function applySuggestions(original: string, patches: string[]): string {
  const files = validatedFiles(original);
  const lines = original.replaceAll("\r\n", "\n").split("\n");
  const locations = new Map<string, number>();
  const seen = new Set<string>();
  let path = "",
    line = 0,
    remaining = 0;
  for (const [index, text] of lines.entries()) {
    if (text.startsWith("diff --git ")) {
      path = "";
      remaining = 0;
      const header = /^diff --git a\/(\S+) b\/\1$/.exec(text);
      if (header) {
        path = header[1] ?? reject();
        if (seen.has(path)) reject();
        seen.add(path);
      }
    } else if (text.startsWith("@@ ")) {
      const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(text);
      if (!hunk) reject();
      line = Number(hunk[1]);
      remaining = Number(hunk[2] ?? 1);
    } else if (remaining && (text.startsWith("+") || text.startsWith(" "))) {
      if (text.startsWith("+") && path) {
        const key = path + ":" + String(line);
        if (locations.has(key)) reject();
        locations.set(key, index);
      }
      line++;
      remaining--;
    } else if (text.startsWith("--- ") || text.startsWith("+++ ")) {
      if (text.startsWith("+++ ") && text !== "+++ b/" + path) path = "";
    }
  }
  if (
    files.length !== seen.size ||
    files.some((f) => !seen.has(f.path) || !["modified", "added"].includes(f.status))
  )
    reject();
  const used = new Set<number>();
  for (const patch of patches) {
    const [from, to, header, ...body] = patch.replace(/\r?\n$/, "").split(/\r?\n/);
    const file = from?.slice(6);
    if (
      !file ||
      !/^[\w./-]+$/.test(file) ||
      file.split("/").some((part) => !part || part === "." || part === ".." || part === ".git") ||
      from !== "--- a/" + file ||
      to !== "+++ b/" + file ||
      !files.some((f) => f.path === file)
    )
      reject();
    const hunk = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@$/.exec(header ?? "");
    if (!hunk || hunk[1] !== hunk[3]) reject();
    const count = Number(hunk[2] ?? 1),
      start = Number(hunk[1]);
    if (!count || Number(hunk[4] ?? 1) !== count || body.length !== count * 2) reject();
    for (let offset = 0; offset < count; offset++) {
      const old = body[offset] ?? reject(),
        next = body[count + offset] ?? reject();
      const index = locations.get(file + ":" + String(start + offset));
      if (
        !files
          .find((f) => f.path === file)
          ?.addedLines.some((l) => l.line === start + offset && l.text === old.slice(1))
      )
        reject();
      if (
        index === undefined ||
        used.has(index) ||
        !old.startsWith("-") ||
        !next.startsWith("+") ||
        lines[index] !== "+" + old.slice(1)
      )
        reject();
      used.add(index);
      lines[index] = next;
    }
  }
  const candidate = lines.join("\n");
  validatedFiles(candidate);
  return candidate;
}
