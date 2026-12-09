// Built with Antigravity IDE
import { defaultDetectors } from "../../core/detectors/index.js";
import { deprecatedModelData } from "../../core/data/deprecatedModels.js";
import type { AnalysisDeps } from "../services/analysisService.js";
export function capabilities({ config, reviewer }: AnalysisDeps) {
  return {
    aiAvailable: reviewer.isAvailable(),
    npmLookups: config.NPM_LOOKUP_ENABLED,
    limits: { maxDiffChars: 200000, maxFiles: 300 },
    detectors: defaultDetectors.map((d) => d.id),
    modelListUpdated: deprecatedModelData.lastUpdated,
  };
}
