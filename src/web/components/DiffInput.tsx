// Built with Antigravity IDE
import { useRef } from "react";
import { maxChars, validateUpload, ReviewError } from "../api/client.js";
import type { useAnalyze } from "../hooks/useAnalyze.js";
import { SampleButtons } from "./SampleButtons.js";
import { LocalOnlyToggle } from "./LocalOnlyToggle.js";
export function DiffInput({ review: r }: { review: ReturnType<typeof useAnalyze> }) {
  const chooser = useRef<HTMLInputElement>(null),
    revision = useRef(0);
  function edit(text: string, label?: string) {
    revision.current++;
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
        <LocalOnlyToggle mode={r.mode} choose={r.choose} configuration={r.configuration} />
        <button className="primary" disabled={r.busy} type="submit">
          {r.busy ? "Analyzing…" : "Analyze changes"} <span aria-hidden="true">→</span>
        </button>
      </div>
    </form>
  );
}
