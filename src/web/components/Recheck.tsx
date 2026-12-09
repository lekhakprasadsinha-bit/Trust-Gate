// Built with Antigravity IDE
import { useState } from "react";
import { analyzeLocal } from "../api/client.js";
import { applySuggestions } from "../api/recheck.js";
import { showInvisible } from "../../core/detectors/text.js";
import { redactSecrets } from "../../core/redact.js";
import type { AiFix } from "../../core/types.js";
import { compareRecovery, summarizeRecovery } from "../insights/recovery.js";
import { RecoveryTimeline, type RecoveryOutcome } from "./RecoveryTimeline.js";

/** Candidate diff for one patch, or undefined when it does not match the added lines exactly. */
function previewPatch(diff: string, patch: string): string | undefined {
  try {
    return applySuggestions(diff, [patch]);
  } catch {
    return undefined;
  }
}

export function Recheck({
  diff,
  fixes,
  onComparison,
}: {
  diff: string;
  fixes: AiFix[];
  onComparison?: (summary: string) => void;
}) {
  const [selected, setSelected] = useState<number[]>([]);
  const [message, setMessage] = useState("");
  const [candidate, setCandidate] = useState(diff);
  const [outcome, setOutcome] = useState<RecoveryOutcome | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  function update(text: string, valid = false, next?: RecoveryOutcome) {
    setMessage(text);
    setOutcome(next);
    onComparison?.(valid ? redactSecrets(text) : "");
  }
  /** Analyzes the baseline and the diff built by `build`, entirely in memory. */
  function verify(build: () => string, via: string) {
    try {
      const comparison = compareRecovery(analyzeLocal(diff), analyzeLocal(build()));
      update(summarizeRecovery(comparison), true, { comparison, via });
    } catch {
      update(
        "Cannot recheck these patches against the available diff. Select exact replacements of added lines.",
      );
    }
  }
  function recheck(edited = false) {
    verify(
      () =>
        edited
          ? candidate
          : applySuggestions(
              diff,
              fixes.filter((_, i) => selected.includes(i)).map((f) => f.patch),
            ),
      edited
        ? "Edited candidate diff"
        : "Applied in memory: " + selected.map((i) => "patch " + String(i + 1)).join(", "),
    );
  }
  function apply(index: number) {
    verify(
      () => {
        const next = applySuggestions(diff, [fixes[index]?.patch ?? ""]);
        setCandidate(next);
        setEditing(true);
        return next;
      },
      "Patch " + String(index + 1) + " applied to the recheck box (in memory)",
    );
  }
  return (
    <section className="panel pad">
      <h2>Recheck proposed changes</h2>
      <p>
        Compare both versions with the same browser rules. Select patches after reviewing their
        previews.
      </p>
      {fixes.map((f, i) => (
        <label key={i}>
          <input
            type="checkbox"
            checked={selected.includes(i)}
            onChange={(e) => {
              update("");
              setSelected(e.target.checked ? [...selected, i] : selected.filter((n) => n !== i));
            }}
          />{" "}
          Patch {i + 1} · {showInvisible(redactSecrets(f.findingId))}
        </label>
      ))}
      <button
        disabled={!selected.length}
        type="button"
        onClick={() => {
          recheck();
        }}
      >
        Recheck selected patches
      </button>
      {fixes.length > 0 && (
        <ul className="applylist" aria-label="Patch validation">
          {fixes.map((f, i) => {
            const valid = previewPatch(diff, f.patch) !== undefined;
            return (
              <li key={i}>
                <span>
                  Patch {i + 1} ·{" "}
                  {valid
                    ? "validated: replaces added lines exactly"
                    : "not applicable: does not match the added lines"}
                </span>
                <button
                  type="button"
                  disabled={!valid}
                  onClick={() => {
                    apply(i);
                  }}
                >
                  Apply patch {i + 1} to recheck box
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <details
        open={editing}
        onToggle={(e) => {
          setEditing(e.currentTarget.open);
        }}
      >
        <summary>Edit a candidate diff</summary>
        <label>
          Candidate unified diff
          <textarea
            value={candidate}
            maxLength={200000}
            spellCheck={false}
            onChange={(e) => {
              setCandidate(e.target.value);
              update("");
            }}
          />
        </label>
        <button
          type="button"
          onClick={() => {
            recheck(true);
          }}
        >
          Recheck edited diff locally
        </button>
      </details>
      <small>
        Both versions run offline. Findings are matched by rule, path and line. Run your project
        tests to verify behavior.
      </small>
      <p role="status">{showInvisible(redactSecrets(message))}</p>
      <RecoveryTimeline outcome={outcome} />
    </section>
  );
}
