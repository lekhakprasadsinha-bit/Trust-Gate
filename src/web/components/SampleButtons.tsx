// Built with Antigravity IDE
import { cleanDiff, riskyDiff } from "../samples/diffs.js";
export function SampleButtons({ edit }: { edit: (text: string, label: string) => void }) {
  return (
    <div className="samples" role="group" aria-label="Load sample">
      <span aria-hidden="true">Load sample</span>
      {[
        ["Risky AI PR", riskyDiff],
        ["Clean PR", cleanDiff],
      ].map(([label, text]) => (
        <button
          type="button"
          key={label}
          onClick={() => {
            if (label && text) edit(text, label);
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
