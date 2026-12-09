// Built with Antigravity IDE
import { describe, expect, it } from "vitest";
import { createEmptyContext } from "../../../src/core/context.js";
import { deprecatedModelData } from "../../../src/core/data/deprecatedModels.js";
import { deprecatedModelsDetector } from "../../../src/core/detectors/deprecatedModels.js";
import { buildFiles } from "../../fixtures/diffBuilder.js";

const scan = (line: string, now = "2026-12-08T00:00:00.000Z", path = "src/ai.ts") =>
  deprecatedModelsDetector.run(buildFiles([{ path, addedLines: [line] }]), createEmptyContext(now));

describe("deprecatedModels detector", () => {
  it("rates a model past its shutdown date high", () => {
    const [finding] = scan('model: "gemini-2.0-flash"');
    expect(finding).toMatchObject({ severity: "high", confidence: "high", line: 1 });
    expect(finding?.message).toMatch(/2026-06-01.*gemini-3\.6-flash.*latency and cost/);
    expect(finding?.fix).toContain("gemini-3.6-flash");
  });

  it("treats the shutdown day itself as passed", () => {
    expect(scan("gemini-2.0-flash", "2026-06-01T12:00:00Z")).toMatchObject([{ severity: "high" }]);
  });

  it("explains rerouting and its note", () => {
    const [finding] = scan("gemini-2.5-pro");
    expect(finding?.message).toMatch(/rerouting date 2026-12-01.*billing/);
  });

  it.each([
    ["2026-12-15", "medium", "high"],
    ["2026-12-16", "medium", "high"],
    ["2026-12-14", "low", "medium"],
  ])("applies the 90 day boundary at %s", (day, severity, confidence) => {
    expect(scan("gemini-2.5-flash-image", `${day}T00:00:00Z`)).toMatchObject([
      { severity, confidence },
    ]);
  });

  it("rates a distant shutdown low", () => {
    expect(scan("gemini-3.1-flash-lite")).toMatchObject([{ severity: "low" }]);
  });

  it("rates a dateless reroute medium", () => {
    const [finding] = scan("gemini-3.7-flash");
    expect(finding).toMatchObject({ severity: "medium", confidence: "medium" });
    expect(finding?.message).toContain("routed automatically");
  });

  it("downgrades a passed model in documentation", () => {
    expect(scan("use gemini-2.0-flash", undefined, "docs/ai.md")).toMatchObject([
      { severity: "low", confidence: "medium" },
    ]);
  });

  it("matches the whole token only", () => {
    expect(scan("gemini-2.5-flash-lite gemini-2.0-flash-exp")).toEqual([]);
  });

  it("trims trailing punctuation and ignores case", () => {
    expect(scan("Moved off Gemini-2.0-Flash-.")).toHaveLength(1);
  });

  it("matches an id with a models/ prefix", () => {
    expect(scan('"models/gemini-3-pro-preview"')).toHaveLength(1);
  });

  it("ignores unknown models", () => {
    expect(scan("gemini-9.9-ultra")).toEqual([]);
  });

  it("recognizes the documented 3.5 Flash reroute", () => {
    expect(scan("gemini-3.5-flash")[0]?.message).toContain("Replacement: gemini-3.6-flash");
  });

  it("holds a valid date and a replacement for every entry", () => {
    for (const { shutdownDate, replacement } of deprecatedModelData.entries) {
      expect(replacement).not.toBe("");
      if (shutdownDate === null) continue;
      expect(new Date(shutdownDate).toISOString().slice(0, 10)).toBe(shutdownDate);
    }
    expect(deprecatedModelData.entries).toHaveLength(13);
  });
});
