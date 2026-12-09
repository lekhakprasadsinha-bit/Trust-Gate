// Built with Antigravity IDE
import { isValidElement, type ReactElement } from "react";
import type * as ReactModule from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReviewError, maxChars } from "../../../src/web/api/client.js";
import { cleanDiff } from "../../../src/web/samples/diffs.js";

const hookState = {
  states: [] as unknown[],
  refs: [] as { current: unknown }[],
  effects: [] as {
    deps: readonly unknown[] | undefined;
    fn: () => unknown;
    cleanup?: (() => void) | undefined;
    pending: boolean;
  }[],
  sIdx: 0,
  rIdx: 0,
  eIdx: 0,
};

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof ReactModule>();
  return {
    ...actual,
    useState<S>(initial: S | (() => S)): [S, (next: S | ((prev: S) => S)) => void] {
      const idx = hookState.sIdx++;
      if (idx >= hookState.states.length) {
        hookState.states.push(typeof initial === "function" ? (initial as () => S)() : initial);
      }
      const setState = (next: S | ((prev: S) => S)) => {
        const prev = hookState.states[idx] as S;
        hookState.states[idx] = typeof next === "function" ? (next as (value: S) => S)(prev) : next;
      };
      return [hookState.states[idx] as S, setState];
    },
    useRef<T>(initial: T): { current: T } {
      const idx = hookState.rIdx++;
      if (idx >= hookState.refs.length) {
        hookState.refs.push({ current: initial });
      }
      return hookState.refs[idx] as { current: T };
    },
    useEffect(fn: () => unknown, deps?: readonly unknown[]) {
      const idx = hookState.eIdx++;
      const prev = hookState.effects[idx];
      const prevDeps = prev?.deps;
      const changed =
        deps === undefined || prevDeps === undefined
          ? true
          : deps.length !== prevDeps.length || deps.some((d, i) => !Object.is(d, prevDeps[i]));
      if (prev) {
        prev.fn = fn;
        prev.deps = deps;
        if (changed) prev.pending = true;
      } else {
        hookState.effects.push({ fn, deps, pending: true });
      }
    },
  };
});

const { CopyButton } = await import("../../../src/web/components/AiInsights.js");
const { DiffInput } = await import("../../../src/web/components/DiffInput.js");
const { useAnalyze } = await import("../../../src/web/hooks/useAnalyze.js");

function renderWithHooks<T>(fn: () => T): T {
  hookState.sIdx = 0;
  hookState.rIdx = 0;
  hookState.eIdx = 0;
  return fn();
}

function flushEffects() {
  for (const effect of hookState.effects) {
    if (!effect.pending) continue;
    effect.pending = false;
    effect.cleanup?.();
    const cleanup = effect.fn();
    effect.cleanup = typeof cleanup === "function" ? (cleanup as () => void) : undefined;
  }
}

function resetHooks() {
  for (const effect of hookState.effects) {
    effect.cleanup?.();
    effect.cleanup = undefined;
  }
  hookState.states.length = 0;
  hookState.refs.length = 0;
  hookState.effects.length = 0;
}

function collectElements(
  node: unknown,
  out: ReactElement<Record<string, unknown>>[] = [],
): ReactElement<Record<string, unknown>>[] {
  if (Array.isArray(node)) {
    for (const item of node) collectElements(item, out);
    return out;
  }
  if (isValidElement<Record<string, unknown>>(node)) {
    out.push(node);
    collectElements(node.props.children, out);
  }
  return out;
}

async function settleMicrotasks() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

afterEach(() => {
  resetHooks();
  vi.unstubAllGlobals();
});

