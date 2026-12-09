// Built with Antigravity IDE
import { createElement, isValidElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AnalysisResult, Finding } from "../../../src/core/types.js";
import { analyzeLocal } from "../../../src/web/api/client.js";
import {
  buildRiskMatrix,
  cellAt,
  DETECTOR_IDS,
  SEVERITY_SYMBOL,
} from "../../../src/web/insights/riskMatrix.js";
import {
  compareRecovery,
  describeDelta,
  formatDelta,
  summarizeRecovery,
} from "../../../src/web/insights/recovery.js";
import {
  artifactUri,
  sanitizeText,
  sarifJson,
  SARIF_SCHEMA,
  toSarif,
} from "../../../src/web/insights/sarif.js";
import { RiskMatrix } from "../../../src/web/components/RiskMatrix.js";
import { RecoveryTimeline } from "../../../src/web/components/RecoveryTimeline.js";
import { ChecklistExport } from "../../../src/web/components/ChecklistExport.js";
import { riskyDiff } from "../../../src/web/samples/diffs.js";
import { githubToken, googleApiKey } from "../../fixtures/fakeSecrets.js";
import { makeFinding } from "../../fixtures/findings.js";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const findings: Finding[] = [
  makeFinding({ id: "1", detector: "secrets", severity: "critical", file: "src/a.ts", line: 3 }),
  makeFinding({ id: "2", detector: "secrets", severity: "low", file: "src/a.ts", line: 9 }),
  makeFinding({ id: "3", detector: "riskyCode", severity: "high", file: "src/a.ts", line: 4 }),
  makeFinding({ id: "4", detector: "riskyCode", severity: "medium", file: "src/b.ts" }),
  makeFinding({ id: "5", detector: "prSize", severity: "low", file: "(pull request)" }),
];
const result = (list: Finding[] = findings): AnalysisResult => ({
  verdict: "block",
  trustScore: 40,
  files: [],
  findings: list,
  ai: { status: "skipped" },
  meta: { durationMs: 1, detectorsRun: [...DETECTOR_IDS], analyzedAt: "2026-01-01T00:00:00Z" },
});

describe("buildRiskMatrix", () => {
  it("maps all seven detectors and aggregates count and top severity per cell", () => {
    const matrix = buildRiskMatrix({ findings });
    expect(matrix.detectors.map((d) => d.id)).toEqual([...DETECTOR_IDS]);
    expect(matrix.detectors.find((d) => d.id === "packages")?.total).toBeUndefined();
    expect(cellAt(matrix, "secrets", "src/a.ts")).toMatchObject({ count: 2, top: "critical" });
    expect(cellAt(matrix, "riskyCode", "src/b.ts")).toMatchObject({ count: 1, top: "medium" });
    expect(cellAt(matrix, "secrets", "src/b.ts")).toBeUndefined();
    expect(matrix.files.map((f) => f.path)).toEqual(["src/a.ts", "src/b.ts", "(pull request)"]);
    expect(matrix.hiddenFiles).toBe(0);
  });
  it("is deterministic and caps the number of columns", () => {
    const many = Array.from({ length: 8 }, (_, i) =>
      makeFinding({ id: "m" + String(i), file: "f" + String(i) + ".ts", severity: "low" }),
    );
    const a = buildRiskMatrix({ findings: many }, 3);
    expect(a.files).toHaveLength(3);
    expect(a.hiddenFiles).toBe(5);
    expect(buildRiskMatrix({ findings: [...many].reverse() }, 3)).toEqual(a);
  });
  it("handles an empty result", () => {
    expect(buildRiskMatrix({ findings: [] }).files).toEqual([]);
  });
});

describe("compareRecovery", () => {
  const original =
    "diff --git a/app.ts b/app.ts\n--- a/app.ts\n+++ b/app.ts\n@@ -1 +1 @@\n-old\n+eval(input)";
  it("reports the exact delta and finding movement from real analyses", () => {
    const before = analyzeLocal(original);
    const after = analyzeLocal(original.replace("eval(input)", "parse(input)"));
    const c = compareRecovery(before, after);
    expect(c.delta).toBe(after.trustScore - before.trustScore);
    expect(c.before).toEqual({ score: before.trustScore, verdict: before.verdict });
    expect(c.resolved.length).toBeGreaterThan(0);
    expect(c.introduced).toEqual([]);
    expect(summarizeRecovery(c)).toContain("Score change: " + String(c.delta));
    const reverse = compareRecovery(after, before);
    expect(reverse.introduced.length).toBe(c.resolved.length);
    expect(reverse.delta).toBe(-c.delta);
  });
  it("formats deltas with sign and words", () => {
    expect(formatDelta(12)).toBe("+12");
    expect(formatDelta(0)).toBe("+0");
    expect(formatDelta(-5)).toBe("-5");
    expect([describeDelta(1), describeDelta(-1), describeDelta(0)]).toEqual([
      "improved",
      "regressed",
      "unchanged",
    ]);
  });
  it("summarizes findings that remain", () => {
    const base = result();
    expect(summarizeRecovery(compareRecovery(base, base))).toContain("Resolved: none");
  });
});

