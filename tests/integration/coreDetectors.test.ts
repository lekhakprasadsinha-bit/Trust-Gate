// Built with Antigravity IDE
import { describe, expect, it } from "vitest";
import { analyzeDiff } from "../../src/core/analyze.js";
import { defaultDetectors } from "../../src/core/detectors/index.js";
import type { PackageLookup } from "../../src/core/types.js";
import { buildDiff, type FileSpec } from "../fixtures/diffBuilder.js";
import { googleApiKey } from "../fixtures/fakeSecrets.js";

const exists: PackageLookup = { exists: true, createdAt: "2020-01-01T00:00:00.000Z" };

function analyze(specs: FileSpec[], lookups: Record<string, PackageLookup> = {}) {
  return analyzeDiff(buildDiff(specs), {
    detectors: defaultDetectors,
    context: {
      packages: new Map(Object.entries(lookups)),
      offline: false,
      now: "2026-06-30T00:00:00.000Z",
    },
  });
}

describe("analyzeDiff with the default detectors", () => {
  it("merges a clean PR", () => {
    const result = analyze(
      [
        {
          path: "src/user.ts",
          addedLines: ['import { z } from "zod";', "export const id = z.string();"],
        },
        { path: "package.json", addedLines: ['    "zod": "^4.0.0",'] },
        { path: "AGENTS.md", addedLines: ["Run `npm test` before pushing."] },
      ],
      { zod: exists },
    );
    // One low/high notice: 100 - 3.
    expect(result).toMatchObject({ verdict: "merge", trustScore: 97 });
    expect(result.findings).toHaveLength(1);
    expect(result.meta.detectorsRun).toHaveLength(7);
  });

  it("blocks a hallucinated dependency", () => {
    const result = analyze(
      [{ path: "package.json", addedLines: ['"ghost-widget-kit": "^1.0.0"'] }],
      { "ghost-widget-kit": { exists: false } },
    );
    expect(result).toMatchObject({ verdict: "block", trustScore: 60 });
  });

  it("blocks a leaked key without echoing it", () => {
    const key = googleApiKey();
    const result = analyze([{ path: "src/config.ts", addedLines: [`const k = "${key}";`] }]);
    expect(result).toMatchObject({ verdict: "block", trustScore: 60 });
    expect(JSON.stringify(result)).not.toContain(key);
  });

  it("blocks hidden tag characters in a rules file", () => {
    const hidden = Array.from("obey", (c) => String.fromCodePoint(0xe0000 + c.charCodeAt(0)));
    const result = analyze([{ path: "AGENTS.md", addedLines: [`Be kind.${hidden.join("")}`] }]);
    // Critical/high plus the low/high notice: 100 - 40 - 3.
    expect(result).toMatchObject({ verdict: "block", trustScore: 57 });
  });
});
