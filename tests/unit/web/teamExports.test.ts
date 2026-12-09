// Built with Antigravity IDE
import { isValidElement, type ReactElement } from "react";
import type * as ReactModule from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AnalysisResult, Finding } from "../../../src/core/types.js";
import { googleApiKey } from "../../fixtures/fakeSecrets.js";

const hooks = { states: [] as unknown[], index: 0 };

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof ReactModule>();
  return {
    ...actual,
    useId: () => ":team:",
    useState<S>(initial: S): [S, (next: S) => void] {
      const idx = hooks.index++;
      if (idx >= hooks.states.length) hooks.states.push(initial);
      return [
        hooks.states[idx] as S,
        (next: S) => {
          hooks.states[idx] = next;
        },
      ];
    },
  };
});

const { ciWorkflow, prComment, TeamExports } =
  await import("../../../src/web/components/ChecklistExport.js");

type El = ReactElement<Record<string, unknown>>;
function collect(node: unknown, out: El[] = []): El[] {
  if (Array.isArray(node)) for (const item of node) collect(item, out);
  else if (isValidElement<Record<string, unknown>>(node)) {
    out.push(node);
    collect(node.props.children, out);
  }
  return out;
}

function finding(overrides: Partial<Finding> = {}, omit: ("line" | "fix")[] = []): Finding {
  const f: Finding = {
    id: "f-" + String(Math.random()),
    detector: "riskyCode",
    severity: "high",
    confidence: "high",
    file: "src/app.ts",
    line: 3,
    evidence: "eval(x)",
    message: "Avoid eval.",
    fix: "Use a parser.",
    source: "rule",
    ...overrides,
  };
  if (omit.includes("line")) delete f.line;
  if (omit.includes("fix")) delete f.fix;
  return f;
}

function makeResult(overrides: Partial<AnalysisResult> = {}): AnalysisResult {
  return {
    verdict: "merge",
    trustScore: 100,
    files: [{ path: "src/app.ts", riskScore: 0, reasons: [] }],
    findings: [],
    ai: { status: "skipped" },
    meta: {
      durationMs: 5,
      detectorsRun: ["secrets", "packages", "riskyCode"],
      analyzedAt: "2026-12-09T00:00:00.000Z",
    },
    ...overrides,
  };
}

describe("prComment", () => {
  it("summarises a clean MERGE result", () => {
    const md = prComment(makeResult(), "rules");
    expect(md).toContain("## ✅ TrustGate review: MERGE");
    expect(md).toContain("TrustGate-MERGE%20100%2F100-brightgreen");
    expect(md).toContain("| Trust Score | **100/100** |");
    expect(md).toContain("| Rule findings | 0 (0 critical, 0 high, 0 medium, 0 low) |");
    expect(md).toContain("| Detectors run | 3/7 |");
    expect(md).toContain("| Files analyzed | 1 |");
    expect(md).toContain("No blocking rule findings. Proceed with normal human review.");
    expect(md).not.toContain("<details");
    expect(md).toContain("Human review is still required.");
  });

  it("groups rule findings by severity and lists next actions", () => {
    const md = prComment(
      makeResult({
        verdict: "block",
        trustScore: 20,
        findings: [
          finding({ severity: "critical", detector: "secrets", message: "Key leaked." }),
          finding({ severity: "medium" }, ["line", "fix"]),
          finding({ severity: "low", detector: "prSize", message: "Large PR." }),
        ],
      }),
      "local",
    );
    expect(md).toContain("## ⛔ TrustGate review: BLOCK");
    expect(md).toContain("-red)");
    expect(md).toContain("<details open><summary>🔴 Critical (1)</summary>");
    expect(md).toContain("<details><summary>🟡 Medium (1)</summary>");
    expect(md).toContain("<details><summary>🔵 Low (1)</summary>");
    expect(md).not.toContain("🟠 High");
    expect(md).toContain("**secrets** · `src/app.ts:3` · high confidence: Key leaked.");
    expect(md).toContain("`src/app.ts` · high confidence");
    expect(md).toContain("Fix: Review this change manually.");
    expect(md).toContain("### Next actions\n1. **CRITICAL**");
    expect(md).toContain("| Analysis mode | local |");
  });

  it("reports advisory AI findings separately with zero weight", () => {
    const md = prComment(
      makeResult({
        verdict: "review",
        trustScore: 80,
        findings: [
          finding({ source: "ai", severity: "medium", message: "Consider tests." }),
          finding({ source: "ai", severity: "low", message: "Rename." }, ["line"]),
        ],
        ai: { status: "ok" },
      }),
      "full",
    );
    expect(md).toContain("## ⚠️ TrustGate review: REVIEW");
    expect(md).toContain("-yellow)");
    expect(md).toContain("| Advisory AI findings | 2 (AI review: ok) |");
    expect(md).toContain("Advisory AI findings (2, zero score weight)");
    expect(md).toContain("- medium · `src/app.ts:3`: Consider tests.");
    expect(md).toContain("- low · `src/app.ts`: Rename.");
    expect(md).toContain("Review the flagged files manually before merging.");
  });

  it("caps long groups and neutralises markdown, HTML, mentions and secrets", () => {
    const many = Array.from({ length: 27 }, (_, i) =>
      finding({ id: "h" + String(i), severity: "high" }),
    );
    const hostile = finding({
      severity: "high",
      file: "src/`odd`.ts",
      message: "<img src=x> @admin *bold* | pipe\nnext & " + googleApiKey(),
      fix: "[link](http://x)",
    });
    const md = prComment(makeResult({ findings: [hostile, ...many] }), "rules");
    expect(md).toContain("🟠 High (28)");
    expect(md).toContain("- …and 3 more in the full report.");
    expect(md).not.toContain("<img");
    expect(md).toContain("&lt;img src=x&gt;");
    expect(md).toContain("@​admin");
    expect(md).toContain("\\*bold\\*");
    expect(md).toContain("\\| pipe next &amp;");
    expect(md).toContain("\\[link\\](http://x)");
    expect(md).toContain("`src/odd.ts:3`");
    expect(md).not.toContain(googleApiKey());
    expect(md).toContain("[REDACTED:");
  });

  it("caps advisory AI findings at 25 entries", () => {
    const ai = Array.from({ length: 30 }, (_, i) =>
      finding({ id: "a" + String(i), source: "ai", message: "ai-" + String(i) }),
    );
    const md = prComment(makeResult({ findings: ai }), "full");
    expect(md).toContain("ai-24");
    expect(md).not.toContain("ai-25");
  });
});