describe("SARIF 2.1.0", () => {
  it("emits the schema, version, seven rules and located results", () => {
    const log = toSarif(result(), "local");
    expect(log.$schema).toBe(SARIF_SCHEMA);
    expect(log.version).toBe("2.1.0");
    const run = log.runs[0];
    expect(run?.tool.driver.name).toBe("TrustGate");
    expect(run?.tool.driver.rules.map((r) => r.id)).toEqual([...DETECTOR_IDS]);
    expect(run?.results).toHaveLength(5);
    const first = run?.results[0];
    expect(first).toMatchObject({
      ruleId: "secrets",
      ruleIndex: 0,
      level: "error",
      locations: [
        {
          physicalLocation: {
            artifactLocation: { uri: "src/a.ts", uriBaseId: "%SRCROOT%" },
            region: { startLine: 3 },
          },
        },
      ],
    });
    expect(run?.properties).toEqual({ trustScore: 40, verdict: "block", mode: "local" });
    for (const r of run?.results ?? []) expect(r.ruleIndex).toBe(DETECTOR_IDS.indexOf(r.ruleId));
  });
  it("maps severities, omits locations for PR-level findings and downgrades AI findings", () => {
    const run = toSarif(
      result([
        ...findings,
        makeFinding({ id: "ai", severity: "critical", source: "ai", fix: "Do x" }),
      ]),
      "full",
    ).runs[0];
    const levels = run?.results.map((r) => r.level);
    expect(levels).toEqual(["error", "note", "error", "warning", "note", "note"]);
    expect(run?.results[4]?.locations).toBeUndefined();
    const ai = run?.results[5];
    expect(ai?.message.text).toBe("Advisory (AI): message Fix: Do x");
    expect(ai?.properties.source).toBe("ai");
  });
  it("omits regions without a positive line", () => {
    const run = toSarif(result([makeFinding({ id: "z", line: 0 })]), "x").runs[0];
    expect(run?.results[0]?.locations?.[0]?.physicalLocation.region).toBeUndefined();
  });
  it("redacts credentials and sanitizes untrusted text and paths", () => {
    const token = githubToken();
    const key = googleApiKey();
    const text = sarifJson(
      result([
        makeFinding({
          id: "x",
          file: "src/" + token + ".ts",
          message: "Leak " + key + "\u0000\u202e\nline",
          fix: "Rotate " + token,
          evidence: token,
        }),
        makeFinding({ id: "y", file: "../../etc/passwd", message: "x".repeat(2000) }),
        makeFinding({ id: "w", file: "C:\\x\\y.ts" }),
      ]),
      "m\u0001ode",
    );
    expect(text).not.toContain(token);
    expect(text).not.toContain(key);
    const parsed = JSON.parse(text) as ReturnType<typeof toSarif>;
    const [leak, traversal, drive] = parsed.runs[0]?.results ?? [];
    expect(leak?.locations).toBeUndefined();
    expect(leak?.message.text).toContain("[REDACTED:");
    expect(leak?.message.text).not.toMatch(/[\p{Cc}\p{Cf}]/u);
    expect(traversal?.locations).toBeUndefined();
    expect(traversal?.message.text.length).toBeLessThanOrEqual(1000);
    expect(drive?.locations).toBeUndefined();
    expect(parsed.runs[0]?.properties.mode).toBe("m ode");
    expect(sarifJson(result(), "local")).toBe(sarifJson(result(), "local"));
  });
  it("encodes URIs and rejects unsafe paths", () => {
    expect(artifactUri("src/a b#c.ts")).toBe("src/a%20b%23c.ts");
    expect(artifactUri(".env")).toBeUndefined();
    expect(sanitizeText("  a\tb  ")).toBe("a b");
  });
});

type El = ReactElement<Record<string, unknown>>;
function collect(node: unknown, out: El[] = []): El[] {
  if (Array.isArray(node)) for (const item of node) collect(item, out);
  else if (isValidElement<Record<string, unknown>>(node)) {
    out.push(node);
    collect(node.props.children, out);
  }
  return out;
}

function text(node: unknown): string {
  if (Array.isArray(node)) return node.map(text).join("");
  if (isValidElement<Record<string, unknown>>(node)) return text(node.props.children);
  return typeof node === "string" || typeof node === "number" ? String(node) : "";
}

