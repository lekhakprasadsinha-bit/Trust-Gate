// Built with Antigravity IDE
import { describe, expect, it } from "vitest";
import { isDocPath, isTestPath } from "../../src/core/diff/pathClassifier.js";

describe("isTestPath", () => {
  it.each(["src/a.test.ts", "src/a.spec.tsx", "app.e2e.ts", "a.test.utils.js"])(
    "matches marker file %s",
    (path) => {
      expect(isTestPath(path)).toBe(true);
    },
  );

  it.each(["src/__tests__/a.ts", "tests/a.ts", "test/a.js", "spec/a.rb", "e2e/login.ts"])(
    "matches test directory %s",
    (path) => {
      expect(isTestPath(path)).toBe(true);
    },
  );

  it.each(["pkg/a_test.go", "lib/a_spec.rb", "test_views.py", "src/UserServiceTest.java"])(
    "matches language convention %s",
    (path) => {
      expect(isTestPath(path)).toBe(true);
    },
  );

  it("is case-insensitive", () => {
    expect(isTestPath("SRC/Tests/A.ts")).toBe(true);
    expect(isTestPath("src/A.TEST.TS")).toBe(true);
  });

  it("handles Windows separators", () => {
    expect(isTestPath("src\\__tests__\\a.ts")).toBe(true);
  });

  it.each(["src/latest.ts", "src/contest/a.ts", "src/Contest.java", "src/spec.ts", "testing.md"])(
    "does not match %s",
    (path) => {
      expect(isTestPath(path)).toBe(false);
    },
  );
});

describe("isDocPath", () => {
  it.each(["README.md", "docs/guide.html", "LICENSE", "package-lock.json", "a\\yarn.lock"])(
    "matches %s",
    (path) => {
      expect(isDocPath(path)).toBe(true);
    },
  );

  it.each(["src/index.ts", "requirements.txt", "package.json"])("does not match %s", (path) => {
    expect(isDocPath(path)).toBe(false);
  });
});
