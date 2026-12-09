// Built with Antigravity IDE
import { describe, expect, it } from "vitest";
import { decideVerdict } from "../../src/core/scoring/verdict.js";
import { makeFinding } from "../fixtures/findings.js";

const critical = (confidence: "high" | "medium" | "low") =>
  makeFinding({ severity: "critical", confidence });

describe("decideVerdict", () => {
  it("merges with no findings", () => {
    expect(decideVerdict([], 100)).toBe("merge");
  });

  it.each(["high", "medium"] as const)("blocks a critical finding at %s confidence", (level) => {
    expect(decideVerdict([critical(level)], 100)).toBe("block");
  });

  it("does not block a low-confidence critical finding", () => {
    expect(decideVerdict([critical("low")], 84)).toBe("merge");
  });

  it("reviews below a score of 60", () => {
    expect(decideVerdict([], 59)).toBe("review");
  });

  it("merges at exactly 60", () => {
    expect(decideVerdict([], 60)).toBe("merge");
  });

  it("reviews any high finding", () => {
    const finding = makeFinding({ severity: "high", confidence: "low" });
    expect(decideVerdict([finding], 92)).toBe("review");
  });

  it("merges medium findings with a good score", () => {
    expect(decideVerdict([makeFinding()], 92)).toBe("merge");
  });

  it.each(["critical", "high"] as const)("ignores ai findings of %s severity", (severity) => {
    expect(decideVerdict([makeFinding({ severity, source: "ai" })], 100)).toBe("merge");
  });
});
