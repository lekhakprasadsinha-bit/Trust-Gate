// Built with Antigravity IDE
import { createElement, isValidElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import type { AnalysisResult, Finding } from "../../../src/core/types.js";
import { capabilities, validatedFiles } from "../../../src/web/api/client.js";
import { AiInsights } from "../../../src/web/components/AiInsights.js";
import {
  checklist,
  ChecklistExport,
  reportJson,
} from "../../../src/web/components/ChecklistExport.js";
import { FileRiskList } from "../../../src/web/components/FileRiskList.js";
import { FindingCard } from "../../../src/web/components/FindingCard.js";
import { LocalOnlyToggle } from "../../../src/web/components/LocalOnlyToggle.js";
import { SampleButtons } from "../../../src/web/components/SampleButtons.js";
import { VerdictBanner } from "../../../src/web/components/VerdictBanner.js";
import { cleanDiff, riskyDiff } from "../../../src/web/samples/diffs.js";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function collectElements(
  node: unknown,
  out: ReactElement<Record<string, unknown>>[] = [],
): ReactElement<Record<string, unknown>>[] {
  if (Array.isArray(node)) {
    for (const item of node) collectElements(item, out);
    return out;
  }
  if (isValidElement<Record<string, unknown>>(node)) {
    out.push(node);
    collectElements(node.props.children, out);
  }
  return out;
}

function makeResult(overrides: Partial<AnalysisResult> = {}): AnalysisResult {
  return {
    verdict: "merge",
    trustScore: 100,
    files: [{ path: "src/app.ts", riskScore: 0, reasons: [] }],
    findings: [],
    ai: { status: "skipped" },
    meta: {
      durationMs: 12,
      detectorsRun: ["secrets", "riskyCode"],
      analyzedAt: "2026-12-09T00:00:00.000Z",
    },
    ...overrides,
  };
}

it("rejects diffs exceeding 300 files and parses valid capabilities", async () => {
  const manyFiles = Array.from({ length: 301 }, (_, i) =>
    [
      `diff --git a/f${i}.ts b/f${i}.ts`,
      `--- a/f${i}.ts`,
      `+++ b/f${i}.ts`,
      "@@ -1 +1 @@",
      "+1",
    ].join("\n"),
  ).join("\n");
  expect(() => validatedFiles(manyFiles)).toThrow("Review up to 300 files at a time.");

  vi.stubGlobal(
    "fetch",
    vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ aiAvailable: true, npmLookups: false })),
  );
  await expect(capabilities(new AbortController().signal)).resolves.toEqual({
    aiAvailable: true,
    npmLookups: false,
  });
});

it("renders VerdictBanner variants for review and merge states across modes", () => {
  const reviewHtml = renderToStaticMarkup(
    createElement(VerdictBanner, {
      result: makeResult({
        verdict: "review",
        trustScore: 72,
        ai: { status: "ok", summary: "Looks fine." },
      }),
      mode: "full",
      label: "PR diff",
    }),
  );
  expect(reviewHtml).toContain("AI-assisted");
  expect(reviewHtml).toContain("REVIEW");
  expect(reviewHtml).toContain("Review before merging");

  const mergeHtml = renderToStaticMarkup(
    createElement(VerdictBanner, {
      result: makeResult({
        verdict: "merge",
        trustScore: 98,
        ai: { status: "unavailable" },
      }),
      mode: "rules",
      label: "Clean diff",
    }),
  );
  expect(mergeHtml).toContain("Server rules");
  expect(mergeHtml).toContain("MERGE");
  expect(mergeHtml).toContain("Ready for human review");
});

it("renders FindingCard for both rule and AI findings with optional fields", () => {
  const aiFinding: Finding = {
    id: "ai-1",
    detector: "riskyCode",
    severity: "medium",
    confidence: "low",
    file: "src/index.ts",
    evidence: "",
    message: "Review control flow.",
    source: "ai",
  };
  const html = renderToStaticMarkup(createElement(FindingCard, { finding: aiFinding }));
  expect(html).toContain("AI advisory");
  expect(html).toContain("Review control flow.");
  expect(html).not.toContain("Suggested fix");
  expect(html).not.toContain("<pre>");
});

it("renders FileRiskList empty file state and pull-request findings", () => {
  const prFinding: Finding = {
    id: "pr-size-1",
    detector: "prSize",
    severity: "low",
    confidence: "high",
    file: "(pull request)",
    evidence: "450 lines changed",
    message: "Large pull request",
    fix: "Split the pull request.",
    source: "rule",
  };
  const result = makeResult({
    files: [{ path: "src/clean.ts", riskScore: 0, reasons: [] }],
    findings: [prFinding],
  });
  const html = renderToStaticMarkup(createElement(FileRiskList, { result }));
  expect(html).toContain("No findings in this file.");
  expect(html).toContain("Pull request findings");
  expect(html).toContain("Large pull request");
});

