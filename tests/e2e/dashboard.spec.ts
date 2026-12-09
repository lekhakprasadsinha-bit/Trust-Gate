// Built with Antigravity IDE
import { expect, type Page } from "@playwright/test";
import { test } from "./fixture.js";
import AxeBuilder from "@axe-core/playwright";
import { readFile } from "node:fs/promises";
import { analyzeLocal } from "../../src/web/api/client.js";
import { riskyDiff, cleanDiff } from "../../src/web/samples/diffs.js";

const run = (page: Page) => page.getByRole("button", { name: "Analyze changes" }).click();
type AxePage = ConstructorParameters<typeof AxeBuilder>[0]["page"];
async function scan(page: Page) {
  const { violations } = await new AxeBuilder({ page: page as unknown as AxePage })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"])
    .analyze();
  expect(violations.map((v) => ({ rule: v.id, nodes: v.nodes.map((n) => n.target) }))).toEqual([]);
}
test("local analysis keeps input in the tab and exports a redacted review", async ({
  page,
  context,
  baseURL,
}) => {
  const requests: string[] = [];
  context.on("request", (request) => {
    requests.push(request.method() + " " + request.url());
  });
  await page.goto("/");
  await expect(page.locator(".decision")).toContainText("BLOCK");
  expect(
    requests.every((s) => s.startsWith("GET " + String(baseURL) + "/") && !s.includes("/api/")),
  ).toBe(true);
  requests.length = 0;
  const secret = ["AI", "za", "Q".repeat(35)].join("");
  const diff = riskyDiff.replace(["AI", "za", "X".repeat(35)].join(""), secret);
  await page.getByLabel("Unified diff", { exact: true }).fill(diff);
  await run(page);
  await expect(page.locator("#results")).toBeFocused();
  await expect(page.locator(".score strong")).toHaveText(String(analyzeLocal(diff).trustScore));
  expect(
    await page.evaluate(async () => [
      localStorage.length,
      sessionStorage.length,
      (await indexedDB.databases()).length,
    ]),
  ).toEqual([0, 0, 0]);
  expect(await context.cookies()).toEqual([]);
  expect(requests).toEqual([]);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /Download Markdown/ }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("trustgate-review.md");
  const path = await file.path();
  if (!path) throw Error("Missing download");
  const report = await readFile(path, "utf8");
  expect(report).toContain("## Rule findings");
  expect(report).toContain("[REDACTED:");
  expect(report).not.toContain(secret);
});

test("keyboard controls, disclosure, result focus and clean sample", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: /Skip/ })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("main")).toBeFocused();
  for (const control of [/Upload file/, /Risky AI PR/, /Clean PR/]) {
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: control })).toBeFocused();
    if (!control.test("Upload file")) await page.keyboard.press("Enter");
  }
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Unified diff", { exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  const toggle = page.getByRole("checkbox");
  await expect(toggle).toBeFocused();
  await page.keyboard.press("Space");
  await expect(toggle).not.toBeChecked();
  await page.keyboard.press("Space");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.locator("#results")).toBeFocused();
  await expect(page.locator(".decision")).toContainText("MERGE");
  await expect(page.locator(".score strong")).toHaveText("100");
  for (const name of ["Severity", "Detector", "Source", "File path"]) {
    await page.keyboard.press("Tab");
    await expect(page.getByLabel(name, { exact: true })).toBeFocused();
  }
  const disclosures = page
    .locator("#results")
    .locator("xpath=ancestor::section[1]")
    .locator("summary");
  for (const disclosure of await disclosures.all()) {
    await page.keyboard.press("Tab");
    await expect(disclosure).toBeFocused();
    await page.keyboard.press("Space");
    await expect(disclosure.locator("..")).toHaveAttribute("open", "");
    await page.keyboard.press("Enter");
    await expect(disclosure.locator("..")).not.toHaveAttribute("open", "");
  }
  for (const name of [/Copy checklist/, /Download Markdown/]) {
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name })).toBeFocused();
  }
});

for (const ext of ["diff", "patch"])
  test("upload and analyze ." + ext, async ({ page }) => {
    await page.goto("/");
    await page.locator("input[type=file]").setInputFiles({
      name: "change." + ext,
      mimeType: "text/plain",
      buffer: Buffer.from(cleanDiff),
    });
    await expect(page.getByLabel("Unified diff", { exact: true })).toHaveValue(cleanDiff);
    await page.getByText("Local Only", { exact: true }).click();
    await page.getByLabel("Server review").selectOption("rules");
    await run(page);
    await expect(page.locator(".score strong")).toHaveText("100");
    await expect(page.locator(".filelabel")).toHaveText("change." + ext);
  });

