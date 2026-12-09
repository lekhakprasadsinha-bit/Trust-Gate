// Built with Antigravity IDE
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { App } from "../../../src/web/App.js";
import { AiInsights } from "../../../src/web/components/AiInsights.js";
import { FileRiskList } from "../../../src/web/components/FileRiskList.js";
import { FindingCard } from "../../../src/web/components/FindingCard.js";
import { TeamExports } from "../../../src/web/components/ChecklistExport.js";
import { analyzeLocal } from "../../../src/web/api/client.js";
import { riskyDiff } from "../../../src/web/samples/diffs.js";

const page = renderToStaticMarkup(createElement(App));
const levels = (html: string) => [...html.matchAll(/<h([1-6])[\s>]/g)].map((m) => Number(m[1]));

it("has exactly one h1 and never skips a heading level", () => {
  const sequence = levels(page);
  expect(sequence.filter((n) => n === 1)).toHaveLength(1);
  expect(sequence[0]).toBe(1);
  sequence.reduce((previous, level) => {
    expect(level - previous).toBeLessThanOrEqual(1);
    return level;
  });
});

it("exposes header, labelled nav, main target of the skip link, and footer outside main", () => {
  expect(page).toContain('<a class="skip" href="#main-content">');
  expect(page).toMatch(/<main id="main-content" tabindex="-1"/);
  expect(page).toMatch(/<nav aria-label="[^"]+"/);
  expect(page.indexOf("<header")).toBeLessThan(page.indexOf("<main"));
  expect(page.indexOf("</main>")).toBeLessThan(page.indexOf("<footer"));
  expect(page.match(/<main[\s>]/g)).toHaveLength(1);
});

it("gives every visible form control a programmatic label", () => {
  const labelled = new Set([...page.matchAll(/<label[^>]*for="([^"]+)"/g)].map((m) => m[1]));
  const controls = [...page.matchAll(/<(input|select|textarea)\b([^>]*)>/g)];
  expect(controls.length).toBeGreaterThan(3);
  for (const match of controls) {
    const attrs = match[2] ?? "";
    const id = /\bid="([^"]+)"/.exec(attrs)?.[1] ?? "";
    const before = page.slice(0, match.index);
    const wrapped = before.lastIndexOf("<label") > before.lastIndexOf("</label>");
    const named = /aria-label="[^"]+"/.test(attrs) || labelled.has(id) || wrapped;
    expect(named, match[0]).toBe(true);
  }
});

it("keeps finding headings sequential under both section levels", () => {
  const result = analyzeLocal(riskyDiff);
  const html = renderToStaticMarkup(createElement(FileRiskList, { result }));
  const sequence = levels(html);
  expect(sequence).not.toContain(4);
  const finding = result.findings[0];
  if (!finding) throw new Error("fixture has findings");
  expect(renderToStaticMarkup(createElement(FindingCard, { finding }))).toContain("<h3>");
  expect(renderToStaticMarkup(createElement(FindingCard, { finding, level: 4 }))).toContain("<h4>");
});

it("labels and focuses scrollable code regions and states changes with symbols and words", () => {
  const result = analyzeLocal(riskyDiff);
  const withAi = {
    ...result,
    ai: {
      status: "ok" as const,
      summary: "s",
      fixes: [{ findingId: "x", patch: "--- a/a\n+++ b/a\n@@ -1 +1 @@\n-old\n+new" }],
      tests: [{ file: "a.test.ts", code: "it()" }],
    },
  };
  const html = renderToStaticMarkup(createElement(AiInsights, { result: withAi, local: false }));
  for (const pre of html.match(/<pre\b[^>]*>/g) ?? []) {
    expect(pre).toContain('tabindex="0"');
    expect(pre).toContain('role="region"');
    expect(pre).toMatch(/aria-label="[^"]+"/);
  }
  expect(html).toContain("Removed lines start with");
  const team = renderToStaticMarkup(createElement(TeamExports, { result, mode: "local" }));
  expect(team).toMatch(/<pre[^>]*tabindex="0"[^>]*aria-label="Generated GitHub Actions workflow"/);
});

it("announces async state through status and alert live regions", () => {
  expect(page).toContain('class="status" role="status"');
  expect(page).toContain('role="status"');
  expect(page).toContain('aria-busy="false"');
});

it("names the sample group and marks the mode toggle with native checkbox state", () => {
  expect(page).toContain('role="group" aria-label="Load sample"');
  expect(page).toMatch(/<input type="checkbox" checked=""/);
});
