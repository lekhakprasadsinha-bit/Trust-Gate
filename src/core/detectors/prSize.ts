// Built with Antigravity IDE
import type { Detector, DiffFile, Severity } from "../types.js";
import { PR_LEVEL_FILE } from "./constants.js";
import { createFinding } from "./findings.js";

const REVIEWABLE = { lines: 400, files: 15 };
const OVERSIZED = { lines: 1000, files: 40 };
const LISTED_GROUPS = 5;

/** Lockfiles, minified files, build output and snapshots are not reviewed by hand. */
const GENERATED_PATH =
  /(?:^|\/)(?:package-lock\.json|yarn\.lock|pnpm-lock\.yaml)$|\.min\.[a-z]+$|(?:^|\/)(?:dist|build|__snapshots__)\/|\.snap$/i;

const changedLines = ({ addedLines, removedCount }: DiffFile): number =>
  addedLines.length + removedCount;

function rate(lines: number, files: number): Severity | undefined {
  if (lines > OVERSIZED.lines || files > OVERSIZED.files) return "high";
  if (lines > REVIEWABLE.lines || files > REVIEWABLE.files) return "medium";
  return undefined;
}

function summarizeAreas(files: readonly DiffFile[]): string {
  const areas = new Map<string, { files: number; lines: number }>();
  for (const file of files) {
    const name = file.path.split("/").slice(0, 2).join("/");
    const area = areas.get(name) ?? { files: 0, lines: 0 };
    areas.set(name, { files: area.files + 1, lines: area.lines + changedLines(file) });
  }
  return [...areas]
    .sort(([, a], [, b]) => b.lines - a.lines || b.files - a.files)
    .slice(0, LISTED_GROUPS)
    .map(([name, area]) => `${name} (${area.files} files, ${area.lines} lines)`)
    .join("; ");
}

export const prSizeDetector: Detector = {
  id: "prSize",
  run(files) {
    const counted = files.filter((file) => !GENERATED_PATH.test(file.path));
    const lines = counted.reduce((sum, file) => sum + changedLines(file), 0);
    const severity = rate(lines, counted.length);
    if (!severity) return [];
    const totals = `${lines} changed lines in ${counted.length} files`;
    return [
      createFinding("prSize", {
        rule: "size",
        file: PR_LEVEL_FILE,
        severity,
        confidence: "high",
        evidence:
          totals +
          " (+" +
          String(counted.reduce((n, f) => n + f.addedLines.length, 0)) +
          " / -" +
          String(counted.reduce((n, f) => n + f.removedCount, 0)) +
          "). Medium above 400 lines or 15 files. High above 1000 lines or 40 files.",
        message: `Large pull request: ${totals}, too much to review carefully.`,
        fix: `Split the pull request by area: ${summarizeAreas(counted)}. Groups follow paths; check cross-area dependencies before splitting.`,
      }),
    ];
  },
};
