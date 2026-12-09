// Built with Antigravity IDE
import { useState } from "react";
import type { AnalysisResult } from "../../core/types.js";
import { redactSecrets } from "../../core/redact.js";
import { FindingCard } from "./FindingCard.js";
export function CopyButton({ text, label }: { text: string; label: string }) {
  const [message, setMessage] = useState("");
  return (
    <>
      <button
        type="button"
        onClick={() => {
          void (async () => {
            try {
              await navigator.clipboard.writeText(text);
              setMessage("Copied.");
            } catch {
              setMessage("Clipboard unavailable. Select the text or download the report.");
            }
          })();
        }}
      >
        {label}
      </button>
      <small role="status">{message}</small>
    </>
  );
}
export function AiInsights({ result, local }: { result: AnalysisResult; local: boolean }) {
  const { ai } = result;
  return (
    <section className="panel">
      <div className="panelhead">
        <h2>AI insights</h2>
        <small>Advisory</small>
      </div>
      <div className="pad">
        {ai.status === "ok" ? (
          <>
            <p>{redactSecrets(ai.summary ?? "Review complete.")}</p>
            {result.findings
              .filter((f) => f.source === "ai")
              .map((f) => (
                <FindingCard key={f.id} finding={f} />
              ))}
            {[
              ...(ai.fixes ?? []).map((f) => ({
                name: "Patch · " + f.findingId,
                text: f.patch,
                action: "Copy patch",
              })),
              ...(ai.tests ?? []).map((t) => ({
                name: "Test · " + t.file,
                text: t.code,
                action: "Copy test",
              })),
            ].map((item, i) => (
              <div key={i}>
                <h3>{redactSecrets(item.name)}</h3>
                <small>Unverified suggestion</small>
                <pre>{redactSecrets(item.text)}</pre>
                <CopyButton text={redactSecrets(item.text)} label={item.action} />
              </div>
            ))}
          </>
        ) : (
          <p>
            {local
              ? "Local Only runs the rule detectors in your browser. AI insights are off."
              : ai.status === "unavailable"
                ? "AI review is unavailable. The rule findings above are ready to review."
                : redactSecrets(
                    ai.summary ?? "AI review was skipped. Rule findings are available.",
                  )}
          </p>
        )}
      </div>
    </section>
  );
}
