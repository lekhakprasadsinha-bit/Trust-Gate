// Built with Antigravity IDE
import { createHash } from "node:crypto";
import { z } from "zod";
import { redactSecrets } from "../../core/redact.js";
import type { Finding } from "../../core/types.js";
import type { ReviewOutput } from "../../core/mergeAi.js";
import { safePath, type buildReviewContext } from "./reviewPrompt.js";
const field = (max: number) => z.string().trim().min(1).max(max).transform(redactSecrets);
const schema = z.strictObject({
  summary: field(1800),
  findings: z
    .array(
      z.strictObject({
        file: z.string().max(300),
        line: z.number().int().positive().optional(),
        severity: z.enum(["low", "medium", "high", "critical"]),
        confidence: z.enum(["low", "medium", "high"]),
        message: field(600),
        evidence: field(400),
        fix: field(600),
        patch: field(8000).optional(),
      }),
    )
    .max(12),
  fixes: z.array(z.strictObject({ reference: z.string().max(32), patch: field(8000) })).max(12),
  tests: z
    .array(
      z.strictObject({
        file: z.string().max(300),
        proposed: z.boolean(),
        reference: z.string().max(32).optional(),
        purpose: field(480).optional(),
        expected: field(480).optional(),
        edgeCases: z.array(field(240)).max(6).optional(),
        code: field(8000),
      }),
    )
    .max(6),
});
function invalid(): never {
  throw new Error("Invalid review output");
}
function checkedPatch(patch: string, path: string) {
  const [oldPath, newPath, ...body] = patch.replaceAll("\r\n", "\n").split("\n");
  if (
    oldPath !== "--- a/" + path ||
    newPath !== "+++ b/" + path ||
    !body[0]?.startsWith("@@ ") ||
    !body.every(
      (line) =>
        /^@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@/.test(line) ||
        (/^[ +-]/.test(line) && !line.startsWith("--- ") && !line.startsWith("+++ ")),
    )
  )
    invalid();
  if (!safePath(path)) invalid();
  return patch;
}
export function parseReviewOutput(
  raw: string,
  context: ReturnType<typeof buildReviewContext>,
): ReviewOutput {
  if (raw.length > 32000) invalid();
  const data = schema.parse(JSON.parse(raw));
  const files = new Map(context.excerpts.map((f) => [f.file, f]));
  const unique = new Map<string, Finding>();
  const fixes: NonNullable<ReviewOutput["ai"]["fixes"]> = [];
  for (const item of data.findings) {
    const file = files.get(item.file);
    if (!file || (item.line !== undefined && !file.lines.some((l) => l.line === item.line)))
      invalid();
    const id =
      "ai-" +
      createHash("sha256")
        .update(JSON.stringify([item.file, item.line, item.message]))
        .digest("hex")
        .slice(0, 24);
    if (unique.has(id)) continue;
    unique.set(id, {
      id,
      source: "ai",
      detector: "riskyCode",
      file: item.file,
      ...(item.line !== undefined && { line: item.line }),
      severity: item.severity,
      confidence: item.confidence,
      evidence: item.evidence,
      message: item.message,
      fix: item.fix,
    });
    if (item.patch) fixes.push({ findingId: id, patch: checkedPatch(item.patch, item.file) });
  }
  for (const fix of data.fixes) {
    const rule = context.references.get(fix.reference);
    if (!rule) invalid();
    fixes.push({ findingId: rule.id, patch: checkedPatch(fix.patch, rule.file) });
  }
  const tests = data.tests.map(
    ({ file, code, proposed, reference, purpose, expected, edgeCases }) => {
      if (
        !safePath(file) ||
        (!files.has(file) && (!proposed || !/\.(?:spec|test)\.[cm]?[jt]sx?$/.test(file)))
      )
        invalid();
      const rule = reference && context.references.get(reference);
      if (reference !== undefined && !rule) invalid();
      return {
        file,
        code,
        ...(rule && { findingId: rule.id }),
        ...(purpose && { purpose }),
        ...(expected && { expected }),
        ...(edgeCases && { edgeCases }),
      };
    },
  );
  return {
    extraFindings: [...unique.values()],
    ai: {
      status: "ok",
      summary: (context.partial ? "Partial review of selected excerpts. " : "") + data.summary,
      fixes,
      tests,
    },
  };
}
