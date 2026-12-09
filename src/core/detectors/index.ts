// Built with Antigravity IDE
import type { Detector } from "../types.js";
import { agentRulesDetector } from "./agentRules.js";
import { deprecatedModelsDetector } from "./deprecatedModels.js";
import { missingTestsDetector } from "./missingTests.js";
import { packagesDetector } from "./packages.js";
import { prSizeDetector } from "./prSize.js";
import { riskyCodeDetector } from "./riskyCode.js";
import { secretsDetector } from "./secrets.js";

export function ensureUniqueDetectorIds(detectors: readonly Detector[]): readonly Detector[] {
  const seen = new Set<string>();
  for (const { id } of detectors) {
    if (seen.has(id)) throw new Error(`Duplicate detector id: ${id}`);
    seen.add(id);
  }
  return detectors;
}

export const defaultDetectors: readonly Detector[] = ensureUniqueDetectorIds([
  secretsDetector,
  packagesDetector,
  agentRulesDetector,
  deprecatedModelsDetector,
  missingTestsDetector,
  riskyCodeDetector,
  prSizeDetector,
]);