for (const [width, height] of [
  [320, 568],
  [375, 812],
  [390, 844],
  [768, 1024],
  [1280, 720],
  [1440, 900],
] as const) {
  test("reflow " + String(width), async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await page.locator("summary").first().click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    for (const control of [
      page.getByRole("checkbox"),
      page.getByLabel("Unified diff", { exact: true }),
      page.getByRole("button", { name: /Analyze changes/ }),
      page.getByRole("button", { name: /Download Markdown/ }),
    ])
      await expect(control).toBeVisible();
    expect(
      await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior),
    ).toBe("auto");
  });
}

test("@axe dashboard, expanded risk, invalid input, clean result and mobile", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".decision")).toContainText("BLOCK");
  await scan(page);
  await page.locator("summary").first().click();
  await scan(page);
  await page.getByRole("button", { name: "Clear input" }).click();
  await run(page);
  await expect(page.getByLabel("Unified diff", { exact: true })).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await scan(page);
  await page.getByRole("button", { name: "Clean PR" }).click();
  await run(page);
  await expect(page.locator(".score strong")).toHaveText("100");
  await scan(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await scan(page);
});

test("@axe server failure, loading, advisory responses and recovery", async ({ page }) => {
  await page.goto("/");
  await page.getByText("Local Only", { exact: true }).click();
  await page.getByRole("button", { name: "Clean PR" }).click();
  for (const status of [0, 429, 503]) {
    await page.route("**/api/analyze", (route) =>
      status ? route.fulfill({ status, body: "synthetic" }) : route.abort(),
    );
    await run(page);
    await expect(page.getByRole("alert")).toContainText(
      status === 429 ? "limit" : status === 503 ? "unavailable" : "Network",
    );
    if (status === 503) await scan(page);
    await page.unroute("**/api/analyze");
  }
  for (const status of ["unavailable", "ok"] as const) {
    const response = analyzeLocal(cleanDiff);
    response.ai =
      status === "ok"
        ? {
            status,
            summary: "Synthetic review",
            fixes: [{ findingId: "sample", patch: "sample patch" }],
            tests: [{ file: "tests/label.test.ts", code: "sample test" }],
          }
        : { status };
    let release: () => void = () => undefined;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/api/analyze", async (route) => {
      await pending;
      await route.fulfill({ json: response });
    });
    await run(page);
    try {
      await expect(page.getByRole("button", { name: /Analyzing/ })).toBeDisabled();
      if (status === "unavailable") await scan(page);
    } finally {
      release();
    }
    await expect(page.locator("#results")).toBeFocused();
    await expect(page.locator(".score strong")).toHaveText("100");
    await expect(page.locator(".decision")).toContainText("MERGE");
    await expect(
      page.getByText(status === "ok" ? "Synthetic review" : /AI review is unavailable/),
    ).toBeVisible();
    if (status === "ok") await expect(page.getByText("Unverified suggestion")).toHaveCount(2);
    await scan(page);
    await page.unroute("**/api/analyze");
  }
});

test("switching to local mode during a pending review preserves the local result", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByText("Local Only", { exact: true }).click();
  let release: () => void = () => undefined;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/analyze", async (route) => {
    await pending;
    await route.fulfill({ json: analyzeLocal(riskyDiff) }).catch(() => undefined);
  });
  const submitted = page.waitForRequest("**/api/analyze");
  await run(page);
  await submitted;
  try {
    await page.getByText("Local Only", { exact: true }).click();
    await page.getByRole("button", { name: "Clean PR" }).click();
    await run(page);
    await expect(page.locator(".score strong")).toHaveText("100");
  } finally {
    release();
  }
  await page.unrouteAll({ behavior: "wait" });
  await expect(page.locator(".decision")).toContainText("MERGE");
});

