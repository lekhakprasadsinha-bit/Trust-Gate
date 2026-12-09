// Built with Antigravity IDE
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { analyzeDiff } from "../../src/core/analyze.js";
import { defaultDetectors } from "../../src/core/detectors/index.js";
import { parseDiff } from "../../src/core/diff/parseDiff.js";
import { safePath } from "../../src/core/diff/safePath.js";
import { redactSecrets } from "../../src/core/redact.js";
import { createApp } from "../../src/server/app.js";
import { loadEnv } from "../../src/server/config/env.js";
import { cleanDiff } from "../../src/web/samples/diffs.js";
import { checklist, prComment, reportJson } from "../../src/web/components/ChecklistExport.js";
import { FindingCard } from "../../src/web/components/FindingCard.js";
import { FileRiskList } from "../../src/web/components/FileRiskList.js";
import { RiskMatrix } from "../../src/web/components/RiskMatrix.js";
import { VerdictBanner } from "../../src/web/components/VerdictBanner.js";
import { sarifJson } from "../../src/web/insights/sarif.js";
import { analyzeLocal } from "../../src/web/api/client.js";
import { githubToken, googleApiKey, privateKeyHeader } from "../fixtures/fakeSecrets.js";

const quiet = { logger: () => undefined };

describe("HTTP security headers", () => {
  const app = createApp({ ...quiet, config: loadEnv({ LOG_LEVEL: "error" }) });
  it.each(["/api/health", "/api/missing", "/anything"])("sets strict headers on %s", async (p) => {
    const r = await app.request(p);
    expect(r.headers.get("strict-transport-security")).toBe("max-age=31536000; includeSubDomains");
    expect(r.headers.get("x-frame-options")).toBe("DENY");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r.headers.get("referrer-policy")).toBe("no-referrer");
    const permissions = r.headers.get("permissions-policy") ?? "";
    for (const feature of ["camera", "microphone", "geolocation", "payment", "usb"])
      expect(permissions).toContain(feature + "=()");
    const csp = r.headers.get("content-security-policy") ?? "";
    expect(csp).not.toMatch(/unsafe-inline|unsafe-eval|\*/);
    await r.arrayBuffer();
  });
  it("never caches API responses, including errors", async () => {
    for (const request of [
      app.request("/api/health"),
      app.request("/api/missing"),
      app.request("/api/analyze", { method: "POST", body: "x" }),
      app.request("/api/public-pr?url=bad"),
    ]) {
      const r = await request;
      expect(r.headers.get("cache-control")).toBe("no-store");
      await r.arrayBuffer();
    }
  });
  it("mirrors the strict policy in vercel.json, including API no-store", async () => {
    const config = JSON.parse(await readFile("vercel.json", "utf8")) as {
      headers: { source: string; headers: { key: string; value: string }[] }[];
    };
    const all = config.headers.find((h) => h.source === "/(.*)")?.headers ?? [];
    const lookup = (key: string) => all.find((h) => h.key === key)?.value;
    expect(lookup("Strict-Transport-Security")).toBe("max-age=31536000; includeSubDomains");
    expect(lookup("X-Frame-Options")).toBe("DENY");
    expect(lookup("Permissions-Policy")).toContain("payment=()");
    expect(lookup("Permissions-Policy")).toContain("usb=()");
    const api = config.headers.find((h) => h.source === "/api/(.*)")?.headers ?? [];
    expect(api).toContainEqual({ key: "Cache-Control", value: "no-store" });
  });
});

describe("request boundary", () => {
  it.each([
    "text/plain",
    "application/jsonx",
    "application/json-patch+json",
    "multipart/form-data; boundary=x",
    "",
  ])("rejects content type %j", async (type) => {
    const app = createApp({ ...quiet, config: loadEnv({ LOG_LEVEL: "error" }) });
    const r = await app.request("/api/analyze", {
      method: "POST",
      headers: type ? { "content-type": type } : {},
      body: JSON.stringify({ diff: cleanDiff, mode: "rules" }),
    });
    expect(r.status).toBe(415);
  });
  it("does not let a spoofed X-Forwarded-For bypass the rate limit by default", async () => {
    const app = createApp({ ...quiet, config: loadEnv({ RATE_LIMIT_PER_MINUTE: "1" }) });
    const post = (ip: string) =>
      app.request("/api/analyze", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": ip },
        body: JSON.stringify({ diff: cleanDiff, mode: "rules" }),
      });
    expect((await post("203.0.113.1")).status).toBe(200);
    expect((await post("203.0.113.2")).status).toBe(429);
  });
  it.each(["PUT", "DELETE", "PATCH"])("answers %s on analyze with JSON 405", async (method) => {
    const app = createApp({ ...quiet, config: loadEnv({ LOG_LEVEL: "error" }) });
    const r = await app.request("/api/analyze", { method });
    expect(r.status).toBe(405);
    expect(r.headers.get("allow")).toBe("POST");
    expect(r.headers.get("content-type")).toContain("application/json");
  });
});