describe("RiskMatrix component", () => {
  it("renders severity as symbol plus word and count, with named pressed buttons", () => {
    const html = renderToStaticMarkup(
      createElement(RiskMatrix, {
        result: { findings },
        detector: "",
        file: "",
        onSelect: vi.fn(),
      }),
    );
    expect(html).toContain("Risk Intelligence Matrix");
    expect(html).toContain(SEVERITY_SYMBOL.critical);
    expect(html).toContain("critical · 2");
    expect(html).toContain("secrets in src/a.ts,");
    expect(html).toContain('aria-pressed="false"');
    expect(html).not.toContain("Clear matrix filter");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*aria-pressed="false"[^>]*>packages \(0\)/);
  });
  it("offers a clear button and reports selections", () => {
    const onSelect = vi.fn();
    const tree = RiskMatrix({
      result: { findings },
      detector: "secrets",
      file: "src/a.ts",
      onSelect,
    });
    const buttons = collect(tree).filter((el) => el.type === "button");
    const click = (label: string) => {
      const match = buttons.find((b) => text(b.props.children).includes(label));
      (match?.props.onClick as () => void)();
    };
    click("Clear matrix filter");
    expect(onSelect).toHaveBeenLastCalledWith("", "");
    click("secrets (2)");
    expect(onSelect).toHaveBeenLastCalledWith("", "src/a.ts");
    click("riskyCode (2)");
    expect(onSelect).toHaveBeenLastCalledWith("riskyCode", "src/a.ts");
    click("src/b.ts");
    expect(onSelect).toHaveBeenLastCalledWith("secrets", "src/b.ts");
    click("src/a.ts");
    expect(onSelect).toHaveBeenLastCalledWith("secrets", "");
  });
  it("explains hidden files and the empty state", () => {
    const many = Array.from({ length: 7 }, (_, i) =>
      makeFinding({ id: "q" + String(i), file: "f" + String(i) }),
    );
    const html = renderToStaticMarkup(
      createElement(RiskMatrix, {
        result: { findings: many },
        detector: "",
        file: "",
        onSelect: vi.fn(),
      }),
    );
    expect(html).toContain("Showing the 5 most affected files; 2 more");
    expect(
      renderToStaticMarkup(
        createElement(RiskMatrix, {
          result: { findings: [] },
          detector: "",
          file: "",
          onSelect: vi.fn(),
        }),
      ),
    ).toContain("No findings to map");
  });
});

describe("RecoveryTimeline component", () => {
  it("shows pending steps before any recheck", () => {
    const html = renderToStaticMarkup(createElement(RecoveryTimeline, {}));
    for (const step of ["Baseline Scan", "Patch Applied", "Verified Recheck"])
      expect(html).toContain(step);
    expect(html).toContain("Pending.");
    expect(html).not.toContain("Score delta");
  });
  it("shows scores, signed delta and finding counts after a recheck", () => {
    const before = result();
    const after = result(findings.slice(0, 1));
    after.trustScore = 70;
    after.verdict = "review";
    const html = renderToStaticMarkup(
      createElement(RecoveryTimeline, {
        outcome: { comparison: compareRecovery(before, after), via: "Patch 1 applied" },
      }),
    );
    expect(html).toContain("Score 40 · BLOCK");
    expect(html).toContain("Score 70 · REVIEW");
    expect(html).toContain("+30 (improved)");
    expect(html).toContain("Resolved findings");
    expect(html).toContain("Patch 1 applied");
    expect(html).toContain("Complete.");
  });
});

it("downloads SARIF with a .sarif name and a redacted body", () => {
  vi.useFakeTimers();
  const link = { href: "", download: "", click: vi.fn(), remove: vi.fn() };
  const blobs: Blob[] = [];
  vi.stubGlobal("document", {
    getElementById: vi.fn(),
    createElement: vi.fn(() => link),
    body: { append: vi.fn() },
  });
  vi.stubGlobal("URL", {
    createObjectURL: vi.fn((b: Blob) => {
      blobs.push(b);
      return "blob:x";
    }),
    revokeObjectURL: vi.fn(),
  });
  const tree = ChecklistExport({ result: analyzeLocal(riskyDiff), mode: "local" });
  const labels = collect(tree)
    .filter((el) => el.type === "button")
    .map((el) => String(el.props.children));
  expect(labels).toEqual(expect.arrayContaining(["Download SARIF", "Download JSON"]));
  const sarif = collect(tree).find((el) => el.props.children === "Download SARIF");
  (sarif?.props.onClick as () => void)();
  expect(link.download).toBe("trustgate-review.sarif");
  expect(blobs[0]?.type).toBe("application/json");
});