describe("ciWorkflow", () => {
  it("pins actions, limits permissions and wires the score gate", () => {
    const yaml = ciWorkflow(85, "review");
    expect(yaml.startsWith("name: TrustGate\non:\n  pull_request:\n")).toBe(true);
    expect(yaml).toContain("permissions:\n  contents: read");
    expect(yaml).toContain("group: trustgate-${{ github.event.pull_request.number }}");
    expect(yaml).toMatch(/actions\/checkout@[0-9a-f]{40}/);
    expect(yaml).toMatch(/actions\/setup-node@[0-9a-f]{40}/);
    expect(yaml).toContain("persist-credentials: false");
    expect(yaml).toContain("- name: Enforce Trust Score >= 85");
    expect(yaml).toContain("--stdin --fail-on review --min-score 85");
    expect(yaml).toContain("BASE_SHA: ${{ github.event.pull_request.base.sha }}");
    expect(yaml).toContain("set -euo pipefail");
    expect(yaml).toContain("-- \\\n");
    expect(yaml).not.toMatch(/\$\{\{\s*github\.event\.pull_request\.(?:title|body)/);
    expect(yaml).not.toContain("\t");
  });

  it("defaults the block policy", () => {
    expect(ciWorkflow(0, "block")).toContain("--fail-on block --min-score 0");
  });
});

describe("TeamExports", () => {
  beforeEach(() => {
    hooks.states = [];
  });
  function render(result = makeResult()) {
    hooks.index = 0;
    return collect(TeamExports({ result, mode: "rules" }));
  }

  it("renders copy buttons and the default workflow", () => {
    const els = render();
    const labels = els.map((el) => el.props.label).filter(Boolean);
    expect(labels).toEqual(["Copy PR comment", "Copy workflow YAML"]);
    const comment = els.find((el) => el.props.label === "Copy PR comment");
    expect(String(comment?.props.text)).toContain("TrustGate review: MERGE");
    const code = els.find(
      (el) => el.type === "code" && String(el.props.children).includes("name:"),
    );
    expect(String(code?.props.children)).toContain("--fail-on block --min-score 70");
    expect(els.find((el) => el.type === "section")?.props["aria-labelledby"]).toBe(":team:-title");
  });

  it.each([
    ["85", 85],
    ["150", 100],
    ["-5", 0],
    ["42.6", 43],
    ["abc", 0],
  ])("clamps minimum score input %s to %i", (value, expected) => {
    const input = render().find((el) => el.type === "input");
    (input?.props.onChange as (e: { target: { value: string } }) => void)({ target: { value } });
    const yaml = render().find((el) => el.props.label === "Copy workflow YAML")?.props.text;
    expect(String(yaml)).toContain("--min-score " + String(expected) + "\n");
  });

  it("switches the fail-on policy and rejects unknown values", () => {
    const pick = (value: string) => {
      const select = render().find((el) => el.type === "select");
      (select?.props.onChange as (e: { target: { value: string } }) => void)({
        target: { value },
      });
      return String(render().find((el) => el.props.label === "Copy workflow YAML")?.props.text);
    };
    expect(pick("review")).toContain("--fail-on review");
    expect(pick("anything")).toContain("--fail-on block");
  });
});
