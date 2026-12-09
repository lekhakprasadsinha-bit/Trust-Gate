// Built with Antigravity IDE
import type { ReviewOutput } from "../../core/mergeAi.js";
import type { AnalysisResult, DiffFile } from "../../core/types.js";
export interface AiReviewer {
  isAvailable(): boolean;
  review: (
    input: { files: DiffFile[]; result: AnalysisResult },
    reserveFallback?: () => boolean,
    requestSignal?: AbortSignal,
  ) => Promise<ReviewOutput>;
}
export function createDisabledReviewer(): AiReviewer {
  return {
    isAvailable: () => false,
    review: () => Promise.resolve({ ai: { status: "skipped" }, extraFindings: [] }),
  };
}
