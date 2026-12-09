// Built with Antigravity IDE
import { describe, expect, it } from "vitest";
import { DiffParseError } from "../../src/core/diff/errors.js";
import { parseDiff } from "../../src/core/diff/parseDiff.js";
import { loadDiff } from "../fixtures/loadDiff.js";

const plainFile = (name: string) => `--- a/${name}\n+++ b/${name}\n@@ -1 +1 @@\n-x\n+y\n`;

describe("parseDiff", () => {
  it("parses a simple modification", () => {
    expect(parseDiff(loadDiff("simple-modify"))).toEqual([
      {
        path: "src/math.ts",
        status: "modified",
        isTest: false,
        addedLines: [
          { line: 2, text: "  const sum = a + b;" },
          { line: 3, text: "  return sum;" },
        ],
        removedCount: 1,
      },
    ]);
  });

  it("detects a new file", () => {
    const [file] = parseDiff(loadDiff("new-file"));
    expect(file).toMatchObject({ path: "src/greet.ts", status: "added", removedCount: 0 });
    expect(file?.addedLines.map((line) => line.line)).toEqual([1, 2]);
  });

  it("detects a deleted file", () => {
    const [file] = parseDiff(loadDiff("deleted-file"));
    expect(file).toMatchObject({ path: "src/old.ts", status: "deleted", removedCount: 2 });
    expect(file?.addedLines).toEqual([]);
  });

  it("reports a rename under the new path", () => {
    expect(parseDiff(loadDiff("rename"))[0]).toMatchObject({
      path: "src/helpers.ts",
      status: "renamed",
    });
  });

  it("handles a rename without content changes", () => {
    const diff = "diff --git a/a b.txt b/c d.txt\nrename from a b.txt\nrename to c d.txt\n";
    expect(parseDiff(diff)).toMatchObject([{ path: "c d.txt", status: "renamed" }]);
  });

  it("lists a binary file with no added lines", () => {
    expect(parseDiff(loadDiff("binary"))).toMatchObject([
      { path: "assets/logo.png", status: "added", addedLines: [] },
    ]);
  });

  it("lists binary files that have no git header", () => {
    const diff = "Binary files a/x.bin and b/x.bin differ\nBinary files a/y and /dev/null differ\n";
    expect(parseDiff(diff)).toMatchObject([
      { path: "x.bin", status: "modified" },
      { path: "y", status: "deleted" },
    ]);
  });

  it("strips CRLF endings and ignores the no-newline marker", () => {
    expect(parseDiff(loadDiff("crlf"))[0]?.addedLines).toEqual([{ line: 2, text: "second" }]);
  });

  it("parses several files", () => {
    expect(parseDiff(loadDiff("multi-file")).map((file) => file.path)).toEqual([
      "src/math.ts",
      "src/greet.ts",
      "src/old.ts",
    ]);
  });

  it("numbers lines across several hunks", () => {
    const diff = `--- a/f
+++ b/f
@@ -1,2 +1,3 @@
 a
+b
 c
@@ -10,3 +11,3 @@ function context()
 d
-e
+f
 g
@@ -20 +21,2 @@

+h
`;
    expect(parseDiff(diff)[0]?.addedLines).toEqual([
      { line: 2, text: "b" },
      { line: 12, text: "f" },
      { line: 22, text: "h" },
    ]);
  });

  it("accepts hunk headers without counts", () => {
    expect(parseDiff(plainFile("f"))[0]).toMatchObject({
      addedLines: [{ line: 1, text: "y" }],
      removedCount: 1,
    });
  });

  it("keeps content that looks like a header inside a hunk", () => {
    const diff = "--- a/f\n+++ b/f\n@@ -1 +1 @@\n--- old rule\n+++ new rule\n";
    expect(parseDiff(diff)).toMatchObject([
      { path: "f", removedCount: 1, addedLines: [{ line: 1, text: "++ new rule" }] },
    ]);
  });

  it("parses plain diffs with only ---/+++ headers and timestamps", () => {
    const diff = `--- one.txt\t2026-01-01\n+++ one.txt\t2026-01-02\n@@ -1 +1 @@\n-x\n+y\n${plainFile("two")}`;
    expect(parseDiff(diff).map((file) => file.path)).toEqual(["one.txt", "two"]);
  });

  it("handles unquoted paths with spaces", () => {
    const diff = "diff --git a/my dir/my file.ts b/my dir/my file.ts\nold mode 100644\n";
    expect(parseDiff(diff)[0]?.path).toBe("my dir/my file.ts");
  });

  it("decodes quoted paths", () => {
    const diff = [
      'diff --git "a/caf\\303\\251 \\"x\\".ts" "b/caf\\303\\251 \\"x\\".ts"',
      "new file mode 100644",
      'diff --git a/plain "b/tab\\there"',
      "old mode 100644",
      "",
    ].join("\n");
    expect(parseDiff(diff).map((file) => file.path)).toEqual(['café "x".ts', "tab\there"]);
  });

  it("marks test files", () => {
    expect(parseDiff(plainFile("src/a.test.ts"))[0]?.isTest).toBe(true);
  });

  it.each(["", "  \n\t\n"])("returns nothing for blank input %j", (input) => {
    expect(parseDiff(input)).toEqual([]);
  });

  it.each(["hello\nworld", "@@ -1 +1 @@\n+orphan", "--- a heading\ntext", "@@ nonsense"])(
    "returns nothing for unrecognized text %j",
    (input) => {
      expect(parseDiff(input)).toEqual([]);
    },
  );

  it("ignores a malformed hunk header", () => {
    expect(parseDiff("--- a/f\n+++ b/f\n@@ broken @@\n+x\n")[0]?.addedLines).toEqual([]);
  });

  it("ends a truncated hunk at the next file header", () => {
    const diff = "diff --git a/a b/a\n--- a/a\n+++ b/a\n@@ -1,9 +1,9 @@\n+x\ndiff --git a/b b/b\n";
    expect(parseDiff(diff).map((file) => file.path)).toEqual(["a", "b"]);
  });

  it("caps the stored text of a very long line", () => {
    const diff = `--- a/f\n+++ b/f\n@@ -0,0 +1 @@\n+${"x".repeat(1_000_000)}\n`;
    expect(parseDiff(diff)[0]?.addedLines[0]?.text).toHaveLength(2000);
  });

  it("throws a coded error past the file limit", () => {
    const diff = plainFile("a") + plainFile("b");
    expect(() => parseDiff(diff, { maxFiles: 1 })).toThrow(DiffParseError);
    expect(() => parseDiff(diff, { maxFiles: 1 })).toThrow(
      expect.objectContaining({ code: "TOO_MANY_FILES" }) as Error,
    );
    expect(parseDiff(diff, { maxFiles: 2 })).toHaveLength(2);
  });

  it("limits diffs to 300 files by default", () => {
    const diff = Array.from({ length: 301 }, (_, index) => plainFile(`f${index}`)).join("");
    expect(() => parseDiff(diff)).toThrow(DiffParseError);
  });
});