describe("CopyButton", () => {
  it("updates status message on clipboard success and failure", async () => {
    const writeText = vi
      .fn<(text: string) => Promise<void>>()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("denied"));
    vi.stubGlobal("navigator", { clipboard: { writeText } });

    const tree1 = renderWithHooks(() => CopyButton({ text: "hello", label: "Copy" }));
    const button = collectElements(tree1).find((el) => el.type === "button");
    const onClick = button?.props.onClick as (() => void) | undefined;
    onClick?.();
    await settleMicrotasks();

    const tree2 = renderWithHooks(() => CopyButton({ text: "hello", label: "Copy" }));
    const status2 = collectElements(tree2).find((el) => el.type === "small");
    expect(status2?.props.children).toBe("Copied.");

    const button2 = collectElements(tree2).find((el) => el.type === "button");
    (button2?.props.onClick as (() => void) | undefined)?.();
    await settleMicrotasks();

    const tree3 = renderWithHooks(() => CopyButton({ text: "hello", label: "Copy" }));
    const status3 = collectElements(tree3).find((el) => el.type === "small");
    expect(status3?.props.children).toBe(
      "Clipboard unavailable. Select the text or download the report.",
    );
  });
});

describe("DiffInput", () => {
  function makeReview(overrides: Partial<ReturnType<typeof useAnalyze>> = {}) {
    return {
      diff: cleanDiff,
      edit: vi.fn(),
      mode: "local" as const,
      choose: vi.fn(),
      snapshot: {
        id: 0,
        result: {
          verdict: "merge" as const,
          trustScore: 100,
          files: [],
          findings: [],
          ai: { status: "skipped" as const },
          meta: {
            durationMs: 1,
            detectorsRun: [],
            analyzedAt: "2026-12-09T00:00:00.000Z",
          },
        },
        mode: "local" as const,
        label: "Clean PR",
      },
      label: "Clean PR",
      error: "",
      setError: vi.fn(),
      busy: false,
      notice: "",
      configuration: "",
      submit: vi.fn(() => Promise.resolve()),
      ...overrides,
    };
  }

  it("imports only on request and handles rejected or malformed responses", async () => {
    const edit = vi.fn(),
      setError = vi.fn(),
      choose = vi.fn();
    const review = makeReview({ mode: "rules", edit, setError, choose });
    const render = () => collectElements(renderWithHooks(() => DiffInput({ review })));
    const input = render().find((el) => el.props.id === "pr-url");
    (input?.props.onChange as (e: { target: { value: string } }) => void)({
      target: { value: "https://github.com/example/demo/pull/1" },
    });
    const fetchPr = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchPr);
    flushEffects();
    const click = (name: string) => {
      const el = render().find((el) => el.props.children === name);
      (el?.props.onClick as () => void)();
    };
    click("Try AI Review with sample");
    expect(choose).toHaveBeenCalledWith("full");
    expect(fetchPr).not.toHaveBeenCalled();
    for (const response of [
      new Response(null, { status: 404 }),
      Response.json({}),
      Response.json({ diff: cleanDiff, reference: "example/demo#1" }),
    ]) {
      fetchPr.mockResolvedValueOnce(response);
      click("Load public diff");
      await settleMicrotasks();
    }
    expect(setError).toHaveBeenCalledTimes(2);
    expect(edit).toHaveBeenCalledWith(cleanDiff, "example/demo#1");

    const prInput = render().find((el) => el.props.id === "pr-url");
    let abortResolve!: (r: Response) => void;
    fetchPr.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          abortResolve = resolve;
        }),
    );
    const keyPrevent = vi.fn();
    (prInput?.props.onKeyDown as (e: { key: string; preventDefault: () => void }) => void)({
      key: "Enter",
      preventDefault: keyPrevent,
    });
    expect(keyPrevent).toHaveBeenCalledTimes(1);
    click("Cancel import");
    abortResolve(Response.json({ diff: cleanDiff, reference: "example/demo#1" }));
    await settleMicrotasks();

    const toggle = render().find((el) => typeof el.props.choose === "function");
    (toggle?.props.choose as (m: string) => void)("local");
    expect(choose).toHaveBeenCalledWith("local");
  });

  it("handles Cancel analysis button and empty DiffStats", () => {
    const choose = vi.fn();
    const review = makeReview({ diff: "", busy: true, mode: "rules", choose });
    const elements = collectElements(renderWithHooks(() => DiffInput({ review })));
    const cancelBtn = elements.find(
      (el) => el.type === "button" && el.props.children === "Cancel analysis",
    );
    (cancelBtn?.props.onClick as (() => void) | undefined)?.();
    expect(choose).toHaveBeenCalledWith("rules");
  });

  it("handles form submit, textarea edit, clear, and upload button click", () => {
    const review = makeReview({ error: "Invalid diff", busy: true });
    const tree = renderWithHooks(() => DiffInput({ review }));
    const elements = collectElements(tree);

    const form = elements.find((el) => el.type === "form");
    const preventDefault = vi.fn();
    (form?.props.onSubmit as ((e: { preventDefault: () => void }) => void) | undefined)?.({
      preventDefault,
    });
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(review.submit).toHaveBeenCalledTimes(1);

    const uploadButton = elements.find(
      (el) => el.type === "button" && String(el.props.children).includes("Upload file"),
    );
    (uploadButton?.props.onClick as (() => void) | undefined)?.();
    const chooserClick = vi.fn();
    if (hookState.refs[0]) hookState.refs[0].current = { click: chooserClick };
    (uploadButton?.props.onClick as (() => void) | undefined)?.();
    expect(chooserClick).toHaveBeenCalledTimes(1);

    const textarea = elements.find((el) => el.type === "textarea");
    (textarea?.props.onChange as ((e: { target: { value: string } }) => void) | undefined)?.({
      target: { value: "updated" },
    });
    expect(review.edit).toHaveBeenCalledWith("updated", undefined);

    const clearButton = elements.find(
      (el) => el.type === "button" && el.props.children === "Clear input",
    );
    (clearButton?.props.onClick as (() => void) | undefined)?.();
    expect(review.edit).toHaveBeenCalledWith("", "Untitled diff");

    const alert = elements.find((el) => el.props.role === "alert");
    expect(alert?.props.children).toBe("Invalid diff");
    const submitBtn = elements.find((el) => el.type === "button" && el.props.type === "submit");
    expect(submitBtn?.props.disabled).toBe(true);
  });

  it("handles valid, invalid, oversized, failed, and stale file uploads", async () => {
    const setError = vi.fn();
    const edit = vi.fn();
    const review = makeReview({ setError, edit });
    const tree = renderWithHooks(() => DiffInput({ review }));
    const elements = collectElements(tree);
    const input = elements.find((el) => el.type === "input" && el.props.type === "file");
    const textarea = elements.find((el) => el.type === "textarea");

    const onFileChange = input?.props.onChange as
      ((e: { target: { files?: File[]; value: string } }) => void) | undefined;
    const onTextChange = textarea?.props.onChange as
      ((e: { target: { value: string } }) => void) | undefined;

    onFileChange?.({ target: { files: [], value: "x" } });

    const validFile = { name: "good.diff", size: 20, text: () => Promise.resolve(cleanDiff) };
    onFileChange?.({ target: { files: [validFile as unknown as File], value: "good.diff" } });
    await settleMicrotasks();
    expect(edit).toHaveBeenCalledWith(cleanDiff, "good.diff");

    const badExt = { name: "bad.txt", size: 10, text: () => Promise.resolve("") };
    onFileChange?.({ target: { files: [badExt as unknown as File], value: "bad.txt" } });
    await settleMicrotasks();
    expect(setError).toHaveBeenCalledWith("Choose a .diff or .patch file.");

    const tooLong = {
      name: "big.diff",
      size: 10,
      text: () => Promise.resolve("a".repeat(maxChars + 1)),
    };
    onFileChange?.({ target: { files: [tooLong as unknown as File], value: "big.diff" } });
    await settleMicrotasks();
    expect(setError).toHaveBeenCalledWith("Diff exceeds 200,000 characters.");

    const unreadable = {
      name: "broken.patch",
      size: 10,
      text: () => Promise.reject(new Error("io")),
    };
    onFileChange?.({ target: { files: [unreadable as unknown as File], value: "broken.patch" } });
    await settleMicrotasks();
    expect(setError).toHaveBeenCalledWith("The selected file could not be read.");

    let resolveStale!: (value: string) => void;
    const staleSuccess = {
      name: "stale.diff",
      size: 10,
      text: () =>
        new Promise<string>((resolve) => {
          resolveStale = resolve;
        }),
    };
    onFileChange?.({ target: { files: [staleSuccess as unknown as File], value: "stale.diff" } });
    onTextChange?.({ target: { value: "manual edit" } });
    resolveStale("stale content");
    await settleMicrotasks();
    expect(edit).not.toHaveBeenCalledWith("stale content", "stale.diff");

    let rejectStale!: (reason?: unknown) => void;
    const staleFailure = {
      name: "stale-err.diff",
      size: 10,
      text: () =>
        new Promise<string>((_resolve, reject) => {
          rejectStale = reject;
        }),
    };
    setError.mockClear();
    onFileChange?.({
      target: { files: [staleFailure as unknown as File], value: "stale-err.diff" },
    });
    onTextChange?.({ target: { value: "manual edit 2" } });
    rejectStale(new Error("late failure"));
    await settleMicrotasks();
    expect(setError).not.toHaveBeenCalled();
  });
});

