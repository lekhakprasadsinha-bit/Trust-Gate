// Built with Antigravity IDE
import { useState } from "react";
import { analyzeLocal } from "../api/client.js";
import { applySuggestions } from "../api/recheck.js";
import { redactSecrets } from "../../core/redact.js";
import type { AiFix } from "../../core/types.js";

export function Recheck({ diff, fixes }: { diff: string; fixes: AiFix[] }) {
  const [selected, setSelected] = useState<number[]>([]);
  const [message, setMessage] = useState("");
  function recheck() {
    try {
      const before = analyzeLocal(diff),
        after = analyzeLocal(
          applySuggestions(
            diff,
            fixes.filter((_, i) => selected.includes(i)).map((f) => f.patch),
          ),
        );
      const remaining = new Set(after.findings.map((f) => f.id));
      const resolved = before.findings.filter((f) => !remaining.has(f.id));
      setMessage(
        "Local rules comparison: " +
          String(before.trustScore) +
          " (" +
          before.verdict +
          ") to " +
          String(after.trustScore) +
          " (" +
          after.verdict +
          "). Resolved: " +
          (resolved.map((f) => f.message).join("; ") || "none") +
          ". Candidate findings: " +
          (after.findings.map((f) => f.message).join("; ") || "none") +
          ".",
      );
    } catch {
      setMessage(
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
              setMessage("");
              setSelected(e.target.checked ? [...selected, i] : selected.filter((n) => n !== i));
            }}
          />{" "}
          Patch {i + 1} · {redactSecrets(f.findingId)}
        </label>
      ))}
      <button disabled={!selected.length} type="button" onClick={recheck}>
        Recheck selected patches
      </button>
      <p role="status">{redactSecrets(message)}</p>
    </section>
  );
}
