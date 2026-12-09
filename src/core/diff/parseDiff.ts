// Built with Antigravity IDE
import { redactSecrets } from "../redact.js";
import type { AddedLine, DiffFile, DiffFileStatus } from "../types.js";
import { DiffParseError } from "./errors.js";
import { readGitHeaderPaths, readPath } from "./gitPath.js";
import { isTestPath } from "./pathClassifier.js";

const DEFAULT_MAX_FILES = 300;
const MAX_LINE_LENGTH = 2000;
const GIT_HEADER = "diff --git ";
const NULL_PATH = "/dev/null";
const HUNK_HEADER = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

interface FileDraft {
  containsPrivateKeyBoundary?: boolean;
  path: string;
  status: DiffFileStatus;
  addedLines: AddedLine[];
  removedCount: number;
  /** True while a "diff --git" section can still receive its "---"/"+++" pair. */
  awaitsPathHeaders: boolean;
}

/** Line budget of the open hunk; it decides whether "---" is content or a header. */
interface Hunk {
  oldRemaining: number;
  newRemaining: number;
  nextLine: number;
}

function readHunkHeader(line: string): Hunk | undefined {
  const match = HUNK_HEADER.exec(line);
  if (!match) return undefined;
  return {
    oldRemaining: Number(match[1] ?? 1),
    nextLine: Number(match[2]),
    newRemaining: Number(match[3] ?? 1),
  };
}

/** Consumes one line of hunk content; returns false if the line does not belong to the hunk. */
function consumeHunkLine(line: string, hunk: Hunk, file: FileDraft): boolean {
  const marker = line[0] ?? " ";
  if (marker === "\\") return true;
  if (hunk.oldRemaining <= 0 && hunk.newRemaining <= 0) return false;
  if (/^[ +-].*-----((?:BEGIN|END) (?:[A-Z]+ )?PRIVATE KEY(?: BLOCK)?)-----/.test(line))
    file.containsPrivateKeyBoundary = true;
  if (marker === "+") {
    if (hunk.newRemaining <= 0) return false;
    const text = line.slice(1);
    const clipped = text.length > MAX_LINE_LENGTH;
    file.addedLines.push({
      line: hunk.nextLine,
      text: clipped ? redactSecrets(text).slice(0, MAX_LINE_LENGTH) : text,
      ...(clipped && { fullText: text }),
    });
    hunk.nextLine += 1;
    hunk.newRemaining -= 1;
  } else if (marker === "-") {
    if (hunk.oldRemaining <= 0) return false;
    file.removedCount += 1;
    hunk.oldRemaining -= 1;
  } else if (marker === " ") {
    if (hunk.oldRemaining <= 0 || hunk.newRemaining <= 0) return false;
    hunk.nextLine += 1;
    hunk.oldRemaining -= 1;
    hunk.newRemaining -= 1;
  } else {
    return false;
  }
  return true;
}

function applyPathHeaders(file: FileDraft, oldLine: string, newLine: string): void {
  const oldPath = readPath(oldLine.slice(4), "a/");
  const newPath = readPath(newLine.slice(4), "b/");
  if (oldPath === NULL_PATH) file.status = "added";
  if (newPath === NULL_PATH) file.status = "deleted";
  file.path = newPath === NULL_PATH ? oldPath : newPath;
  file.awaitsPathHeaders = false;
}

function applyExtendedHeader(file: FileDraft, line: string): void {
  if (line.startsWith("new file mode ")) file.status = "added";
  else if (line.startsWith("deleted file mode ")) file.status = "deleted";
  else if (line.startsWith("rename from ")) file.status = "renamed";
  else if (line.startsWith("rename to ")) {
    file.status = "renamed";
    file.path = readPath(line.slice("rename to ".length));
  }
}

/** Describes a binary change that appears without a "diff --git" header. */
function applyBinaryLine(file: FileDraft, line: string): void {
  const paths = line.slice("Binary files ".length, -" differ".length);
  const split = paths.indexOf(" and ");
  applyPathHeaders(file, `--- ${paths.slice(0, split)}`, `+++ ${paths.slice(split + 5)}`);
}

function toDiffFile({
  path,
  status,
  addedLines,
  removedCount,
  containsPrivateKeyBoundary,
}: FileDraft): DiffFile {
  return {
    path,
    status,
    isTest: isTestPath(path),
    addedLines,
    removedCount,
    ...(containsPrivateKeyBoundary && { containsPrivateKeyBoundary }),
  };
}

/**
 * Parses a git or standard unified diff into normalized `DiffFile` entries with
 * strict hunk-line bounds and clipped long-line previews.
 */
export function parseDiff(
  diffText: string,
  options: { maxFiles?: number | undefined } = {},
): DiffFile[] {
  const maxFiles = options.maxFiles ?? DEFAULT_MAX_FILES;
  const lines = diffText.split("\n");
  const drafts: FileDraft[] = [];
  let current: FileDraft | undefined;
  let hunk: Hunk | undefined;

  const openFile = (path: string, awaitsPathHeaders: boolean): FileDraft => {
    if (drafts.length >= maxFiles) {
      throw new DiffParseError("TOO_MANY_FILES", `The diff has more than ${maxFiles} files.`);
    }
    const draft: FileDraft = {
      path,
      status: "modified",
      addedLines: [],
      removedCount: 0,
      awaitsPathHeaders,
    };
    drafts.push(draft);
    return draft;
  };

  const lineAt = (index: number): string => {
    const line = lines[index] ?? "";
    return line.endsWith("\r") ? line.slice(0, -1) : line;
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lineAt(index);
    if (hunk && current && consumeHunkLine(line, hunk, current)) continue;
    hunk = undefined;

    if (line.startsWith(GIT_HEADER)) {
      current = openFile(readGitHeaderPaths(line.slice(GIT_HEADER.length)).newPath, true);
    } else if (line.startsWith("--- ") && lineAt(index + 1).startsWith("+++ ")) {
      if (!current?.awaitsPathHeaders) current = openFile("", false);
      applyPathHeaders(current, line, lineAt(index + 1));
      index += 1;
    } else if (
      line.startsWith("Binary files ") &&
      line.endsWith(" differ") &&
      line.includes(" and ")
    ) {
      if (!current?.awaitsPathHeaders) {
        current = openFile("", false);
        applyBinaryLine(current, line);
      }
    } else if (line.startsWith("@@ ")) {
      hunk = current && readHunkHeader(line);
    } else if (current?.awaitsPathHeaders) {
      applyExtendedHeader(current, line);
    }
  }

  return drafts.map(toDiffFile);
}