describe("useAnalyze", () => {
  it("loads server capabilities, focuses #results on submit, and cleans up on unmount", async () => {
    const focus = vi.fn();
    vi.stubGlobal("document", { getElementById: vi.fn(() => ({ focus })) });

    const localResult = renderWithHooks(() => useAnalyze()).snapshot.result;
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ aiAvailable: true, npmLookups: false }))
      .mockResolvedValueOnce(Response.json(localResult))
      .mockResolvedValueOnce(Response.json({ aiAvailable: false, npmLookups: true }))
      .mockRejectedValueOnce(new Error("down"));
    vi.stubGlobal("fetch", fetchMock);

    let review = renderWithHooks(() => useAnalyze());
    flushEffects();

    review.choose("rules");
    review = renderWithHooks(() => useAnalyze());
    flushEffects();
    await settleMicrotasks();
    review = renderWithHooks(() => useAnalyze());
    expect(review.configuration).toBe("AI review configured");

    await review.submit();
    review = renderWithHooks(() => useAnalyze());
    expect(review.notice).toBe("Analysis complete.");
    expect(review.busy).toBe(false);
    flushEffects();
    expect(focus).toHaveBeenCalledTimes(1);

    review.choose("full");
    review = renderWithHooks(() => useAnalyze());
    flushEffects();
    await settleMicrotasks();
    review = renderWithHooks(() => useAnalyze());
    expect(review.configuration).toBe("AI review unavailable");

    review.choose("rules");
    review = renderWithHooks(() => useAnalyze());
    flushEffects();
    await settleMicrotasks();
    review = renderWithHooks(() => useAnalyze());
    expect(review.configuration).toBe("Server capabilities unavailable");

    resetHooks();
  });

  it("handles ReviewError, generic errors, and aborted capability/submit requests", async () => {
    let review = renderWithHooks(() => useAnalyze());
    flushEffects();

    vi.stubGlobal(
      "fetch",
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(Response.json({ aiAvailable: true, npmLookups: false })),
    );
    review.choose("rules");
    review = renderWithHooks(() => useAnalyze());
    flushEffects();
    review.choose("local");
    review = renderWithHooks(() => useAnalyze());
    flushEffects();
    await settleMicrotasks();
    review = renderWithHooks(() => useAnalyze());
    expect(review.configuration).toBe("");

    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockResolvedValue(new Response("", { status: 429 })),
    );
    review.choose("rules");
    review = renderWithHooks(() => useAnalyze());
    await review.submit();
    review = renderWithHooks(() => useAnalyze());
    expect(review.error).toContain("Request limit reached");
    expect(review.notice).toBe("");

    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockRejectedValue(new Error("unexpected")));
    review.edit("not a diff", "Bad");
    review = renderWithHooks(() => useAnalyze());
    await review.submit();
    review = renderWithHooks(() => useAnalyze());
    expect(review.error).toBe("No changed files found. Check the unified diff headers.");

    review.edit(cleanDiff, "Valid");
    review = renderWithHooks(() => useAnalyze());
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockRejectedValue(new ReviewError("boom")));
    let rejectPending!: (err?: unknown) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(
        () =>
          new Promise((_resolve, reject) => {
            rejectPending = reject;
          }),
      ),
    );
    const pendingTask = review.submit();
    review.edit(cleanDiff, "Aborted");
    rejectPending(new Error("aborted"));
    await pendingTask;
    review = renderWithHooks(() => useAnalyze());
    expect(review.error).toBe("");

    const originalStringify = JSON.stringify.bind(JSON);
    vi.stubGlobal("JSON", {
      parse: JSON.parse.bind(JSON),
      stringify: () => {
        throw new TypeError("unexpected non-review error");
      },
    });
    vi.stubGlobal("fetch", vi.fn<typeof fetch>());
    await review.submit();
    vi.stubGlobal("JSON", { parse: JSON.parse.bind(JSON), stringify: originalStringify });
    review = renderWithHooks(() => useAnalyze());
    expect(review.error).toBe("Analysis failed. Please retry.");
  });

  it("assigns distinct snapshot ids for rapid analyses within the same millisecond", async () => {
    vi.stubGlobal("document", { getElementById: vi.fn(() => null) });
    vi.spyOn(Date.prototype, "toISOString").mockReturnValue("2026-12-10T00:00:00.000Z");

    let review = renderWithHooks(() => useAnalyze());
    const initialId = review.snapshot.id;

    await review.submit();
    review = renderWithHooks(() => useAnalyze());
    const firstId = review.snapshot.id;

    await review.submit();
    review = renderWithHooks(() => useAnalyze());
    const secondId = review.snapshot.id;

    expect(firstId).toBeGreaterThan(initialId);
    expect(secondId).toBeGreaterThan(firstId);
    expect(review.snapshot.result.meta.analyzedAt).toBe("2026-12-10T00:00:00.000Z");

    vi.restoreAllMocks();
    resetHooks();
  });
});

