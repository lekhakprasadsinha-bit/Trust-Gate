// Built with Antigravity IDE
import { describe, expect, it } from "vitest";
import { createEmptyContext } from "../../../src/core/context.js";
import { PR_LEVEL_FILE } from "../../../src/core/detectors/constants.js";
import { prSizeDetector } from "../../../src/core/detectors/prSize.js";
import { buildFiles, type FileSpec } from "../../fixtures/diffBuilder.js";

const scan = (specs: FileSpec[]) => prSizeDetector.run(buildFiles(specs), createEmptyContext());
const file = (path: string, lines: number): FileSpec => ({
  path,
  addedLines: Array.from({ length: lines }, () => "x"),
});
const files = (count: number) => Array.from({ length: count }, (_, i) => file(`src/f${i}.ts`, 1));

describe("prSize detector", () => {
  it("allows 400 lines and 15 files", () => {
    expect(scan([file("src/a.ts", 400)])).toEqual([]);
    expect(scan(files(15))).toEqual([]);
  });

  it.each([
    ["401 lines", [file("src/a.ts", 401)], "medium"],
    ["16 files", files(16), "medium"],
    ["1000 lines", [file("src/a.ts", 1000)], "medium"],
    ["40 files", files(40), "medium"],
    ["1001 lines", [file("src/a.ts", 1001)], "high"],
    ["41 files", files(41), "high"],
  ])("rates %s", (_, specs, severity) => {
    expect(scan(specs)).toMatchObject([{ severity, confidence: "high", file: PR_LEVEL_FILE }]);
  });

  it("counts removed lines", () => {
    const built = buildFiles([file("src/a.ts", 200)]).map((f) => ({ ...f, removedCount: 201 }));
    expect(prSizeDetector.run(built, createEmptyContext())).toHaveLength(1);
  });

  it.each([
    "package-lock.json",
    "web/yarn.lock",
    "pnpm-lock.yaml",
    "public/app.min.js",
    "dist/app.js",
    "pkg/build/out.js",
    "src/__snapshots__/a.snap",
  ])("excludes %s", (path) => {
    expect(scan([file(path, 2000)])).toEqual([]);
  });

  it("gives totals and the five largest areas", () => {
    const specs = [1, 2, 3, 4, 5, 6].map((n) => file(`src/area${n}/a.ts`, n * 100));
    const [finding] = scan([...specs, file("src/area6/b.ts", 1)]);
    expect(finding?.message).toContain("2101 changed lines in 7 files");
    expect(finding?.fix).toContain("src/area6 (2 files, 601 lines)");
    expect(finding?.fix).not.toContain("src/area1 ");
  });
});
