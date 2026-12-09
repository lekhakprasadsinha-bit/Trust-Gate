// Built with Antigravity IDE
import { memo, useEffect, useRef, useState } from "react";
import { maxChars, validatedFiles, validateUpload, ReviewError } from "../api/client.js";
import type { useAnalyze } from "../hooks/useAnalyze.js";
import { riskyDiff } from "../samples/diffs.js";
import { SampleButtons } from "./SampleButtons.js";
import { LocalOnlyToggle } from "./LocalOnlyToggle.js";

const DiffStats = memo(function DiffStats({ diff }: { diff: string }) {
  let files;
  try {
    files = validatedFiles(diff);
  } catch {
    return null;
  }
  return (
    <small>
      {files.length} files · +{files.reduce((n, f) => n + f.addedLines.length, 0)} / −
      {files.reduce((n, f) => n + f.removedCount, 0)}
    </small>
  );
});
export function DiffInput({ review: r }: { review: ReturnType<typeof useAnalyze> }) {
  const chooser = useRef<HTMLInputElement>(null),
    revision = useRef(0);
  const [prUrl, setPrUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [importFailed, setImportFailed] = useState(false);
  const importRequest = useRef<AbortController | null>(null);
  function cancelImport() {
    importRequest.current?.abort();
    revision.current++;
    setLoading(false);
    setImportFailed(false);
  }
  useEffect(() => () => importRequest.current?.abort(), []);
  function edit(text: string, label?: string) {
    cancelImport();
    r.edit(text, label);
  }
  async function importPr() {
    cancelImport();
    const id = revision.current;
    const controller = new AbortController();
    importRequest.current = controller;
    setLoading(true);
    try {
      const response = await fetch("/api/public-pr?url=" + encodeURIComponent(prUrl), {
        signal: controller.signal,
      });
      if (!response.ok)
        throw new ReviewError(
          response.status === 404
            ? "Pull request unavailable. Check that it exists and is public."
            : response.status === 429
              ? "GitHub or TrustGate rate limit reached. Retry shortly or paste the diff."
              : response.status === 504
                ? "GitHub did not respond in time. Retry or paste the diff."
                : "Could not load the public pull request. Check the URL, size, and service availability.",
        );
      const data: unknown = await response.json();
      if (
        !data ||
        typeof data !== "object" ||
        !("diff" in data) ||
        typeof data.diff !== "string" ||
        !("reference" in data) ||
        typeof data.reference !== "string"
      )
        throw new Error();
      validatedFiles(data.diff);
      if (!controller.signal.aborted && revision.current === id) edit(data.diff, data.reference);
    } catch (error) {
      if (!controller.signal.aborted && revision.current === id) {
        setImportFailed(true);
        r.setError(
          error instanceof ReviewError ? error.message : "Could not load the public pull request.",
        );
      }
    } finally {
      if (revision.current === id) setLoading(false);
    }
  }
  async function upload(file: File) {
    cancelImport();
    const id = revision.current;
    try {
      validateUpload(file);
      const text = await file.text();
      if (id !== revision.current) return;
      if (text.length > maxChars) throw new ReviewError("Diff exceeds 200,000 characters.");
      edit(text, file.name);
    } catch (error) {
      if (id === revision.current)
        r.setError(
          error instanceof ReviewError ? error.message : "The selected file could not be read.",
        );
    }
  }
  return (
    <form
      id="input"
      className="panel editor"
      onSubmit={(e) => {
        e.preventDefault();
        cancelImport();
        void r.submit();
      }}
    >
      <div className="panelhead">
        <h2>Diff input</h2>
        <button type="button" onClick={() => chooser.current?.click()}>
          Upload file
        </button>
        <input
          hidden
          type="file"
          ref={chooser}
          accept=".diff,.patch"
          aria-label="Upload a unified diff"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void upload(file);
          }}
        />
      </div>
      <div className="editorbody">
        <SampleButtons edit={edit} />
        {r.label.includes("#") && <p>Loaded PR: {r.label}</p>}
        <div className="codebox">
          <div className="codebar">
            <label htmlFor="diff">Unified diff</label>
            <span>{r.label}</span>
          </div>
          <textarea
            id="diff"
            value={r.diff}
            spellCheck={false}
            aria-invalid={Boolean(r.error)}
            aria-describedby={r.error ? "diff-error diff-count" : "diff-count"}
            placeholder="Paste a unified diff here."
            onChange={(e) => {
              edit(e.target.value);
            }}
          />
        </div>
        <DiffStats diff={r.diff} />
        <div className="under">
          <small id="diff-count">
            {r.diff.length.toLocaleString("en-US")} / 200,000 characters
          </small>
          <button
            className="plain"
            type="button"
            onClick={() => {
              edit("", "Untitled diff");
            }}
          >
            Clear input
          </button>
        </div>
        {r.error && (
          <p id="diff-error" role="alert">
            {r.error}
          </p>
        )}
        <LocalOnlyToggle
          mode={r.mode}
          choose={(mode) => {
            cancelImport();
            r.choose(mode);
          }}
          configuration={r.configuration}
        />
        <button className="primary" disabled={r.busy} type="submit">
          {r.busy ? "Analyzing…" : "Analyze changes"}
        </button>
        {r.busy && (
          <button
            type="button"
            onClick={() => {
              r.choose(r.mode);
            }}
          >
            Cancel analysis
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            edit(riskyDiff, "Risky AI PR");
            r.choose("full");
          }}
        >
          Try AI Review with sample
        </button>
        {r.mode !== "local" && (
          <div className="pr-import">
            <label htmlFor="pr-url">Public GitHub PR URL</label>
            <input
              id="pr-url"
              aria-invalid={importFailed && Boolean(r.error)}
              aria-describedby={importFailed && r.error ? "pr-help diff-error" : "pr-help"}
              value={prUrl}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void importPr();
                }
              }}
              onChange={(e) => {
                cancelImport();
                setPrUrl(e.target.value);
              }}
            />
            <button type="button" disabled={loading} onClick={() => void importPr()}>
              {loading ? "Loading public diff…" : "Load public diff"}
            </button>
            {loading && (
              <button type="button" onClick={cancelImport}>
                Cancel import
              </button>
            )}
            <small id="pr-help">
              Loading retrieves the public diff. Select Analyze changes to submit it for review.
            </small>
          </div>
        )}
      </div>
    </form>
  );
}