it("rechecks selected patches, clears obsolete results and explains rejected changes", async () => {
  const { Recheck } = await import("../../../src/web/components/Recheck.js");
  const diff =
    "diff --git a/app.ts b/app.ts\n--- a/app.ts\n+++ b/app.ts\n@@ -1 +1 @@\n-old\n+eval(input)";
  const fixes = [
    {
      findingId: "risk",
      patch: "--- a/app.ts\n+++ b/app.ts\n@@ -1 +1 @@\n-eval(input)\n+parse(input)",
    },
    { findingId: "bad", patch: "bad" },
  ];
  const render = () => collectElements(renderWithHooks(() => Recheck({ diff, fixes })));
  const select = (i: number, checked: boolean) => {
    const el = render().filter((x) => x.type === "input")[i];
    (el?.props.onChange as (e: { target: { checked: boolean } }) => void)({ target: { checked } });
  };
  const run = () => {
    const el = render().find((x) => x.type === "button");
    (el?.props.onClick as () => void)();
  };
  const status = () => render().find((x) => x.props.role === "status")?.props.children;
  select(0, true);
  run();
  expect(status()).toContain("Resolved:");
  select(0, false);
  expect(status()).toBe("");
  select(1, true);
  run();
  expect(status()).toContain("Cannot recheck");

  const riskyCandidate =
    "diff --git a/app.ts b/app.ts\n--- a/app.ts\n+++ b/app.ts\n@@ -1 +1 @@\n-old\n+eval(input)\n+document.write(x)";
  const ta = render().find((x) => x.type === "textarea");
  (ta?.props.onChange as (e: { target: { value: string } }) => void)({
    target: { value: riskyCandidate },
  });
  expect(status()).toBe("");
  const editedBtn = render().find(
    (x) => x.type === "button" && x.props.children === "Recheck edited diff locally",
  );
  (editedBtn?.props.onClick as (() => void) | undefined)?.();
  expect(status()).toContain("Newly introduced:");
  expect(status()).toContain("Remaining:");
});

