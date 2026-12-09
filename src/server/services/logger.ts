// Built with Antigravity IDE
import type { Env } from "../config/env.js";
import type { AnalysisResult, DetectorId } from "../../core/types.js";
import { defaultDetectors } from "../../core/detectors/index.js";
type Level = Env["LOG_LEVEL"];
const rank = { debug: 0, info: 1, warn: 2, error: 3 };
const severity = { debug: "DEBUG", info: "INFO", warn: "WARNING", error: "ERROR" };
type Event = { requestId: string } & (
  | { message: "request"; status: number; durationMs: number }
  | { message: "error"; errorName: string }
  | {
      message: "analysis";
      mode: "full" | "rules";
      verdict: AnalysisResult["verdict"];
      trustScore: number;
      fileCount: number;
      findingCounts: Partial<Record<DetectorId, number>>;
      durationMs: number;
      aiStatus: AnalysisResult["ai"]["status"];
      npmLookups: number;
      cacheHits: number;
    }
);
export function createLogger({
  level,
  write,
  now = Date.now,
}: {
  level: Level;
  write: (line: string) => void;
  now?: () => number;
}) {
  return (event: Event, priority: Level = event.message === "error" ? "error" : "info") => {
    if (rank[priority] < rank[level]) return;
    let fields: object;
    if (event.message === "request")
      fields = { status: event.status, durationMs: event.durationMs };
    else if (event.message === "error")
      fields = {
        errorName: [
          "Error",
          "TypeError",
          "RangeError",
          "SyntaxError",
          "AbortError",
          "ReviewTimeout",
          "ReviewUnavailable",
          "ReviewRejected",
          "ReviewInvalid",
        ].includes(event.errorName)
          ? event.errorName
          : "Error",
      };
    else {
      const { mode, verdict, trustScore, fileCount, durationMs, aiStatus, npmLookups, cacheHits } =
        event;
      const findingCounts = Object.fromEntries(
        defaultDetectors
          .filter((d) => typeof event.findingCounts[d.id] === "number")
          .map((d) => [d.id, event.findingCounts[d.id]]),
      );
      fields = {
        mode,
        verdict,
        trustScore,
        fileCount,
        durationMs,
        aiStatus,
        npmLookups,
        cacheHits,
        findingCounts,
      };
    }
    write(
      JSON.stringify({
        severity: severity[priority],
        message: event.message,
        timestamp: new Date(now()).toISOString(),
        requestId: event.requestId,
        ...fields,
      }) + "\n",
    );
  };
}
export type Logger = ReturnType<typeof createLogger>;