describe("public PR import trust boundary", () => {
  function setup() {
    const fetchPr = vi.fn<typeof fetch>(() => Promise.resolve(new Response(cleanDiff)));
    const app = createApp({ ...quiet, config: loadEnv({ LOG_LEVEL: "error" }), fetchPr });
    return {
      fetchPr,
      get: (u: string) => app.request("/api/public-pr?url=" + encodeURIComponent(u)),
    };
  }
  it.each([
    "https://github.com@evil.example/o/r/pull/1",
    "https://evil.example@github.com/o/r/pull/1",
    "https://github.com:444/o/r/pull/1",
    "https://github.com.evil.example/o/r/pull/1",
    "https://GITHUB.com/o/r/pull/1",
    "http://github.com/o/r/pull/1",
    "//github.com/o/r/pull/1",
    "https://github.com/o/r/pull/0",
    "https://github.com/o/r/pull/01",
    "https://github.com/o/r/pull/12345678901",
    "https://github.com/o/r/pull/1/files",
    "https://github.com/o/r/pull/1#x",
    "https://github.com/o%2Fx/r/pull/1",
    "https://github.com/o/r\\pull/1",
    "https://github.com/o/r/pull/1\u0000",
    "https://api.github.com/repos/o/r/pulls/1",
  ])("never fetches %j", async (input) => {
    const { get, fetchPr } = setup();
    expect((await get(input)).status).toBe(400);
    expect(fetchPr).not.toHaveBeenCalled();
  });
  it("sends no credentials, cookies or auth headers and refuses redirects", async () => {
    const { get, fetchPr } = setup();
    await get("https://github.com/o/r/pull/1");
    const [target, init] = fetchPr.mock.calls[0] ?? [];
    expect(target).toBe("https://api.github.com/repos/o/r/pulls/1");
    const names = Object.keys((init?.headers ?? {}) as Record<string, string>).map((n) =>
      n.toLowerCase(),
    );
    expect(names.sort()).toEqual(["accept", "user-agent"]);
    expect(init?.redirect).toBe("error");
    expect(init?.credentials).toBe("omit");
  });
  it("caps a streamed body that omits content-length", async () => {
    const chunk = new Uint8Array(100000).fill(97);
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += 1;
        if (sent > 50) controller.close();
        else controller.enqueue(chunk);
      },
    });
    const fetchPr = vi.fn<typeof fetch>(() => Promise.resolve(new Response(body)));
    const app = createApp({ ...quiet, config: loadEnv({ LOG_LEVEL: "error" }), fetchPr });
    const r = await app.request(
      "/api/public-pr?url=" + encodeURIComponent("https://github.com/o/r/pull/1"),
    );
    expect(r.status).toBe(413);
    expect(sent).toBeLessThan(20);
  });
  it("maps invalid UTF-8 from upstream to a clean 502", async () => {
    const fetchPr = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response(new Uint8Array([0xff, 0xfe, 0x41]))),
    );
    const app = createApp({ ...quiet, config: loadEnv({ LOG_LEVEL: "error" }), fetchPr });
    const r = await app.request(
      "/api/public-pr?url=" + encodeURIComponent("https://github.com/o/r/pull/1"),
    );
    expect(r.status).toBe(502);
    expect(JSON.stringify(await r.json())).not.toContain("o/r");
  });
});