it("triggers edit when SampleButtons are clicked", () => {
  const edit = vi.fn();
  const elements = collectElements(SampleButtons({ edit }));
  const buttons = elements.filter((el) => el.type === "button");
  expect(buttons).toHaveLength(2);
  for (const button of buttons) {
    const onClick = button.props.onClick as (() => void) | undefined;
    onClick?.();
  }
  expect(edit).toHaveBeenNthCalledWith(1, riskyDiff, "Risky AI PR");
  expect(edit).toHaveBeenNthCalledWith(2, cleanDiff, "Clean PR");
});

it("renders LocalOnlyToggle modes and handles toggle and select changes", () => {
  const choose = vi.fn();

  const localMarkup = renderToStaticMarkup(
    createElement(LocalOnlyToggle, { mode: "local", choose, configuration: "" }),
  );
  expect(localMarkup).toContain("Runs in your browser");
  expect(localMarkup).not.toContain("<select");

  const fullMarkup = renderToStaticMarkup(
    createElement(LocalOnlyToggle, {
      mode: "full",
      choose,
      configuration: "AI review configured",
    }),
  );
  expect(fullMarkup).toContain("Analyze sends the diff to the server. Redacted excerpts");
  expect(fullMarkup).toContain("AI review configured");

  const rulesMarkup = renderToStaticMarkup(
    createElement(LocalOnlyToggle, {
      mode: "rules",
      choose,
      configuration: "AI review unavailable",
    }),
  );
  expect(rulesMarkup).toContain("for rule and package checks.");
  expect(rulesMarkup).toContain("AI review unavailable");

  const tree = LocalOnlyToggle({ mode: "full", choose, configuration: "" });
  const elements = collectElements(tree);
  const checkbox = elements.find((el) => el.type === "input");
  const select = elements.find((el) => el.type === "select");
  const onCheckboxChange = checkbox?.props.onChange as
    ((e: { target: { checked: boolean } }) => void) | undefined;
  const onSelectChange = select?.props.onChange as
    ((e: { target: { value: string } }) => void) | undefined;

  onCheckboxChange?.({ target: { checked: true } });
  onCheckboxChange?.({ target: { checked: false } });
  onSelectChange?.({ target: { value: "rules" } });
  onSelectChange?.({ target: { value: "full" } });

  expect(choose).toHaveBeenNthCalledWith(1, "local");
  expect(choose).toHaveBeenNthCalledWith(2, "full");
  expect(choose).toHaveBeenNthCalledWith(3, "rules");
  expect(choose).toHaveBeenNthCalledWith(4, "full");
});

it("renders AiInsights across ok, skipped, and optional field branches", () => {
  const aiFinding: Finding = {
    id: "ai-f1",
    detector: "riskyCode",
    severity: "high",
    confidence: "medium",
    file: "src/auth.ts",
    line: 10,
    evidence: "token check",
    message: "Verify token expiration",
    source: "ai",
  };

  const fullAiHtml = renderToStaticMarkup(
    createElement(AiInsights, {
      local: false,
      result: makeResult({
        findings: [aiFinding],
        ai: {
          status: "ok",
          fixes: [{ findingId: "ai-f1", patch: "+checkExp()" }],
          tests: [{ file: "tests/auth.test.ts", code: "it('checks exp', () => {})" }],
        },
      }),
    }),
  );
  expect(fullAiHtml).toContain("Review complete.");
  expect(fullAiHtml).toContain("Verify token expiration");
  expect(fullAiHtml).toContain("Patch · ai-f1");
  expect(fullAiHtml).toContain("Test · tests/auth.test.ts");

  const minimalOkHtml = renderToStaticMarkup(
    createElement(AiInsights, {
      local: false,
      result: makeResult({ ai: { status: "ok", summary: "Clean summary." } }),
    }),
  );
  expect(minimalOkHtml).toContain("Clean summary.");

  const linkedTestResult = makeResult({
    findings: [
      {
        id: "r1",
        detector: "secrets",
        severity: "critical",
        confidence: "high",
        file: "src/auth.ts",
        evidence: "token",
        message: "Expose token",
        source: "rule",
      },
    ],
    ai: {
      status: "ok",
      fixes: [
        {
          findingId: "r1",
          patch: "--- a/src/auth.ts\n+++ b/src/auth.ts\n@@ -1 +1 @@\n-bad\n+good",
        },
      ],
      tests: [
        {
          findingId: "r1",
          file: "tests/auth.test.ts",
          purpose: "Verify token redaction",
          expected: "Masks token",
          edgeCases: ["empty header"],
          code: "it('masks token', () => {})",
        },
      ],
    },
  });
  const click = vi.fn();
  const fakeAnchor = { href: "", download: "", click };
  vi.stubGlobal("document", { createElement: vi.fn(() => fakeAnchor) });
  vi.stubGlobal("URL", { createObjectURL: vi.fn(() => "blob:ai"), revokeObjectURL: vi.fn() });
  vi.useFakeTimers();
  const aiTree = AiInsights({ local: false, result: linkedTestResult });
  for (const label of ["Download patch", "Download test"]) {
    const btn = collectElements(aiTree).find(
      (el) => el.type === "button" && [el.props.children].flat().join("") === label,
    );
    (btn?.props.onClick as (() => void) | undefined)?.();
  }
  expect(click).toHaveBeenCalledTimes(2);
  expect(fakeAnchor.download).toBe("suggested-test.txt");
  vi.advanceTimersByTime(1000);

  const skippedDefaultHtml = renderToStaticMarkup(
    createElement(AiInsights, {
      local: false,
      result: makeResult({ ai: { status: "skipped" } }),
    }),
  );
  expect(skippedDefaultHtml).toContain("AI review was skipped.");

  const skippedCustomHtml = renderToStaticMarkup(
    createElement(AiInsights, {
      local: false,
      result: makeResult({ ai: { status: "skipped", summary: "Skipped by mode." } }),
    }),
  );
  expect(skippedCustomHtml).toContain("Skipped by mode.");
});

