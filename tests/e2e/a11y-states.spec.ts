// Built with Antigravity IDE
import { expect, type Page } from "@playwright/test";
import { test } from "./fixture.js";
import { scanAxe } from "./axe.js";
import { analyzeLocal } from "../../src/web/api/client.js";
import { cleanDiff } from "../../src/web/samples/diffs.js";

const run = (page: Page) => page.getByRole("button", { name: "Analyze changes" }).click();
const diffBox = (page: Page) => page.getByLabel("Unified diff", { exact: true });
const original =
  "diff --git a/app.ts b/app.ts\n--- a/app.ts\n+++ b/app.ts\n@@ -1 +1 @@\n-old\n+eval(input)";

async function noOverflow(page: Page) {
  for (const width of [320, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      "horizontal overflow at " + String(width),
    ).toBeLessThanOrEqual(width);
  }
}

test("@axe 1 initial workspace on desktop and 320px mobile", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".decision")).toContainText("BLOCK");
  await scanAxe(page, "desktop");
  await page.setViewportSize({ width: 320, height: 568 });
  await scanAxe(page, "320px");
});

test("@axe 2 post-analysis results with Why this score expanded", async ({ page }) => {
  await page.goto("/");
  await run(page);
  await expect(page.locator("#results")).toBeFocused();
  await page.getByText("Why this score?").click();
  await expect(page.locator("details", { hasText: "Why this score?" })).toHaveAttribute("open", "");
  await scanAxe(page, "score breakdown");
  await page.setViewportSize({ width: 320, height: 568 });
  await scanAxe(page, "score breakdown at 320px");
});

test("@axe 3 active findings filters with an expanded finding card", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Severity", { exact: true }).selectOption("critical");
  await expect(page.getByText(/\d+ of \d+ findings/)).toBeVisible();
  const first = page.locator("#findings details").first();
  if (!(await first.evaluate((el) => (el as HTMLDetailsElement).open)))
    await first.locator("summary").click();
  await expect(first).toHaveAttribute("open", "");
  await scanAxe(page, "filtered and expanded");
  await page.getByLabel("File path", { exact: true }).fill("no-such-file-anywhere");
  await expect(page.getByText("No findings match these filters.")).toBeVisible();
  await scanAxe(page, "empty filter result");
});

test("@axe 4 patch preview and Fix and Recheck result", async ({ page }) => {
  await page.goto("/");
  const result = analyzeLocal(original);
  const finding = result.findings[0];
  if (!finding) throw Error("Expected synthetic finding");
  result.ai = {
    status: "ok",
    summary: "Synthetic review",
    fixes: [
      {
        findingId: finding.id,
        patch: "--- a/app.ts\n+++ b/app.ts\n@@ -1 +1 @@\n-eval(input)\n+parse(input)",
      },
    ],
    tests: [{ file: "tests/app.test.ts", code: "it('parses', () => {});" }],
  };
  await page.route("**/api/analyze", (r) => r.fulfill({ json: result }));
  await page.getByRole("button", { name: "Try AI Review with sample" }).click();
  await diffBox(page).fill(original);
  await run(page);
  const patch = page.getByRole("region", { name: "Proposed unified diff" });
  await expect(patch).toBeVisible();
  await patch.focus();
  await expect(patch).toBeFocused();
  await scanAxe(page, "patch preview");
  await page.getByRole("checkbox", { name: /Patch 1/ }).check();
  await page.getByRole("button", { name: "Recheck selected patches" }).click();
  await expect(page.getByText(/Local rules comparison:/)).toContainText("Resolved:");
  await scanAxe(page, "recheck result");
  await page.setViewportSize({ width: 320, height: 568 });
  await scanAxe(page, "recheck result at 320px");
});

test("@axe 5 team workflow with PR comment and CI gate YAML expanded", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Copy PR comment" }).click();
  await page.getByText("CI gate:").click();
  const yaml = page.getByRole("region", { name: "Generated GitHub Actions workflow" });
  await expect(yaml).toBeVisible();
  await page.getByRole("button", { name: "Copy workflow YAML" }).click();
  await scanAxe(page, "team workflow");
  await page.getByLabel("Fail on verdict").selectOption("review");
  await page.getByLabel("Minimum Trust Score").fill("85");
  await scanAxe(page, "team workflow edited");
  await page.setViewportSize({ width: 320, height: 568 });
  await scanAxe(page, "team workflow at 320px");
});