it("filters findings in FileRiskList, resets filters, and stores Recheck comparisons in App", async () => {
  const { FileRiskList } = await import("../../../src/web/components/FileRiskList.js");
  const { App } = await import("../../../src/web/App.js");
  const { analyzeLocal } = await import("../../../src/web/api/client.js");
  const result = analyzeLocal(
    [
      "diff --git a/src/a.ts b/src/a.ts",
      "--- a/src/a.ts",
      "+++ b/src/a.ts",
      "@@ -1 +1 @@",
      "-const ok = 1;",
      "+eval(userInput);",
    ].join("\n"),
  );
  result.findings.push({
    id: "ai-note",
    detector: "missingTests",
    severity: "low",
    confidence: "low",
    file: "src/b.ts",
    evidence: "note",
    message: "Add tests",
    source: "ai",
  });
  const renderList = () => collectElements(renderWithHooks(() => FileRiskList({ result })));
  const selects = () => renderList().filter((el) => el.type === "select");
  (selects()[0]?.props.onChange as (e: { target: { value: string } }) => void)({
    target: { value: "critical" },
  });
  const search = renderList().find((el) => el.props.type === "search");
  (search?.props.onChange as (e: { target: { value: string } }) => void)({
    target: { value: "nonexistent" },
  });
  expect(
    renderList().some(
      (el) => el.type === "p" && el.props.children === "No findings match these filters.",
    ),
  ).toBe(true);
  const reset = renderList().find(
    (el) => el.type === "button" && el.props.children === "Reset filters",
  );
  (reset?.props.onClick as (() => void) | undefined)?.();
  expect(renderList().find((el) => el.props.role === "status")?.props.children).toEqual([
    result.findings.length,
    " of ",
    result.findings.length,
    " findings",
  ]);

  resetHooks();
  const appTree = () => collectElements(renderWithHooks(() => App()));
  const diffInput = appTree().find((el) => el.props.review !== undefined);
  await (diffInput?.props.review as ReturnType<typeof useAnalyze> | undefined)?.submit();
  const recheck = appTree().find((el) => typeof el.props.onComparison === "function");
  (recheck?.props.onComparison as (s: string) => void)("Score changed +10");
  const exp = appTree().find((el) => el.props.comparison === "Score changed +10");
  expect(exp).toBeDefined();
});

