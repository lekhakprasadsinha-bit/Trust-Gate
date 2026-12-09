// Built with Antigravity IDE
import { createElement, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { useAnalyze } from "../../src/web/hooks/useAnalyze.js";
import { cleanDiff } from "../../src/web/samples/diffs.js";

it("cancels a pending server review on edit and prevents duplicate submissions", async () => {
  let signal: AbortSignal | null | undefined;
  let finish: () => void = () => {
    throw Error("Missing request");
  };
  const network = vi.fn<typeof fetch>((_path, init) => {
    signal = init?.signal;
    return new Promise((resolve) => {
      finish = () => {
        resolve(Response.json({}));
      };
    });
  });
  vi.stubGlobal("fetch", network);
  const tasks: Promise<void>[] = [];
  const states: string[] = [];
  function Scenario() {
    const review = useAnalyze();
    const [step, advance] = useState(0);
    states.push([review.mode, review.busy, review.notice, review.label].join("|"));
    if (step === 0) review.choose("rules");
    if (step === 1) tasks.push(review.submit(), review.submit());
    if (step === 2) review.edit(cleanDiff, "replacement");
    if (step === 3) review.choose("local");
    if (step < 4) advance(step + 1);
    return null;
  }
  try {
    renderToStaticMarkup(createElement(Scenario));
    expect(network).toHaveBeenCalledTimes(1);
    expect(signal?.aborted).toBe(true);
    expect(states).toEqual([
      "local|false||Risky AI PR",
      "rules|false||Risky AI PR",
      "rules|true|Analyzing changes…|Risky AI PR",
      "rules|false||replacement",
      "local|false||replacement",
    ]);
    finish();
    await Promise.all(tasks);
  } finally {
    vi.unstubAllGlobals();
  }
});
