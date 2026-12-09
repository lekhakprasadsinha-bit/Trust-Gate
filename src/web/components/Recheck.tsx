// Built with Antigravity IDE
import { useState } from "react";
import { analyzeLocal } from "../api/client.js";
import { applySuggestions } from "../api/recheck.js";
import { redactSecrets } from "../../core/redact.js";
import type { AiFix } from "../../core/types.js";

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
  function update(text: string, valid = false) {
    setMessage(text);
    onComparison?.(valid ? redactSecrets(text) : "");
  }
  function recheck(edited = false) {
    try {
      const before = analyzeLocal(diff),
        after = analyzeLocal(
          edited
            ? candidate
            : applySuggestions(
                diff,
                fixes.filter((_, i) => selected.includes(i)).map((f) => f.patch),
              ),
        );
      const remaining = new Set(after.findings.map((f) => f.id));
      const resolved = before.findings.filter((f) => !remaining.has(f.id));
      const original = new Set(before.findings.map((f) => f.id));
      update(
        "Local rules comparison: " +
          String(before.trustScore) +
          " (" +
          before.verdict +
          ") to " +
          String(after.trustScore) +
          " (" +
          after.verdict +
          "). Score change: " +
          String(after.trustScore - before.trustScore) +
          ". Resolved: " +
          (resolved.map((f) => f.message).join("; ") || "none") +
          ". Remaining: " +
          (after.findings
            .filter((f) => original.has(f.id))
            .map((f) => f.message)
            .join("; ") || "none") +
          ". Newly introduced: " +
          (after.findings
            .filter((f) => !original.has(f.id))
            .map((f) => f.message)
            .join("; ") || "none") +
          ".",
        true,
      );
    } catch {
      update(
        "Cannot recheck these patches against the available diff. Select exact replacements of added lines.",
      );
    }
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
          Patch {i + 1} · {redactSecrets(f.findingId)}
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
      <details>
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
      <p role="status">{redactSecrets(message)}</p>
    </section>
  );
}