it("syncs the Risk Intelligence Matrix with the findings filters", async () => {
  const { FileRiskList } = await import("../../../src/web/components/FileRiskList.js");
  const { RiskMatrix } = await import("../../../src/web/components/RiskMatrix.js");
  const { analyzeLocal } = await import("../../../src/web/api/client.js");
  const result = analyzeLocal(
    [
      "diff --git a/src/a.ts b/src/a.ts",
      "--- a/src/a.ts",
      "+++ b/src/a.ts",
      "@@ -1 +1,2 @@",
      "-const ok = 1;",
      "+eval(userInput);",
      "+document.write(x);",
      "diff --git a/src/ab.ts b/src/ab.ts",
      "--- a/src/ab.ts",
      "+++ b/src/ab.ts",
      "@@ -1 +1 @@",
      "-const ok = 1;",
      "+eval(other);",
    ].join("\n"),
  );
  const tree = () => collectElements(renderWithHooks(() => FileRiskList({ result })));
  const matrixProps = () =>
    tree().find((el) => el.type === RiskMatrix)?.props as {
      detector: string;
      file: string;
      onSelect: (d: string, f: string) => void;
    };
  const count = () => tree().find((el) => el.props.role === "status")?.props.children as unknown[];
  expect(count()[0]).toBe(result.findings.length);
  matrixProps().onSelect("riskyCode", "src/a.ts");
  expect(matrixProps()).toMatchObject({ detector: "riskyCode", file: "src/a.ts" });
  const exact = result.findings.filter((f) => f.detector === "riskyCode" && f.file === "src/a.ts");
  expect(count()[0]).toBe(exact.length);
  matrixProps().onSelect("", "");
  expect(count()[0]).toBe(result.findings.length);
  matrixProps().onSelect("", "src/a.ts");
  const reset = tree().find((el) => el.type === "button" && el.props.children === "Reset filters");
  (reset?.props.onClick as () => void)();
  expect(matrixProps()).toMatchObject({ detector: "", file: "" });
});

