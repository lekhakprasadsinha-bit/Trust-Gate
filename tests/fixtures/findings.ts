// Built with Antigravity IDE
import type { Finding } from "../../src/core/types.js";

export function makeFinding(overrides: Partial<Finding> = {}): Finding {
  return {
    id: "finding-1",
    detector: "riskyCode",
    severity: "medium",
    confidence: "high",
    file: "src/a.ts",
    evidence: "evidence",
    message: "message",
    source: "rule",
    ...overrides,
  };
}
