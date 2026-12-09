// Built with Antigravity IDE
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { riskyDiff, cleanDiff } from "../../src/web/samples/diffs.js";
import {
  analyze,
  analyzeLocal,
  validatedFiles,
  validateUpload,
  latestRequest,
  capabilities,
  maxChars,
} from "../../src/web/api/client.js";
import { checklist } from "../../src/web/components/ChecklistExport.js";
import { VerdictBanner } from "../../src/web/components/VerdictBanner.js";
import { AiInsights } from "../../src/web/components/AiInsights.js";
import { App } from "../../src/web/App.js";
import { googleApiKey } from "../fixtures/fakeSecrets.js";
afterEach(() => vi.unstubAllGlobals());
it("renders the initial risky sample and runs a clean local analysis without fetch", async () => {
  const network = vi.fn(() => {
    throw Error();
  });
  vi.stubGlobal("fetch", network);
  const html = renderToStaticMarkup(createElement(App));
  expect(html).toContain("BLOCK");
  expect(html).toContain("Risky AI PR");
  const clean = await analyze(cleanDiff, "local", new AbortController().signal);
  expect(clean.verdict).toBe("merge");
  expect(clean.trustScore).toBe(100);
  expect(network).not.toHaveBeenCalled();
});
it("uses deterministic sample findings for score and severity", () => {
  const result = analyzeLocal(riskyDiff);
  expect(result.verdict).toBe("block");
  expect(new Set(result.findings.map((f) => f.detector))).toEqual(
    new Set(["missingTests", "packages", "riskyCode", "secrets", "agentRules"]),
  );
  const markup = renderToStaticMarkup(
    createElement(VerdictBanner, { result, mode: "local", label: "sample" }),
  );
  expect(markup).toContain("<strong>" + String(result.trustScore) + "</strong>");
});
it.each(["", "random text", "x".repeat(maxChars + 1)])("rejects invalid input %#", (text) => {
  expect(() => validatedFiles(text)).toThrow();
});
it("rejects oversized uploads and wrong extensions", () => {
  expect(() => {
    validateUpload({ name: "x.patch", size: 1000001 });
  }).toThrow();
  expect(() => {
    validateUpload({ name: "x.html", size: 1 });
  }).toThrow();
  expect(() => {
    validateUpload({ name: "x.DIFF", size: 1 });
  }).not.toThrow();
});
it("posts an explicit server mode and validates the response", async () => {
  const result = analyzeLocal(cleanDiff);
  const network = vi.fn<typeof fetch>().mockResolvedValue(Response.json(result));
  vi.stubGlobal("fetch", network);
  const signal = new AbortController().signal;
  expect(await analyze(cleanDiff, "rules", signal)).toEqual(result);
  expect(network).toHaveBeenCalledWith("/api/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ diff: cleanDiff, mode: "rules" }),
    signal,
  });
});
it.each([429, 503, 400])("sanitizes HTTP failure %i", async (status) => {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>().mockResolvedValue(new Response("private error", { status })),
  );
  const task = analyze(cleanDiff, "full", new AbortController().signal);
  await expect(task).rejects.toThrow(
    status === 429 ? /limit/ : status === 503 ? /unavailable/ : /could not accept/,
  );
});
it("rejects malformed server data and network failure", async () => {
  const network = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ score: 12 }))
    .mockRejectedValueOnce(Error("private"));
  vi.stubGlobal("fetch", network);
  const signal = new AbortController().signal;
  await expect(analyze(cleanDiff, "rules", signal)).rejects.toThrow("invalid analysis");
  await expect(capabilities(signal)).rejects.toThrow("Network connection failed");
});
it("invalidates stale signals on replacement and cancellation", () => {
  const requests = latestRequest();
  const stale = requests.begin(),
    fresh = requests.begin();
  expect(stale.aborted).toBe(true);
  expect(fresh.aborted).toBe(false);
  requests.cancel();
  expect(fresh.aborted).toBe(true);
  expect(requests.active()).toBe(false);
});
it("exports separated findings and redacted suggestions without the original diff", () => {
  const result = analyzeLocal(riskyDiff);
  const secret = googleApiKey();
  result.ai = {
    status: "ok",
    summary: secret,
    fixes: [{ findingId: "x", patch: "remove " + secret }],
    tests: [{ file: "a.test.ts", code: "check " + secret }],
  };
  const report = checklist(result, "local");
  expect(report).toContain("## Rule findings");
  expect(report).toContain("## Advisory AI findings");
  expect(report).toContain("Unverified patch");
  expect(report).toContain("[REDACTED:");
  expect(report).not.toContain(secret);
  expect(report).not.toContain("diff --git");
});
it("shows unavailable review status while preserving rule results", () => {
  const result = analyzeLocal(cleanDiff);
  result.ai = { status: "unavailable" };
  expect(renderToStaticMarkup(createElement(AiInsights, { result, local: false }))).toContain(
    "AI review is unavailable",
  );
  expect(result.verdict).toBe("merge");
});

it("accepts the exact character limit and rejects one additional character before sending", async () => {
  const diff = cleanDiff.padEnd(maxChars, " ");
  expect(validatedFiles(diff)).toHaveLength(2);
  const network = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", network);
  await expect(analyze(diff + " ", "rules", new AbortController().signal)).rejects.toThrow(
    "200,000",
  );
  expect(network).not.toHaveBeenCalled();
});

it("returns a safe message when a successful response contains unreadable JSON", async () => {
  vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(new Response("private response")));
  await expect(analyze(cleanDiff, "rules", new AbortController().signal)).rejects.toThrow(
    "unreadable response",
  );
});

it("keeps untrusted remediation text inert in checklist Markdown", () => {
  const result = analyzeLocal(riskyDiff);
  const first = result.findings[0];
  if (!first) throw new Error("Missing sample finding");
  first.fix = "Inspect <b>markup</b> and [link](https://example.invalid)";
  const priorities = checklist(result, "local")
    .split("## Remediation priorities")[1]
    ?.split("## Rule findings")[0];
  expect(priorities).toContain("&lt;b&gt;");
  expect(priorities).toContain("\\[link\\]");
});
