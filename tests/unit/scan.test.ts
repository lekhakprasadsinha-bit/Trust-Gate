// Built with Antigravity IDE
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Readable } from "node:stream";
import { afterEach, beforeEach, expect, it } from "vitest";
import { scan } from "../../src/cli/scan.js";
import { cleanDiff, riskyDiff } from "../../src/web/samples/diffs.js";
import { googleApiKey } from "../fixtures/fakeSecrets.js";
let cwd: string;
beforeEach(async () => {
  cwd = await mkdtemp(join(tmpdir(), "trustgate-cli-"));
});
afterEach(async () => {
  await rm(cwd, { recursive: true, force: true });
});
async function run(args: string[], text = cleanDiff) {
  const output: string[] = [],
    errors: string[] = [];
  const code = await scan(args, {
    cwd,
    stdin: Readable.from([Buffer.from(text)]),
    out: (s) => output.push(s),
    err: (s) => errors.push(s),
  });
  return { code, out: output.join("\n"), err: errors.join("\n") };
}
function diff(path: string, line: string) {
  return "diff --git a/" + path + " b/" + path + "\n@@ -0,0 +1 @@\n+" + line;
}
it("describes usage", async () => {
  expect(await run(["--help"])).toMatchObject({ code: 0 });
  expect((await run(["-h"])).out).toContain("--fail-on");
});
it.each([
  ["--bad"],
  ["--format", "yaml"],
  ["--fail-on", "never"],
  ["--file"],
  ["--file", "x", "--stdin"],
])("rejects invalid args %s", async (...args) => {
  expect((await run(args)).code).toBe(2);
});
it("reads a regular file and emits clean JSON", async () => {
  await writeFile(join(cwd, "changes.diff"), cleanDiff);
  const r = await run(["--file", "changes.diff", "--format", "json"], "");
  expect(r.code).toBe(0);
  expect(JSON.parse(r.out)).toMatchObject({ verdict: "merge", trustScore: 100 });
  expect(r.err).toContain("unverified");
});
it("reads stdin and reports block with safe evidence", async () => {
  const r = await run(
    ["--stdin"],
    riskyDiff + "\n" + diff("x.ts", googleApiKey() + String.fromCodePoint(27) + "[31m"),
  );
  expect(r.code).toBe(1);
  expect(r.out).toContain("BLOCK");
  expect(r.out).toContain("Action:");
  expect(r.out).toContain("[REDACTED:");
  expect(r.out).not.toContain(googleApiKey());
  expect(r.out).not.toContain(String.fromCodePoint(27));
});
it("warns on REVIEW and enforces the stricter policy", async () => {
  const input = diff("x.ts", "eval(input);");
  const normal = await run([], input);
  expect(normal.code).toBe(0);
  expect(normal.err).toContain("Warning");
  expect((await run(["--fail-on", "review"], input)).code).toBe(1);
});
it.each(["", "not a diff", "diff --git a/x b/x", "x".repeat(200001)])(
  "rejects malformed or oversized input %#",
  async (input) => {
    expect((await run([], input)).code).toBe(2);
  },
);
it("fails safely on missing files", async () => {
  expect(await run(["--file", "private-file"])).toMatchObject({ code: 2, out: "" });
  expect((await run(["--file", "private-file"])).err).not.toContain(cwd);
});
it("applies root-relative directory and exact file rules", async () => {
  await writeFile(join(cwd, ".trustgateignore"), "# examples\nsamples/\nexample.ts\n");
  const input = [
    "samples/a.ts",
    "example.ts",
    "samples-other/a.ts",
    "prod/example.ts",
    "samples/../prod.ts",
  ]
    .map((p) => diff(p, googleApiKey()))
    .join("\n");
  const r = await run(["--format", "json"], input);
  expect(r.code).toBe(1);
  expect(r.err).toContain("Ignored 2");
  expect(r.out).not.toContain(googleApiKey());
  expect(r.out).toContain("prod/example.ts");
});
it("rejects wildcard ignore rules", async () => {
  await writeFile(join(cwd, ".trustgateignore"), "*");
  expect((await run([])).code).toBe(2);
});
it("caps files before ignoring them", async () => {
  const input = Array.from({ length: 301 }, (_, i) => diff(String(i) + ".md", "ok")).join("\n");
  expect((await run([], input)).code).toBe(2);
});