it("exports ChecklistExport markdown and formats AI findings without line or fix", () => {
  const aiFinding: Finding = {
    id: "ai-2",
    detector: "missingTests",
    severity: "low",
    confidence: "low",
    file: "src/util.ts",
    evidence: "no test added",
    message: "Add unit coverage",
    source: "ai",
  };
  const result = makeResult({ findings: [aiFinding], ai: { status: "unavailable" } });
  const md = checklist(result, "rules");
  expect(md).toContain("Add unit coverage");
  expect(md).toContain("Action: Review this change manually.");
  expect(md).toContain("Registry and external review availability can vary.");

  vi.useFakeTimers();
  const click = vi.fn();
  const remove = vi.fn();
  const append = vi.fn();
  const createObjectURL = vi.fn(() => "blob:review");
  const revokeObjectURL = vi.fn();
  const fakeLink = { href: "", download: "", click, remove };

  vi.stubGlobal("document", {
    getElementById: vi.fn(),
    createElement: vi.fn(() => fakeLink),
    body: { append },
  });
  vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });

  const tree = ChecklistExport({ result, mode: "rules" });
  const downloadBtn = collectElements(tree).find(
    (el) => el.type === "button" && String(el.props.children).includes("Download Markdown"),
  );
  const onClick = downloadBtn?.props.onClick as (() => void) | undefined;
  onClick?.();

  expect(createObjectURL).toHaveBeenCalledTimes(1);
  expect(append).toHaveBeenCalledWith(fakeLink);
  expect(fakeLink.download).toBe("trustgate-review.md");
  expect(click).toHaveBeenCalledTimes(1);
  expect(remove).toHaveBeenCalledTimes(1);

  vi.advanceTimersByTime(1000);
  expect(revokeObjectURL).toHaveBeenCalledWith("blob:review");

  const jsonReport = reportJson(result, "rules", "Score delta: +20");
  const parsedJson = JSON.parse(jsonReport) as {
    detectorStatus: { detector: string; status: string }[];
    scoreBreakdown: { ruleDeductions: number };
    remediationPriorities: { file: string }[];
    candidateRecheck: string;
  };
  expect(parsedJson.detectorStatus.find((d) => d.detector === "secrets")?.status).toBe("passed");
  expect(parsedJson.detectorStatus.find((d) => d.detector === "packages")?.status).toBe("not-run");
  expect(parsedJson.scoreBreakdown.ruleDeductions).toBe(0);
  expect(parsedJson.remediationPriorities[0]?.file).toBe("src/util.ts");
  expect(parsedJson.candidateRecheck).toBe("Score delta: +20");
  expect(checklist(result, "rules", "Score delta: +20")).toContain("## Detector status");

  const jsonBtn = collectElements(tree).find(
    (el) => el.type === "button" && String(el.props.children).includes("Download JSON"),
  );
  (jsonBtn?.props.onClick as (() => void) | undefined)?.();
  expect(fakeLink.download).toBe("trustgate-review.json");

  const statusNode = { textContent: "" };
  vi.stubGlobal("document", {
    getElementById: vi.fn(() => statusNode),
    createElement: vi.fn(() => fakeLink),
    body: { append },
  });
  vi.stubGlobal("URL", {
    createObjectURL: vi.fn(() => {
      throw new Error("blob blocked");
    }),
    revokeObjectURL,
  });
  onClick?.();
  expect(statusNode.textContent).toBe("Download failed. Use Copy checklist or retry.");
});