const flat = (node: unknown): string =>
  Array.isArray(node)
    ? node.map(flat).join("")
    : typeof node === "string" || typeof node === "number"
      ? String(node)
      : "";

it("applies a validated patch to the recheck box and re-verifies in one click", async () => {
  const { Recheck } = await import("../../../src/web/components/Recheck.js");
  const { RecoveryTimeline } = await import("../../../src/web/components/RecoveryTimeline.js");
  const diff =
    "diff --git a/app.ts b/app.ts\n--- a/app.ts\n+++ b/app.ts\n@@ -1 +1 @@\n-old\n+eval(input)";
  const fixes = [
    {
      findingId: "risk",
      patch: "--- a/app.ts\n+++ b/app.ts\n@@ -1 +1 @@\n-eval(input)\n+parse(input)",
    },
    { findingId: "bad", patch: "bad" },
  ];
  const onComparison = vi.fn();
  const tree = () => collectElements(renderWithHooks(() => Recheck({ diff, fixes, onComparison })));
  const apply = (n: number) =>
    tree().find(
      (el) => el.type === "button" && flat(el.props.children).includes("Apply patch " + String(n)),
    );
  expect(apply(1)?.props.disabled).toBe(false);
  expect(apply(2)?.props.disabled).toBe(true);
  (apply(1)?.props.onClick as () => void)();
  const status = () => tree().find((el) => el.props.role === "status")?.props.children;
  expect(status()).toContain("Resolved:");
  const timeline = tree().find((el) => el.type === RecoveryTimeline);
  const outcome = timeline?.props.outcome as { comparison: { delta: number }; via: string };
  expect(outcome.comparison.delta).toBeGreaterThan(0);
  expect(outcome.via).toContain("Patch 1 applied to the recheck box");
  const details = tree().find((el) => el.type === "details");
  expect(details?.props.open).toBe(true);
  const area = tree().find((el) => el.type === "textarea");
  expect(area?.props.value).toContain("parse(input)");
  expect(onComparison).toHaveBeenLastCalledWith(expect.stringContaining("Local rules comparison"));
  (details?.props.onToggle as (e: { currentTarget: { open: boolean } }) => void)({
    currentTarget: { open: false },
  });
  expect(tree().find((el) => el.type === "details")?.props.open).toBe(false);
  (
    tree().find((el) => el.type === "textarea")?.props.onChange as (e: {
      target: { value: string };
    }) => void
  )({
    target: { value: "x" },
  });
  expect(
    (tree().find((el) => el.type === RecoveryTimeline)?.props as { outcome?: unknown }).outcome,
  ).toBeUndefined();
  (apply(1)?.props.onClick as () => void)();
  const forced = tree().find(
    (el) => el.type === "button" && el.props.children === "Recheck edited diff locally",
  );
  (forced?.props.onClick as () => void)();
  expect(status()).toContain("Local rules comparison");
});