describe("path and patch validation", () => {
  it.each([
    "../etc/passwd",
    "a/../../b",
    "a/./b",
    "/etc/passwd",
    "C:\\Windows\\win.ini",
    "C:/Windows/win.ini",
    "\\\\server\\share\\x",
    "src\\a.ts",
    "src/a\u0000.ts",
    "src/a\n.ts",
    "src/a\u001b[0m.ts",
    "src/a\u202e.ts",
    "src/a\u2028.ts",
    "src/a\u2029.ts",
    "~",
    "~/secret",
    "src//a.ts",
    "src/",
    "",
    ".git/config",
    "a/.env",
    "a/.env.production",
    ".ssh/id_rsa",
    "src/a.ts.",
    "src/a.ts ",
    "src/%2e%2e/a.ts",
    "src/CON.txt",
    "x".repeat(301),
  ])("rejects unsafe path %j", (path) => {
    expect(safePath(path)).toBe(false);
  });
  it.each(["src/a.ts", "a-b/c_d/e.test.tsx", "package.json", ".github/workflows/ci.yml"])(
    "accepts ordinary path %j",
    (path) => {
      expect(safePath(path)).toBe(true);
    },
  );
  it("does not accept a path that embeds a credential", () => {
    expect(safePath("src/" + githubToken() + ".ts")).toBe(false);
  });
  it.each([
    "@@ -1,x +1,y @@",
    "@@ -99999999999999999999,5 +1,99999999999999999999 @@",
    "@@ -1,-3 +1,-3 @@",
    "@@ -1 +1",
    "@@@ -1 +1 @@@",
  ])("survives a malformed hunk header %j", (hunk) => {
    const diff = [
      "diff --git a/a.ts b/a.ts",
      "--- a/a.ts",
      "+++ b/a.ts",
      hunk,
      "+x",
      "-y",
      " z",
    ].join("\n");
    const started = performance.now();
    const files = parseDiff(diff);
    expect(files).toHaveLength(1);
    expect(performance.now() - started).toBeLessThan(500);
  });
  it("never writes outside memory: analysis is pure and returns only plain data", () => {
    const result = analyzeLocal(cleanDiff);
    expect(JSON.parse(JSON.stringify(result))).toEqual(result);
  });

  it("ignores malformed binary lines and isolates mismatched hunk counts", () => {
    expect(parseDiff("Binary files malformed_no_and differ\n")).toEqual([]);

    const smuggledMinus = parseDiff(
      "diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -0,0 +1,2 @@\n-smuggled\n+kept\n",
    );
    expect(smuggledMinus[0]?.removedCount).toBe(0);

    const mismatched = parseDiff(
      [
        "diff --git a/a.ts b/a.ts",
        "--- a/a.ts",
        "+++ b/a.ts",
        "@@ -0,0 +1,5 @@",
        "+const ok = 1;",
        "--- a/b.ts",
        "+++ b/b.ts",
        "@@ -0,0 +1,1 @@",
        "+eval(input);",
      ].join("\n"),
    );
    expect(mismatched.map((f) => f.path)).toEqual(["a.ts", "b.ts"]);
    expect(mismatched[0]?.addedLines.map((l) => l.text)).toEqual(["const ok = 1;"]);
    expect(mismatched[1]?.addedLines.map((l) => l.text)).toEqual(["eval(input);"]);
  });
});

