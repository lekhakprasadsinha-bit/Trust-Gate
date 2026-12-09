// Built with Antigravity IDE
import { useEffect, useRef, useState } from "react";
import { maxChars, validateUpload, ReviewError } from "../api/client.js";
import type { useAnalyze } from "../hooks/useAnalyze.js";
import { riskyDiff } from "../samples/diffs.js";
import { SampleButtons } from "./SampleButtons.js";
import { LocalOnlyToggle } from "./LocalOnlyToggle.js";
export function DiffInput({ review: r }: { review: ReturnType<typeof useAnalyze> }) {
  const chooser = useRef<HTMLInputElement>(null),
    revision = useRef(0);
  const [prUrl, setPrUrl] = useState("");
  const importRequest = useRef<AbortController | null>(null);
  function cancelImport() {
    importRequest.current?.abort();
    revision.current++;
  }
  useEffect(() => () => importRequest.current?.abort(), []);
  async function importPr() {
    cancelImport();
    const id = revision.current;
    const controller = new AbortController();
    importRequest.current = controller;
    try {
      const response = await fetch("/api/public-pr?url=" + encodeURIComponent(prUrl), {
        signal: controller.signal,
      });
      if (!response.ok) throw new Error();
      const data: unknown = await response.json();
      if (
        !data ||
        typeof data !== "object" ||
        !("diff" in data) ||
        typeof data.diff !== "string" ||
        data.diff.length > maxChars ||
        !("reference" in data) ||
        typeof data.reference !== "string"
      )
        throw new Error();
      if (!controller.signal.aborted && revision.current === id) edit(data.diff, data.reference);
    } catch {
      if (!controller.signal.aborted && revision.current === id)
        r.setError(
          "Could not load the public pull request. Check the URL, size, and service availability.",
        );
    }
  }
  function edit(text: string, label?: string) {
    cancelImport();
    r.edit(text, label);
  }
  async function upload(file: File) {
    const id = ++revision.current;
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
          ↑ Upload file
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
            <span>PATCH</span>
          </div>
          <textarea
            id="diff"
            value={r.diff}
            spellCheck={false}
            aria-invalid={Boolean(r.error)}
            aria-describedby={r.error ? "diff-error diff-count" : "diff-count"}
            placeholder="Paste a unified diff here…"
            onChange={(e) => {
              edit(e.target.value);
            }}
          />
        </div>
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
          {r.busy ? "Analyzing…" : "Analyze changes"} <span aria-hidden="true">→</span>
        </button>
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
              value={prUrl}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void importPr();
                }
              }}
              onChange={(e) => {
                cancelImport();
                setPrUrl(e.target.value);
              }}
            />
            <button type="button" onClick={() => void importPr()}>
              Load public diff
            </button>
            <small>
              Loading retrieves the public diff. Select Analyze changes to submit it for review.
            </small>
          </div>
        )}
      </div>
    </form>
  );
}
