// Built with Antigravity IDE
import { createReadStream } from "node:fs";
import { realpath, stat } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { analyzeParsedDiff } from "../core/analyze.js";
import { createEmptyContext } from "../core/context.js";
import { defaultDetectors } from "../core/detectors/index.js";
import { parseDiff } from "../core/diff/parseDiff.js";
import { DiffParseError } from "../core/diff/errors.js";
import { redactSecrets } from "../core/redact.js";
import type { AnalysisResult } from "../core/types.js";

const help = `TrustGate offline diff scanner
Usage: npm run --silent scan -- [--file PATH | --stdin] [--format text|json] [--fail-on block|review] [--min-score N]
  --file PATH    Read a UTF-8 unified diff from a regular file.
  --stdin        Read a piped UTF-8 diff (default).
  --format       Print human-readable text (default) or an AnalysisResult JSON object.
  --fail-on      Fail on block (default), or on review and block.
  --min-score N  Also fail when the Trust Score is below N (0-100).
  --help, -h     Show this help.
Exit codes: 0 acceptable, 1 policy violation, 2 invalid input or operational error.
Reads .trustgateignore from the working directory. Offline package existence is unverified.`;
class InputError extends Error {}
type Source = AsyncIterable<unknown>;
interface IO {
  stdin: Source;
  out: (text: string) => void;
  err: (text: string) => void;
  cwd: string;
  interactive?: boolean;
}
async function bounded(source: Source, limit: number) {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let text = "",
    bytes = 0;
  for await (const chunk of source) {
    if (!(chunk instanceof Uint8Array)) throw new InputError("Expected UTF-8 bytes.");
    bytes += chunk.length;
    if (bytes > limit * 4) throw new InputError("Input exceeds the size limit.");
    text += decoder.decode(chunk, { stream: true });
    if (text.length > limit) throw new InputError("Input exceeds the size limit.");
  }
  return text + decoder.decode();
}
async function readFile(path: string, limit: number) {
  const target = await realpath(path);
  if (/^\.env(?:\.|$)/i.test(basename(target)))
    throw new InputError("Environment files are not accepted.");
  const info = await stat(target);
  if (!info.isFile() || info.size > limit * 4)
    throw new InputError("Expected a bounded regular file.");
  return bounded(createReadStream(target), limit);
}
async function ignoreRules(cwd: string) {
  let content: string;
  try {
    content = await readFile(resolve(cwd, ".trustgateignore"), 16000);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return [];
    throw error;
  }
  const rules = content
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s && !s.startsWith("#"));
  if (
    rules.some(
      (rule) =>
        !rule
          .replace(/\/$/, "")
          .split("/")
          .every((part) => /^[\w.-]+$/.test(part) && part !== "." && part !== ".."),
    )
  )
    throw new InputError("Invalid ignore rule. Use literal repository-relative paths.");
  return rules;
}
function safe(value: string) {
  return redactSecrets(value).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ");
}
function human(result: AnalysisResult) {
  const lines = [
    result.verdict.toUpperCase() + " | Trust Score " + String(result.trustScore) + "/100",
    "Offline rules; external package existence is unverified.",
    result.meta.detectorsRun.join(", "),
    (["critical", "high", "medium", "low"] as const)
      .map((s) => s + " " + String(result.findings.filter((f) => f.severity === s).length))
      .join(" | "),
  ];
  for (const f of result.findings)
    lines.push(
      "",
      f.severity +
        " · " +
        f.detector +
        " · " +
        safe(f.file) +
        (f.line === undefined ? "" : ":" + String(f.line)),
      safe(f.message),
      "Evidence: " + safe(f.evidence),
      "Action: " + safe(f.fix ?? "Review manually."),
    );
  return lines.join("\n");
}
/** Runs the offline CLI policy gate against a diff file or stdin stream and returns exit code 0, 1, or 2. */
export async function scan(args: string[], io: IO): Promise<number> {
  try {
    let values;
    try {
      ({ values } = parseArgs({
        args,
        strict: true,
        options: {
          file: { type: "string" },
          stdin: { type: "boolean" },
          format: { type: "string", default: "text" },
          "fail-on": { type: "string", default: "block" },
          "min-score": { type: "string" },
          help: { type: "boolean", short: "h" },
        },
      }));
    } catch {
      throw new InputError("Invalid arguments. Use --help.");
    }
    if (values.help) {
      io.out(help);
      return 0;
    }
    if (
      (values.file !== undefined && (!values.file || values.stdin)) ||
      !["json", "text"].includes(values.format) ||
      !["review", "block"].includes(values["fail-on"]) ||
      (values["min-score"] !== undefined && !/^(?:100|[1-9]?\d)$/.test(values["min-score"]))
    )
      throw new InputError("Invalid options. Use --help.");
    if (!values.file && io.interactive) throw new InputError("Pipe a diff or specify --file.");
    const diff = values.file
      ? await readFile(resolve(io.cwd, values.file), 200000)
      : await bounded(io.stdin, 200000);
    if (
      !/^(?:@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@|(?:new file|deleted file|old|new) mode [0-7]{6}\r?$|(?:rename|copy) (?:from|to) |Binary files |GIT binary patch\r?$)/m.test(
        diff,
      )
    )
      throw new InputError("Expected unified diff hunks or file metadata.");
    const parsed = parseDiff(diff);
    if (!parsed.length || parsed.some((f) => !f.path))
      throw new InputError("Expected a nonempty unified diff.");
    const ignored = await ignoreRules(io.cwd);
    const hasTraversal = (path: string) => /[\\\0]|(?:^|\/)\.\.?(?:\/|$)/.test(path);
    const files = parsed.filter(
      (f) =>
        hasTraversal(f.path) ||
        !ignored.some((rule) => (rule.endsWith("/") ? f.path.startsWith(rule) : f.path === rule)),
    );
    if (files.length < parsed.length)
      io.err(
        "Ignored " + String(parsed.length - files.length) + " file(s) under explicit ignore rules.",
      );
    const result = analyzeParsedDiff(files, {
      detectors: defaultDetectors,
      context: createEmptyContext(),
    });
    if (values.format === "json") {
      io.out(
        JSON.stringify(result, (_key, value: unknown) =>
          typeof value === "string" ? safe(value) : value,
        ),
      );
      io.err("Offline scan: external package existence is unverified.");
    } else io.out(human(result));
    if (result.verdict === "review") io.err("Warning: manual review recommended.");
    const minScore = values["min-score"] === undefined ? 0 : Number(values["min-score"]);
    if (result.trustScore < minScore)
      io.err(
        "Trust Score " +
          String(result.trustScore) +
          " is below the minimum of " +
          String(minScore) +
          ".",
      );
    return result.verdict === "block" ||
      (result.verdict === "review" && values["fail-on"] === "review") ||
      result.trustScore < minScore
      ? 1
      : 0;
  } catch (error) {
    io.err(
      error instanceof InputError
        ? error.message
        : error instanceof DiffParseError
          ? "Diff exceeds the supported file count."
          : "Unable to read or analyze the input.",
    );
    return 2;
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = await scan(process.argv.slice(2), {
    stdin: process.stdin,
    interactive: process.stdin.isTTY,
    cwd: process.cwd(),
    out: (line) => {
      process.stdout.write(line + "\n");
    },
    err: (line) => {
      process.stderr.write(line + "\n");
    },
  });
}