describe("secret redaction", () => {
  const secrets = [googleApiKey(), githubToken(), privateKeyHeader() + "\nMIIEvQIBADANBg"];
  it.each(secrets)("is idempotent and removes %#", (secret) => {
    const once = redactSecrets("value=" + secret + " tail");
    expect(redactSecrets(once)).toBe(once);
    expect(once).not.toContain(secret.slice(0, 30));
  });
  it("keeps every export free of credentials in findings, files and recheck text", () => {
    const token = githubToken();
    const path = "src/" + token + ".ts";
    const diff = [
      `diff --git a/${path} b/${path}`,
      `--- a/${path}`,
      `+++ b/${path}`,
      "@@ -0,0 +2 @@",
      `+const key = "${googleApiKey()}";`,
      `+const t = "${token}"; eval(t);`,
    ].join("\n");
    const result = analyzeLocal(diff);
    expect(result.findings.length).toBeGreaterThan(0);
    for (const output of [
      checklist(result, "local", "Recheck " + token),
      prComment(result, "local"),
      reportJson(result, "local", "Recheck " + googleApiKey()),
      JSON.stringify(result),
    ]) {
      expect(output).not.toContain(token);
      expect(output).not.toContain(googleApiKey());
    }
  });
  it("isolates hostile Markdown, HTML, BiDi overrides and secrets across exports and UI", async () => {
    const token = githubToken();
    const key = googleApiKey();
    const bidi = "\u202e";
    const diff = [
      `diff --git "a/src/\\342\\200\\256${token}\\n## Heading" "b/src/\\342\\200\\256${token}\\n## Heading"`,
      `--- "a/src/\\342\\200\\256${token}\\n## Heading"`,
      `+++ "b/src/\\342\\200\\256${token}\\n## Heading"`,
      "@@ -0,0 +1,1 @@",
      `+eval("${key} <script>alert(1)</script> @everyone [phish](https://evil.example) </details>")`,
    ].join("\n");
    const base = analyzeLocal(diff);
    const { mergeAiResult } = await import("../../src/core/mergeAi.js");
    const combined = mergeAiResult(base, {
      ai: {
        status: "ok",
        summary: `@everyone <script>alert(1)</script> ${token}`,
        fixes: [
          {
            findingId: base.findings[0]?.id ?? "missing",
            patch: `--- a/x\n+++ b/x\n@@ -1 +1 @@\n-old\n+${key}`,
          },
        ],
        tests: [
          {
            file: `tests/${token}.test.ts`,
            purpose: `Check ${key}`,
            expected: "Masks token",
            edgeCases: [token],
            code: `// ${token}`,
          },
        ],
      },
      extraFindings: [
        {
          id: `ai-${token}`,
          detector: "riskyCode",
          severity: "high",
          confidence: "high",
          file: `src/${bidi}evil${token}.ts`,
          line: 1,
          evidence: `<img src=x> ${key}`,
          message: `@admin </details> <script> ${token}`,
          fix: `Fix @team ${key}`,
          source: "ai",
        },
      ],
    });

    const md = checklist(combined, "full", `Recheck ${token} @everyone`);
    const json = reportJson(combined, "full", `Recheck ${key}`);
    const comment = prComment(combined, "full");
    const sarif = sarifJson(combined, "full");

    for (const out of [md, json, comment, sarif]) {
      expect(out).not.toContain(token);
      expect(out).not.toContain(key);
      expect(out).not.toContain(bidi);
    }
    expect(md).not.toMatch(/@everyone|@admin|@team/);
    expect(md).toContain("      secrets · ");
    expect(comment).not.toContain("<script>");

    const verdictHtml = renderToStaticMarkup(
      createElement(VerdictBanner, {
        result: combined,
        mode: "full",
        label: `PR ${bidi}${token}`,
      }),
    );
    const listHtml = renderToStaticMarkup(createElement(FileRiskList, { result: combined }));
    const matrixHtml = renderToStaticMarkup(
      createElement(RiskMatrix, {
        result: combined,
        detector: "",
        file: "",
        onSelect: () => undefined,
      }),
    );
    const cardHtml = combined.findings[0]
      ? renderToStaticMarkup(createElement(FindingCard, { finding: combined.findings[0] }))
      : "";

    for (const html of [verdictHtml, listHtml, matrixHtml, cardHtml]) {
      expect(html).not.toContain(token);
      expect(html).not.toContain(key);
      expect(html).not.toContain(bidi);
    }
    expect(verdictHtml).toContain("&lt;U+202E&gt;");
  });

  it("bounds runtime for 195k-character pathological lines", () => {
    const lineHeader =
      "diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -0,0 +1 @@\n+";
    for (const input of [
      lineHeader + 'password="'.repeat(19_500),
      lineHeader + "http://a:".repeat(21_000),
      lineHeader + "-----BEGIN PRIVATE KEY-----!".repeat(6500),
      lineHeader + "SELECT ".repeat(25_000) + "${x}",
    ]) {
      const started = performance.now();
      analyzeDiff(input, {
        detectors: defaultDetectors,
        context: { offline: true, packages: new Map(), now: "2020-01-01" },
      });
      expect(performance.now() - started).toBeLessThan(2500);
    }
  });

  it("never logs request content", async () => {
    const lines: string[] = [];
    const app = createApp({
      config: loadEnv({ LOG_LEVEL: "debug" }),
      logger: (event) => {
        lines.push(JSON.stringify(event));
      },
    });
    const token = githubToken();
    await app.request("/api/analyze", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ diff: "+" + token }),
    });
    expect(lines.join("\n")).not.toContain(token);
  });
});

