// Built with Antigravity IDE
import { useState } from "react";
import type { AnalysisResult } from "../../core/types.js";
import { showInvisible } from "../../core/detectors/text.js";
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
            <p>{showInvisible(redactSecrets(ai.summary ?? "Review complete."))}</p>
            {result.findings
              .filter((f) => f.source === "ai")
              .map((f) => (
                <FindingCard key={f.id} finding={f} />
              ))}
            {[
              ...(ai.fixes ?? []).map((f) => ({
                name: "Patch · " + f.findingId,
                text: f.patch,
                detail: result.findings.find((item) => item.id === f.findingId)?.message,
                file: "suggestion.patch",
                action: "Copy patch",
              })),
              ...(ai.tests ?? []).map((t) => ({
                name: "Test · " + t.file,
                text: t.code,
                detail: [
                  t.findingId && result.findings.find((item) => item.id === t.findingId)?.message,
                  t.purpose,
                  t.expected,
                  t.edgeCases?.join(", "),
                ]
                  .filter(Boolean)
                  .join(" · "),
                file: "suggested-test.txt",
                action: "Copy test",
              })),
            ].map((item, i) => (
              <div key={i}>
                <h3>{showInvisible(redactSecrets(item.name))}</h3>
                <small>Unverified suggestion</small>
                {item.detail && <p>{showInvisible(redactSecrets(item.detail))}</p>}
                {item.file.endsWith(".patch") && (
                  <small>Removed lines start with −. Added lines start with +.</small>
                )}
                <pre
                  // A scrollable code region must be keyboard focusable (WCAG 2.1.1).
                  // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
                  tabIndex={0}
                  role="region"
                  aria-label={
                    item.file.endsWith(".patch") ? "Proposed unified diff" : "Suggested test code"
                  }
                >
                  {item.file.endsWith(".patch")
                    ? redactSecrets(item.text)
                        .split("\n")
                        .map((line, index) => (
                          <span
                            key={index}
                            className={
                              line.startsWith("+")
                                ? "patch-add"
                                : line.startsWith("-")
                                  ? "patch-remove"
                                  : undefined
                            }
                          >
                            {index > 0 ? "\n" : ""}
                            {line}
                          </span>
                        ))
                    : redactSecrets(item.text)}
                </pre>
                <CopyButton text={redactSecrets(item.text)} label={item.action} />
                <button
                  type="button"
                  onClick={() => {
                    const url = URL.createObjectURL(
                      new Blob([redactSecrets(item.text)], { type: "text/plain" }),
                    );
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = item.file;
                    a.click();
                    setTimeout(() => {
                      URL.revokeObjectURL(url);
                    }, 1000);
                  }}
                >
                  Download {item.file.endsWith(".patch") ? "patch" : "test"}
                </button>
              </div>
            ))}
          </>
        ) : (
          <p>
            {local
              ? "Local Only runs the rule detectors in your browser. AI insights are off."
              : ai.status === "unavailable"
                ? "AI review is unavailable. The rule findings above are ready to review."
                : showInvisible(
                    redactSecrets(
                      ai.summary ?? "AI review was skipped. Rule findings are available.",
                    ),
                  )}
          </p>
        )}
      </div>
    </section>
  );
}
