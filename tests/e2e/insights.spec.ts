// Built with Antigravity IDE
import { expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { test } from "./fixture.js";
import { scanAxe } from "./axe.js";
import { analyzeLocal } from "../../src/web/api/client.js";
import { riskyDiff } from "../../src/web/samples/diffs.js";

const run = (page: Page) => page.getByRole("button", { name: "Analyze changes" }).click();
const counts = async (page: Page) => {
  const text = (await page.getByText(/\d+ of \d+ findings/).textContent()) ?? "";
  const [shown = 0, total = 0] = (/(\d+) of (\d+)/.exec(text) ?? []).slice(1).map(Number);
  return { shown, total };
};
async function noOverflow(page: Page) {
  for (const width of [320, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  }
}

test("@axe risk matrix filters by keyboard and click and resets in one click", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const matrix = page.getByRole("table", { name: "Findings by detector and file" });
  await expect(matrix).toBeVisible();
  await expect(matrix.getByRole("rowheader")).toHaveCount(7);
  const { total } = await counts(page);
  await expect(page.getByRole("button", { name: "Clear matrix filter" })).toHaveCount(0);

  const row = matrix.locator("tbody th button:not([disabled])").first();
  await row.focus();
  await page.keyboard.press("Enter");
  await expect(row).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Clear matrix filter" })).toBeVisible();
  expect((await counts(page)).shown).toBeLessThanOrEqual(total);
  await expect(page.getByLabel("Detector", { exact: true })).not.toHaveValue("");
  await scanAxe(page, "detector filter");

  await page.getByRole("button", { name: "Clear matrix filter" }).click();
  expect(await counts(page)).toEqual({ shown: total, total });
  await expect(row).toHaveAttribute("aria-pressed", "false");

  const cell = matrix.locator("tbody td button").first();
  await cell.focus();
  await expect(cell).toContainText(/(critical|high|medium|low) · \d+/);
  await page.keyboard.press("Space");
  await expect(cell).toHaveAttribute("aria-pressed", "true");
  const filtered = await counts(page);
  expect(filtered.shown).toBeGreaterThan(0);
  expect(filtered.shown).toBeLessThanOrEqual(total);
  await scanAxe(page, "cell filter");

  const column = matrix.locator("thead th button").first();
  await page.getByRole("button", { name: "Reset filters" }).click();
  await column.click();
  await expect(column).toHaveAttribute("aria-pressed", "true");
  await noOverflow(page);
  await scanAxe(page, "matrix at 320px");
});

const original =
  "diff --git a/app.ts b/app.ts\n--- a/app.ts\n+++ b/app.ts\n@@ -1 +1 @@\n-old\n+eval(input)";

test("@axe trust recovery timeline compares real before and after scores", async ({ page }) => {
  await page.goto("/");
  const result = analyzeLocal(original);
  const finding = result.findings[0];
  if (!finding) throw Error("Expected synthetic finding");
  const patch = "--- a/app.ts\n+++ b/app.ts\n@@ -1 +1 @@\n-eval(input)\n+parse(input)";
  result.ai = {
    status: "ok",
    summary: "Synthetic review",
    fixes: [{ findingId: finding.id, patch }],
  };
  await page.route("**/api/analyze", (r) => r.fulfill({ json: result }));
  await page.getByRole("button", { name: "Try AI Review with sample" }).click();
  await page.getByLabel("Unified diff", { exact: true }).fill(original);
  await run(page);
  await expect(page.getByRole("heading", { name: "Trust Recovery Timeline" })).toBeVisible();
  await expect(page.getByText("Pending.").first()).toBeVisible();
  await expect(page.getByText(/validated: replaces added lines exactly/)).toBeVisible();

  await page.getByRole("button", { name: "Apply patch 1 to recheck box" }).click();
  const fixed = analyzeLocal(original.replace("eval(input)", "parse(input)"));
  const delta = fixed.trustScore - result.trustScore;
  const steps = page.locator(".steps li");
  await expect(steps).toHaveCount(3);
  await expect(steps.nth(0)).toContainText("Baseline Scan");
  await expect(steps.nth(0)).toContainText(
    "Score " + String(result.trustScore) + " · " + result.verdict.toUpperCase(),
  );
  await expect(steps.nth(2)).toContainText(
    "Score " + String(fixed.trustScore) + " · " + fixed.verdict.toUpperCase(),
  );
  await expect(page.locator(".delta")).toContainText(
    (delta >= 0 ? "+" : "-") + String(Math.abs(delta)),
  );
  await expect(page.getByLabel("Candidate unified diff")).toHaveValue(/parse\(input\)/);
  await expect(page.getByText(/Local rules comparison:/)).toContainText("Resolved:");
  await scanAxe(page, "timeline desktop");
  await page.setViewportSize({ width: 320, height: 568 });
  await scanAxe(page, "timeline 320px");
  await noOverflow(page);
});

test("@axe SARIF export is valid 2.1.0 and redacts credentials", async ({ page }) => {
  await page.goto("/");
  const secret = ["AI", "za", "Z".repeat(35)].join("");
  const diff = riskyDiff.replace(["AI", "za", "X".repeat(35)].join(""), secret);
  await page.getByLabel("Unified diff", { exact: true }).fill(diff);
  await run(page);
  await expect(page.locator("#results")).toBeFocused();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download SARIF" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("trustgate-review.sarif");
  const path = await file.path();
  if (!path) throw Error("Missing download");
  const text = await readFile(path, "utf8");
  expect(text).not.toContain(secret);
  const log = JSON.parse(text) as {
    version: string;
    $schema: string;
    runs: {
      tool: { driver: { rules: unknown[] } };
      results: { ruleId: string; level: string }[];
    }[];
  };
  expect(log.version).toBe("2.1.0");
  expect(log.$schema).toContain("sarif-2.1.0");
  expect(log.runs[0]?.tool.driver.rules).toHaveLength(7);
  expect(log.runs[0]?.results.length).toBe(analyzeLocal(diff).findings.length);
  expect(log.runs[0]?.results.some((r) => r.ruleId === "secrets" && r.level === "error")).toBe(
    true,
  );
  await scanAxe(page, "export section");
});

test("@axe score ring reflects the exact score and respects reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const score = Number(await page.locator(".score strong").textContent());
  const fill = page.locator(".ring-fill");
  await expect(fill).toHaveAttribute("stroke-dashoffset", String(100 - score));
  await expect(page.locator(".ring")).toHaveAttribute("aria-hidden", "true");
  expect(await fill.evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
  expect(
    await page
      .locator(".panel")
      .first()
      .evaluate((el) => getComputedStyle(el).animationName),
  ).toBe("none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  expect(await fill.evaluate((el) => getComputedStyle(el).animationName)).toBe("ring-fill");
  await page.getByRole("button", { name: "Clean PR" }).click();
  await run(page);
  await expect(fill).toHaveAttribute("stroke-dashoffset", "0");
  await scanAxe(page, "ring");
});