test("real-browser clipboard handles denied permissions and copies checklist, patch, and test when granted", async ({
  page,
  context,
}) => {
  await page.goto("/");
  const session = await context.newCDPSession(page);
  const { targetInfo } = await session.send("Target.getTargetInfo");
  const browserContextId = targetInfo.browserContextId;
  if (!browserContextId) throw new Error("Browser context missing");
  const origin = new URL(page.url()).origin;
  for (const allowWithoutSanitization of [false, true]) {
    await session.send("Browser.setPermission", {
      permission: { name: "clipboard-write", allowWithoutSanitization },
      setting: "denied",
      origin,
      browserContextId,
    });
  }
  await page.getByRole("button", { name: /Copy checklist/ }).click();
  await expect(page.locator(".export [role='status']")).toHaveText(
    "Clipboard unavailable. Select the text or download the report.",
  );

  await context.clearPermissions();
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin });
  await page.getByRole("button", { name: /Copy checklist/ }).click();
  await expect(page.locator(".export [role='status']")).toHaveText("Copied.");
  const copiedChecklist = await page.evaluate(() => navigator.clipboard.readText());
  expect(copiedChecklist).toContain("## Rule findings");
  expect(copiedChecklist).toContain("[REDACTED:");
  expect(copiedChecklist).not.toContain("diff --git");

  await page.getByText("Local Only", { exact: true }).click();
  await page.getByRole("button", { name: "Clean PR" }).click();
  const response = analyzeLocal(cleanDiff);
  response.ai = {
    status: "ok",
    summary: "Synthetic review",
    fixes: [{ findingId: "sample", patch: "sample patch content" }],
    tests: [{ file: "tests/label.test.ts", code: "sample test content" }],
  };
  await page.route("**/api/analyze", (route) => route.fulfill({ json: response }));
  await run(page);
  await expect(page.getByText("Synthetic review")).toBeVisible();

  await page.getByRole("button", { name: "Copy patch" }).click();
  await expect(
    page.getByRole("button", { name: "Copy patch" }).locator("+ [role='status']"),
  ).toHaveText("Copied.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("sample patch content");

  await page.getByRole("button", { name: "Copy test" }).click();
  await expect(
    page.getByRole("button", { name: "Copy test" }).locator("+ [role='status']"),
  ).toHaveText("Copied.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("sample test content");
  await page.unroute("**/api/analyze");
});

test("public diff import waits for submission and selective recheck stays local", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try AI Review with sample" }).click();
  const original =
    "diff --git a/app.ts b/app.ts\n--- a/app.ts\n+++ b/app.ts\n@@ -1 +1 @@\n-old\n+eval(input)";
  const result = analyzeLocal(original);
  const finding = result.findings[0];
  if (!finding) throw Error("Expected synthetic finding");
  result.ai = {
    status: "ok",
    fixes: [
      {
        findingId: finding.id,
        patch: "--- a/app.ts\n+++ b/app.ts\n@@ -1 +1 @@\n-eval(input)\n+parse(input)",
      },
    ],
  };
  let submissions = 0;
  await page.route("**/api/public-pr?**", (r) =>
    r.fulfill({ json: { diff: original, reference: "example/site#2" } }),
  );
  await page.route("**/api/analyze", (r) => {
    submissions++;
    return r.fulfill({ json: result });
  });
  await page.getByLabel("Public GitHub PR URL").fill("https://github.com/example/site/pull/2");
  await page.getByLabel("Public GitHub PR URL").press("Enter");
  await expect(page.getByLabel("Unified diff", { exact: true })).toHaveValue(original);
  expect(submissions).toBe(0);
  await run(page);
  await expect(page.locator(".filelabel")).toHaveText("example/site#2");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download patch" }).click();
  expect((await download).suggestedFilename()).toBe("suggestion.patch");
  await page.getByRole("checkbox", { name: /Patch 1/ }).check();
  await page.getByRole("button", { name: "Recheck selected patches" }).click();
  await expect(page.getByText(/Local rules comparison:/)).toContainText("Resolved:");
  expect(submissions).toBe(1);
  await scan(page);
});

test("text preferences resize controls and preserve accessible landmarks", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto("/");
  const submit = page.getByRole("button", { name: "Analyze changes" });
  const size = () => submit.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  const before = await size();
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  expect(await size()).toBeCloseTo(before * 2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(768);
  await expect(
    page.getByRole("banner").getByRole("link", { name: "TrustGate", exact: true }),
  ).toBeVisible();
  const tree = await page.locator("main").ariaSnapshot();
  expect(tree).toContain('heading "Pull request review" [level=1]');
  expect(tree).toContain('checkbox "Local Only" [checked]');
  await submit.press("Enter");
  await expect(page.locator("#results")).toBeFocused();
});
