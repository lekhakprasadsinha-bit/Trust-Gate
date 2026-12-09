// Built with Antigravity IDE
import type { Mode } from "../api/client.js";
export function LocalOnlyToggle({
  mode,
  choose,
  configuration,
}: {
  mode: Mode;
  choose: (m: Mode) => void;
  configuration: string;
}) {
  return (
    <div className="privacy">
      <label className="switch">
        <input
          type="checkbox"
          checked={mode === "local"}
          onChange={(e) => {
            choose(e.target.checked ? "local" : "full");
          }}
        />
        <span className="track" aria-hidden="true" />
        <strong>Local Only</strong>
      </label>
      {mode !== "local" && (
        <label>
          Server review{" "}
          <select
            value={mode}
            onChange={(e) => {
              choose(e.target.value === "rules" ? "rules" : "full");
            }}
          >
            <option value="full">AI Review</option>
            <option value="rules">Online Rules</option>
          </select>
        </label>
      )}
      <p>
        {mode === "local"
          ? "Runs in your browser. External package checks and AI review are off. Turn off Local Only to select Online Rules or AI Review. Switching here cannot recall earlier submissions."
          : mode === "full"
            ? "Analyze sends the diff to the server. Redacted excerpts may go to the review provider. Remove sensitive material first."
            : "Analyze sends the diff to the server for rule and package checks."}{" "}
        {mode !== "local" && configuration}
      </p>
    </div>
  );
}
