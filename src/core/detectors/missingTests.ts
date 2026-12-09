// Built with Antigravity IDE
import type { AddedLine, Confidence, Detector, DiffFile, Finding, Severity } from "../types.js";
import { capFindings, createFinding } from "./findings.js";
import { isCommentLine, isSourcePath } from "./sourceFiles.js";
import { scannableLines } from "./text.js";

const MANY_LOGIC_LINES = 20;
const SOME_LOGIC_LINES = 5;
const LISTED_FILES = 5;
const REMOVED_TEST_LINES = 10;
const MAX_DISABLED_PER_FILE = 5;

const EXEMPT_PATH = /(?:^|\/)(?:config|migrations|types)\/|\.config\.[^/]*$|\.d\.ts$/i;
const BRACKETS_ONLY = /^[()[\]{};,]+$/;
const IMPORT_BLOCK_START =
  /^(?:(?:import|export)(?:\s+type)?\s*(?:[\w$]+\s*,\s*)?\{[^}]*|from\s+[\w.]+\s+import\s*\([^)]*|import\s*\([^)]*)$/;
const IMPORT_LINES: readonly RegExp[] = [
  /^import(?![\w.(])/,
  /^from\s+[\w.]+\s+import\b/,
  /^export\s[^=;()]*\sfrom\s*["']/,
  /^(?:const|let|var)\s[\w$\s{},:]*=\s*require\([^()]*\);?$/,
  /^require(?:_relative)?[\s(]/,
  /^(?:use|using)\s[\w.:\\{}, *]+;$/,
];
const DISABLED_TEST =
  /\.skip\(|\bx(?:it|describe|test)\(|\bit\.todo\(|@Ignore\b|pytest\.mark\.skip/;

/** Added lines that carry behaviour: no blanks, comments, lone brackets or imports. */
function logicLines(file: DiffFile): AddedLine[] {
  let closer: "}" | ")" | undefined;
  let previousLine = 0;
  return file.addedLines.filter(({ line, text }) => {
    const code = text.trim();
    if (line !== previousLine + 1) closer = undefined;
    previousLine = line;
    if (closer !== undefined) {
      if (code.includes(closer)) closer = undefined;
      return false;
    }
    if (IMPORT_BLOCK_START.test(code)) {
      closer = code.includes("{") ? "}" : ")";
      return false;
    }
    return (
      code !== "" &&
      !isCommentLine(code, file.path) &&
      !BRACKETS_ONLY.test(code) &&
      !IMPORT_LINES.some((pattern) => pattern.test(code))
    );
  });
}

function rate(total: number): { severity: Severity; confidence: Confidence } | undefined {
  if (total < SOME_LOGIC_LINES) return undefined;
  return { severity: total >= MANY_LOGIC_LINES ? "medium" : "low", confidence: "medium" };
}

function findUntestedLogic(files: readonly DiffFile[]): Finding[] {
  if (files.some((file) => file.isTest && file.addedLines.length > 0)) return [];
  const counted = files
    .filter((file) => isSourcePath(file.path) && !EXEMPT_PATH.test(file.path))
    .map((file) => ({ path: file.path, lines: logicLines(file) }))
    .filter(({ lines }) => lines.length > 0)
    .sort((a, b) => b.lines.length - a.lines.length);
  const total = counted.reduce((sum, { lines }) => sum + lines.length, 0);
  const rating = rate(total);
  const largest = counted[0];
  if (!rating || !largest) return [];

  const listed = counted
    .slice(0, LISTED_FILES)
    .map(({ path, lines }) => `${path} (${lines.length})`)
    .join(", ");
  return [
    createFinding("missingTests", {
      rule: "untestedLogic",
      file: largest.path,
      line: largest.lines[0]?.line,
      ...rating,
      evidence: largest.lines[0]?.text ?? "",
      message: `${total} logic lines added in ${counted.length} source file(s) with no test changes. Largest: ${listed}.`,
      fix: `Add tests for ${largest.path}: the normal case, empty or invalid input, boundary values and each error path.`,
    }),
  ];
}

function findRemovedTests(file: DiffFile): Finding[] {
  const { status, removedCount, addedLines, path } = file;
  const shrunk = removedCount >= REMOVED_TEST_LINES && removedCount > 2 * addedLines.length;
  if (status !== "deleted" && !shrunk) return [];
  return [
    createFinding("missingTests", {
      rule: "testsRemoved",
      file: path,
      severity: "medium",
      confidence: "medium",
      evidence: path,
      message:
        status === "deleted"
          ? "Test file deleted."
          : `Tests removed: ${removedCount} lines deleted, ${addedLines.length} added.`,
      fix: "Restore the tests, or add equivalent cases that cover the same behaviour.",
    }),
  ];
}

function findDisabledTests(file: DiffFile): Finding[] {
  return scannableLines(file)
    .filter(({ text }) => DISABLED_TEST.test(text))
    .slice(0, MAX_DISABLED_PER_FILE)
    .map(({ line, text }) =>
      createFinding("missingTests", {
        rule: "testsDisabled",
        file: file.path,
        line,
        severity: "medium",
        confidence: "medium",
        evidence: text,
        message: "Test disabled or left as a todo.",
        fix: "Re-enable the test and fix the failure, or remove it with a stated reason.",
      }),
    );
}

export const missingTestsDetector: Detector = {
  id: "missingTests",
  run(files) {
    const testFindings = files
      .filter((file) => file.isTest)
      .flatMap((file) => [...findRemovedTests(file), ...findDisabledTests(file)]);
    return capFindings([...findUntestedLogic(files), ...testFindings]);
  },
};