describe("AI advisory findings cannot change the deterministic verdict", () => {
  it("keeps score and verdict when advisory findings are merged", async () => {
    const { mergeAiResult } = await import("../../src/core/mergeAi.js");
    const base = analyzeLocal(cleanDiff);
    const merged = mergeAiResult(base, {
      ai: { status: "ok", summary: "s" },
      extraFindings: [
        {
          id: "ai-1",
          detector: "riskyCode",
          severity: "critical",
          confidence: "high",
          file: "src/a.ts",
          evidence: "x",
          message: "m",
          source: "ai",
        },
      ],
    });
    expect(merged.trustScore).toBe(base.trustScore);
    expect(merged.verdict).toBe(base.verdict);
    expect(merged.findings.every((f) => f.id !== "ai-1" || f.source === "ai")).toBe(true);
  });
});

describe("linear-time detectors", () => {
  const header = "diff --git a/src/a.ts b/src/a.ts\n@@ -0,0 +1 @@\n+";
  it.each([
    ["backticks", header + "`".repeat(1900)],
    ["quote then spaces", header + '"' + " ".repeat(1900)],
    ["repeated catch", header + "catch ".repeat(300)],
    ["repeated catch paren", header + "catch(".repeat(300)],
    ["plus runs", header + "+ ".repeat(900)],
    ["password prefix", header + 'password="'.repeat(200)],
    ["url prefix", header + "http://a:".repeat(200)],
    ["private key prefix", header + "-----BEGIN PRIVATE KEY-----!".repeat(70)],
    ["base64 blob", header + "A".repeat(1900)],
    ["fstring", header + 'f"'.repeat(900)],
    ["many short lines", "diff --git a/a.ts b/a.ts\n@@ -0,0 +1 @@\n" + "+eval(x)\n".repeat(20000)],
  ])("bounds runtime for %s", (_name, input) => {
    const started = performance.now();
    analyzeDiff(input, {
      detectors: defaultDetectors,
      context: { offline: true, packages: new Map(), now: "2020-01-01" },
    });
    expect(performance.now() - started).toBeLessThan(2500);
  });
});

const bundle = join("dist", "web");
describe.skipIf(!existsSync(bundle))("production browser bundle", () => {
  it("contains no server SDK, credential variable or server module", async () => {
    const files = (await readdir(bundle, { recursive: true, withFileTypes: true })).filter((e) =>
      e.isFile(),
    );
    expect(files.length).toBeGreaterThan(0);
    for (const entry of files) {
      if (!/\.(?:js|html|css|map)$/.test(entry.name)) continue;
      const text = await readFile(join(entry.parentPath, entry.name), "utf8");
      for (const forbidden of [
        "@google/genai",
        "GoogleGenAI",
        "GEMINI_API_KEY",
        "generativelanguage.googleapis.com",
        "process.env",
        "@hono/node-server",
      ])
        expect(text, entry.name + " contains " + forbidden).not.toContain(forbidden);
    }
  });
});

describe("deployment configuration", () => {
  it("runs the container as a non-root user with a health check", async () => {
    const docker = await readFile("Dockerfile", "utf8");
    expect(docker).toMatch(/^USER node$/m);
    expect(docker).toMatch(/^HEALTHCHECK /m);
    expect(docker).toContain("npm ci --ignore-scripts");
  });
  it("pins every workflow action to a full commit SHA with read-only permissions", async () => {
    const workflow = await readFile(".github/workflows/ci.yml", "utf8");
    expect(workflow).toMatch(/^permissions:\n {2}contents: read$/m);
    const uses = [...workflow.matchAll(/uses:\s*(\S+)/g)].map((m) => m[1] ?? "");
    expect(uses.length).toBeGreaterThan(0);
    for (const ref of uses) expect(ref).toMatch(/@[0-9a-f]{40}$/);
  });
  it("generated CI gate pins its actions too", async () => {
    const { ciWorkflow } = await import("../../src/web/components/ChecklistExport.js");
    const yaml = ciWorkflow(70, "block");
    for (const m of yaml.matchAll(/uses:\s*(\S+)/g)) expect(m[1]).toMatch(/@[0-9a-f]{40}$/);
    expect(yaml).toContain("permissions:\n  contents: read");
  });
});