test("@axe 6 validation and server error states are announced and associated", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Clear input" }).click();
  await run(page);
  const alert = page.getByRole("alert");
  await expect(alert).toBeVisible();
  const box = diffBox(page);
  await expect(box).toHaveAttribute("aria-invalid", "true");
  expect(await box.getAttribute("aria-describedby")).toContain(
    (await alert.getAttribute("id")) ?? "missing",
  );
  await scanAxe(page, "validation error");
  await page.getByRole("button", { name: "Clean PR" }).click();
  await page.getByText("Local Only", { exact: true }).click();
  await page.route("**/api/analyze", (r) => r.fulfill({ status: 503, body: "synthetic" }));
  await run(page);
  await expect(page.getByRole("alert")).toContainText("unavailable");
  await scanAxe(page, "server error");
  await page.route("**/api/public-pr?**", (r) => r.fulfill({ status: 404, body: "x" }));
  await page.getByLabel("Public GitHub PR URL").fill("https://github.com/example/site/pull/9");
  await page.getByRole("button", { name: "Load public diff" }).click();
  await expect(page.getByLabel("Public GitHub PR URL")).toHaveAttribute("aria-invalid", "true");
  expect(await page.getByLabel("Public GitHub PR URL").getAttribute("aria-describedby")).toContain(
    "diff-error",
  );
  await scanAxe(page, "PR import error");
});

test("landmarks, skip link, focus visibility, target size and reflow", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("banner")).toHaveCount(1);
  await expect(page.getByRole("main")).toHaveCount(1);
  await expect(page.getByRole("contentinfo")).toHaveCount(1);
  await expect(page.getByRole("navigation", { name: "Workspace" })).toHaveCount(1);
  await expect(page.locator("h1")).toHaveCount(1);
  const levels = await page
    .locator("h1,h2,h3,h4,h5,h6")
    .evaluateAll((els) => els.map((el) => Number(el.tagName.slice(1))));
  levels.reduce((previous, level) => {
    expect(level - previous).toBeLessThanOrEqual(1);
    return level;
  });
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: /Skip/ });
  await expect(skip).toBeFocused();
  const box = await skip.boundingBox();
  expect(box && box.y >= 0 && box.y + box.height <= 900).toBe(true);
  const ring = await skip.evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(ring).not.toBe("none");
  await page.keyboard.press("Enter");
  await expect(page.locator("#main-content")).toBeFocused();
  const small = await page
    .locator("button, a[href], select, input:not([type=hidden]):not([type=file]), summary")
    .evaluateAll((els) =>
      els
        .map((el) => ({ el, r: el.getBoundingClientRect() }))
        .filter(
          ({ el, r }) =>
            r.width > 0 &&
            getComputedStyle(el).position !== "absolute" &&
            (r.width < 24 || r.height < 24),
        )
        .map(
          ({ el, r }) => el.outerHTML.slice(0, 80) + " " + String(r.width) + "x" + String(r.height),
        ),
    );
  expect(small).toEqual([]);
  await noOverflow(page);
});

test("every focusable control shows a visible focus indicator", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Clean PR" }).click();
  await run(page);
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press("Tab");
    const info = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return { ok: true, name: "body" };
      const s = getComputedStyle(el);
      const track = el.matches("input[type=checkbox]")
        ? getComputedStyle(el.nextElementSibling ?? el)
        : s;
      const visible =
        (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 2) ||
        (track.outlineStyle !== "none" && parseFloat(track.outlineWidth) >= 2);
      return { ok: visible, name: el.tagName + " " + (el.id || el.textContent.slice(0, 20)) };
    });
    expect(info.ok, info.name).toBe(true);
  }
});

test("reduced motion removes transitions and keeps local analysis network-free", async ({
  page,
  context,
}) => {
  const requests: string[] = [];
  context.on("request", (r) => requests.push(r.url()));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("button", { name: "Clean PR" }).click();
  await run(page);
  await expect(page.locator(".decision")).toContainText("MERGE");
  const duration = await page
    .getByRole("button", { name: "Analyze changes" })
    .evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(parseFloat(duration)).toBe(0);
  expect(requests.filter((u) => u.includes("/api/"))).toEqual([]);
  expect(analyzeLocal(cleanDiff).verdict).toBe("merge");
});
