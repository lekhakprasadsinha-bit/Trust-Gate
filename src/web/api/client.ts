// Built with Antigravity IDE
import { z } from "zod";
import { analyzeParsedDiff } from "../../core/analyze.js";
import { parseDiff } from "../../core/diff/parseDiff.js";
import { DiffParseError } from "../../core/diff/errors.js";
import { defaultDetectors } from "../../core/detectors/index.js";
import { createEmptyContext } from "../../core/context.js";
import type { AnalysisResult } from "../../core/types.js";
export type Mode = "local" | "rules" | "full";
export const maxChars = 200000;
export class ReviewError extends Error {}
const detector = z.enum([
  "secrets",
  "packages",
  "agentRules",
  "deprecatedModels",
  "missingTests",
  "riskyCode",
  "prSize",
]);
const finding = z.object({
  id: z.string(),
  detector,
  severity: z.enum(["critical", "high", "medium", "low"]),
  confidence: z.enum(["high", "medium", "low"]),
  file: z.string(),
  line: z.number().int().positive().optional(),
  evidence: z.string(),
  message: z.string(),
  fix: z.string().optional(),
  source: z.enum(["rule", "ai"]),
});
const resultSchema = z.object({
  verdict: z.enum(["merge", "review", "block"]),
  trustScore: z.number().int().min(0).max(100),
  files: z.array(
    z.object({ path: z.string(), riskScore: z.number(), reasons: z.array(z.string()) }),
  ),
  findings: z.array(finding),
  ai: z.object({
    status: z.enum(["ok", "skipped", "unavailable"]),
    summary: z.string().optional(),
    fixes: z.array(z.object({ findingId: z.string(), patch: z.string() })).optional(),
    tests: z
      .array(
        z.object({
          file: z.string(),
          code: z.string(),
          findingId: z.string().optional(),
          purpose: z.string().optional(),
          expected: z.string().optional(),
          edgeCases: z.array(z.string()).optional(),
        }),
      )
      .optional(),
  }),
  meta: z.object({
    durationMs: z.number().nonnegative(),
    detectorsRun: z.array(detector),
    analyzedAt: z.string(),
  }),
});
function isResult(value: unknown): value is AnalysisResult {
  return resultSchema.safeParse(value).success;
}
export function validatedFiles(diff: string) {
  if (diff.length > maxChars) throw new ReviewError("Diff exceeds 200,000 characters.");
  if (!diff.trim()) throw new ReviewError("Paste a unified diff or choose a sample.");
  try {
    const files = parseDiff(diff);
    if (files.length) return files;
  } catch (error) {
    if (error instanceof DiffParseError) throw new ReviewError("Review up to 300 files at a time.");
    throw error;
  }
  throw new ReviewError("No changed files found. Check the unified diff headers.");
}
export function analyzeLocal(diff: string) {
  return analyzeParsedDiff(validatedFiles(diff), {
    context: createEmptyContext(),
    detectors: defaultDetectors,
  });
}
async function request(path: string, init: RequestInit) {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new ReviewError("Network connection failed. Check your connection and retry.");
  }
  if (!response.ok) {
    const message =
      response.status === 429
        ? "Request limit reached. Try again shortly."
        : response.status >= 500
          ? "Analysis server unavailable. Try again later."
          : "The server could not accept this request.";
    throw new ReviewError(message);
  }
  try {
    const data: unknown = await response.json();
    return data;
  } catch {
    throw new ReviewError("The server returned an unreadable response.");
  }
}
export async function analyze(diff: string, mode: Mode, signal: AbortSignal) {
  if (mode === "local") return analyzeLocal(diff);
  validatedFiles(diff);
  const data = await request("/api/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ diff, mode }),
    signal,
  });
  if (!isResult(data)) throw new ReviewError("The server returned an invalid analysis.");
  return data;
}
export async function capabilities(signal: AbortSignal) {
  const value = await request("/api/capabilities", { signal });
  return z.object({ aiAvailable: z.boolean(), npmLookups: z.boolean() }).parse(value);
}
export function validateUpload(file: Pick<File, "name" | "size">) {
  if (!/\.(diff|patch)$/i.test(file.name)) throw new ReviewError("Choose a .diff or .patch file.");
  if (file.size > maxChars * 4)
    throw new ReviewError("File is too large for a 200,000-character diff.");
}
export function latestRequest() {
  let current: AbortController | undefined;
  return {
    begin() {
      current?.abort();
      current = new AbortController();
      return current.signal;
    },
    cancel() {
      current?.abort();
      current = undefined;
    },
    active() {
      return Boolean(current);
    },
  };
}
