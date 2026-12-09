// Built with Antigravity IDE
import { deprecatedModelData, type DeprecatedModel } from "../data/deprecatedModels.js";
import { isDocPath } from "../diff/pathClassifier.js";
import type { Confidence, Detector, DiffFile, Finding, Severity } from "../types.js";
import { capFindings, createFinding } from "./findings.js";
import { scannableLines } from "./text.js";

const MODEL_TOKEN = /gemini-[a-z0-9][a-z0-9.-]*/gi;
const WARNING_WINDOW_DAYS = 90;
const MS_PER_DAY = 86_400_000;

const MODELS = new Map(deprecatedModelData.entries.map((entry) => [entry.model, entry]));

interface Rating {
  severity: Severity;
  confidence: Confidence;
}

function trimPunctuation(token: string): string {
  let end = token.length;
  while (token[end - 1] === "." || token[end - 1] === "-") end -= 1;
  return token.slice(0, end);
}

function rate({ shutdownDate }: DeprecatedModel, now: string, isDoc: boolean): Rating {
  if (shutdownDate === null) return { severity: "medium", confidence: "medium" };
  const daysLeft = (Date.parse(shutdownDate) - Date.parse(now.slice(0, 10))) / MS_PER_DAY;
  if (daysLeft <= 0) {
    return isDoc
      ? { severity: "low", confidence: "medium" }
      : { severity: "high", confidence: "high" };
  }
  return daysLeft <= WARNING_WINDOW_DAYS
    ? { severity: "medium", confidence: "high" }
    : { severity: "low", confidence: "medium" };
}

function describe({ model, shutdownDate, replacement, behavior, note }: DeprecatedModel): string {
  const event = behavior === "rerouted" ? "rerouting" : "shutdown";
  const timing = shutdownDate === null ? "routed automatically" : `${event} date ${shutdownDate}`;
  const detail = note === undefined ? "" : ` ${note}`;
  return `Model ${model} is deprecated (${timing}). Replacement: ${replacement}. Quality, latency and cost can change.${detail}`;
}

function scanFile(file: DiffFile, now: string): Finding[] {
  const isDoc = isDocPath(file.path);
  return scannableLines(file).flatMap(({ line, text }) =>
    [...text.matchAll(MODEL_TOKEN)].flatMap(([token]) => {
      const entry = MODELS.get(trimPunctuation(token).toLowerCase());
      if (!entry) return [];
      return createFinding("deprecatedModels", {
        rule: entry.model,
        file: file.path,
        line,
        ...rate(entry, now, isDoc),
        evidence: text,
        message: describe(entry),
        fix: `Replace ${entry.model} with ${entry.replacement}, then re-check output quality, latency and cost.`,
      });
    }),
  );
}

export const deprecatedModelsDetector: Detector = {
  id: "deprecatedModels",
  run(files, ctx) {
    return capFindings(files.flatMap((file) => scanFile(file, ctx.now)));
  },
};
