// Built with Antigravity IDE
import { parseDiff } from "../../src/core/diff/parseDiff.js";
import type { DiffFile } from "../../src/core/types.js";

export interface FileSpec {
  path: string;
  status?: "added" | "modified" | "deleted";
  addedLines?: readonly string[];
}

function toSection({ path, status = "modified", addedLines = [] }: FileSpec): string[] {
  const header = `diff --git a/${path} b/${path}`;
  if (status === "deleted") {
    return [header, "deleted file mode 100644", `--- a/${path}`, "+++ /dev/null"].concat(
      "@@ -1 +0,0 @@",
      "-removed",
    );
  }
  const isNew = status === "added";
  return [
    header,
    ...(isNew ? ["new file mode 100644"] : []),
    isNew ? "--- /dev/null" : `--- a/${path}`,
    `+++ b/${path}`,
    `@@ -0,0 +1,${addedLines.length} @@`,
    ...addedLines.map((line) => `+${line}`),
  ];
}

export function buildDiff(specs: readonly FileSpec[]): string {
  return `${specs.flatMap(toSection).join("\n")}\n`;
}

export function buildFiles(specs: readonly FileSpec[]): DiffFile[] {
  return parseDiff(buildDiff(specs));
}
