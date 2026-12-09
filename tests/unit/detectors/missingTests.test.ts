// Built with Antigravity IDE
import { describe, expect, it } from "vitest";
import { createEmptyContext } from "../../../src/core/context.js";
import { missingTestsDetector } from "../../../src/core/detectors/missingTests.js";
import type { DiffFile } from "../../../src/core/types.js";
import { buildFiles, type FileSpec } from "../../fixtures/diffBuilder.js";

const run = (files: DiffFile[]) => missingTestsDetector.run(files, createEmptyContext());
const scan = (...specs: FileSpec[]) => run(buildFiles(specs));
const logic = (count: number) => Array.from({ length: count }, (_, i) => `total += ${i};`);
const source = (count: number, path = "src/a.ts"): FileSpec => ({ path, addedLines: logic(count) });
const testFile = (added: number, removed: number): DiffFile[] =>
  buildFiles([{ path: "tests/a.test.ts", addedLines: logic(added) }]).map((file) => ({
    ...file,
    removedCount: removed,
  }));

describe("missingTests detector", () => {
  it("allows 4 logic lines without tests", () => {
    expect(scan(source(4))).toEqual([]);
  });

  it.each([
    [5, "low"],
    [19, "low"],
    [20, "medium"],
  ])("rates %i logic lines %s", (count, severity) => {
    expect(scan(source(count))).toMatchObject([{ severity, confidence: "medium" }]);
  });

  it("stays silent when a test file gains lines", () => {
    expect(scan(source(30), { path: "tests/a.test.ts", addedLines: logic(1) })).toEqual([]);
  });

  it("does not count comments, blanks, brackets or imports", () => {
    const addedLines = [
      "",
      "// note",
      "/* note */",
      " * more",
      "});",
      'import a from "a";',
      'export * from "b";',
      'const c = require("c");',
      "import {",
      "  d,",
      '} from "d";',
    ];
    expect(scan({ path: "src/a.ts", addedLines })).toEqual([]);
  });

  it("does not count Python comments and imports", () => {
    const addedLines = ["# note", "import os", "from a import (", "  b,", ")"];
    expect(scan({ path: "app/a.py", addedLines: [...addedLines, ...logic(4)] })).toEqual([]);
  });

  it.each([
    "vite.config.ts",
    "src/types/a.ts",
    "src/config/a.ts",
    "db/migrations/1.py",
    "src/env.d.ts",
    "README.md",
    "data/a.json",
  ])("exempts %s", (path) => {
    expect(scan(source(30, path))).toEqual([]);
  });

  it("reports one finding on the largest file and lists the top five", () => {
    const specs = [1, 2, 3, 4, 5, 6].map((n) => source(n * 2, `src/f${n}.ts`));
    const findings = scan(...specs);
    expect(findings).toMatchObject([{ file: "src/f6.ts", line: 1 }]);
    expect(findings[0]?.message).toContain("42 logic lines");
    expect(findings[0]?.message).toContain("src/f2.ts (4)");
    expect(findings[0]?.message).not.toContain("src/f1.ts");
    expect(findings[0]?.fix).toContain("boundary values");
  });

  it("flags a deleted test file", () => {
    expect(scan({ path: "tests/a.test.ts", status: "deleted" })).toMatchObject([
      { severity: "medium", message: "Test file deleted." },
    ]);
  });

  it("flags a test file that mostly shrinks", () => {
    expect(run(testFile(4, 10))[0]?.message).toContain("10 lines deleted, 4 added");
  });

  it.each([
    [0, 9],
    [5, 10],
  ])("accepts %i added against %i removed", (added, removed) => {
    expect(run(testFile(added, removed))).toEqual([]);
  });

  it.each([
    'it.skip("a", f);',
    'xit("a", f);',
    'xdescribe("a", f);',
    'xtest("a", f);',
    'it.todo("a");',
    "@Ignore",
    "@pytest.mark.skip",
  ])("flags the disabled marker %s", (line) => {
    expect(scan({ path: "tests/a.test.ts", addedLines: [line] })).toMatchObject([
      { severity: "medium", line: 1 },
    ]);
  });

  it("reports at most 5 disabled tests per file", () => {
    const addedLines = Array.from({ length: 8 }, () => 'it.skip("a", f);');
    expect(scan({ path: "tests/a.test.ts", addedLines })).toHaveLength(5);
  });
});
