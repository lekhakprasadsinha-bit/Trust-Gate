// Built with Antigravity IDE
import { ReviewFailure } from "./reviewGeneration.js";
import { parseDiff } from "../../core/diff/parseDiff.js";
import { DiffParseError } from "../../core/diff/errors.js";
import { analyzeParsedDiff } from "../../core/analyze.js";
import { mergeAiResult } from "../../core/mergeAi.js";
import { collectPackageRefs } from "../../core/detectors/packages.js";
import { defaultDetectors } from "../../core/detectors/index.js";
import type { DetectorId, PackageLookup } from "../../core/types.js";
import type { Env } from "../config/env.js";
import { FixedWindowLimiter } from "../lib/fixedWindowLimiter.js";
import type { AiReviewer } from "./aiReviewer.js";
import type { Logger } from "./logger.js";
import { lookupStats, type Registry } from "./npmRegistry.js";
export class ServiceError extends Error {
  constructor(readonly code: "NO_DIFF" | "TOO_MANY_FILES") {
    super(code);
  }
}
export interface AnalysisDeps {
  config: Env;
  registry: Registry;
  reviewer: AiReviewer;
  logger: Logger;
  now: () => number;
}
export function createAnalysisService({ config, registry, reviewer, logger, now }: AnalysisDeps) {
  const limiter = new FixedWindowLimiter({
    limit: config.AI_GLOBAL_PER_MINUTE,
    windowMs: 60000,
    maxKeys: 1,
    now,
  });
  return {
    async analyze({
      diff,
      mode,
      requestId,
      signal,
    }: {
      diff: string;
      mode: "full" | "rules";
      requestId: string;
      signal?: AbortSignal;
    }) {
      const start = now();
      let files;
      try {
        files = parseDiff(diff);
      } catch (error) {
        if (error instanceof DiffParseError) throw new ServiceError(error.code);
        throw error;
      }
      if (!files.length) throw new ServiceError("NO_DIFF");
      const names = [
        ...new Set(
          collectPackageRefs(files)
            .filter((ref) => !ref.local)
            .map((ref) => ref.name),
        ),
      ];
      const offline = !config.NPM_LOOKUP_ENABLED;
      const packages = offline
        ? new Map<string, PackageLookup>()
        : await registry.lookupMany(names);
      let result = analyzeParsedDiff(files, {
        detectors: defaultDetectors,
        context: { packages, offline, now: new Date(start).toISOString() },
      });
      if (mode === "full") {
        if (signal?.aborted) result.ai = { status: "skipped" };
        else if (!reviewer.isAvailable()) result.ai = { status: "unavailable" };
        else if (!limiter.hit("global").allowed)
          result.ai = {
            status: "skipped",
            summary: "AI review is temporarily at capacity; rule-based results are complete.",
          };
        else
          try {
            result = mergeAiResult(
              result,
              await reviewer.review(
                structuredClone({ files, result }),
                () => limiter.hit("global").allowed,
                signal,
              ),
            );
          } catch (error) {
            logger({
              message: "error",
              requestId,
              errorName: error instanceof ReviewFailure ? error.category : "Error",
            });
            result.ai = { status: "unavailable" };
          }
      }
      const findingCounts: Partial<Record<DetectorId, number>> = {};
      for (const { detector } of result.findings)
        findingCounts[detector] = (findingCounts[detector] ?? 0) + 1;
      logger({
        message: "analysis",
        requestId,
        mode,
        verdict: result.verdict,
        trustScore: result.trustScore,
        fileCount: files.length,
        findingCounts,
        durationMs: now() - start,
        aiStatus: result.ai.status,
        ...(lookupStats.get(packages) ?? { npmLookups: 0, cacheHits: 0 }),
      });
      return result;
    },
  };
}
