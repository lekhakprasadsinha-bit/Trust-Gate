// Built with Antigravity IDE
import { useEffect, useState } from "react";
import {
  analyze,
  analyzeLocal,
  capabilities,
  latestRequest,
  ReviewError,
  type Mode,
} from "../api/client.js";
import { riskyDiff } from "../samples/diffs.js";
interface Snapshot {
  id: number;
  diff?: string;
  result: ReturnType<typeof analyzeLocal>;
  mode: Mode;
  label: string;
}
/** Manages diff input state, analysis modes, request cancellation, and deterministic snapshots. */
export function useAnalyze() {
  const [diff, setDiff] = useState(riskyDiff),
    [mode, setMode] = useState<Mode>("local"),
    [snapshot, setSnapshot] = useState<Snapshot>(() => ({
      id: 0,
      result: analyzeLocal(riskyDiff),
      mode: "local",
      label: "Risky AI PR",
    }));
  const [label, setLabel] = useState("Risky AI PR"),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [configuration, setConfiguration] = useState("");
  const [requests] = useState(latestRequest);

  const [completed, setCompleted] = useState(0);
  useEffect(
    () => () => {
      requests.cancel();
    },
    [requests],
  );
  useEffect(() => {
    if (completed) document.getElementById("results")?.focus();
  }, [completed]);
  useEffect(() => {
    if (mode === "local") return;
    const c = new AbortController();
    void capabilities(c.signal)
      .then((value) => {
        if (!c.signal.aborted)
          setConfiguration(value.aiAvailable ? "AI review configured" : "AI review unavailable");
      })
      .catch(() => {
        if (!c.signal.aborted) setConfiguration("Server capabilities unavailable");
      });
    return () => {
      c.abort();
    };
  }, [mode]);
  function reset() {
    requests.cancel();
    setBusy(false);
    setError("");
    setNotice("");
  }
  function edit(text: string, name = "Edited diff") {
    reset();
    setDiff(text);
    setLabel(name);
  }
  function choose(next: Mode) {
    reset();
    if (next === mode) return;
    setConfiguration("");
    setMode(next);
  }
  async function submit() {
    if (requests.active()) return;
    const signal = requests.begin();
    setBusy(true);
    setError("");
    setNotice("Analyzing changes…");
    try {
      const result = await analyze(diff, mode, signal);
      if (signal.aborted) return;
      setSnapshot((prev) => ({ id: prev.id + 1, result, mode, label, diff }));
      setNotice("Analysis complete.");
      setCompleted((n) => n + 1);
    } catch (e) {
      if (!signal.aborted) {
        setError(e instanceof ReviewError ? e.message : "Analysis failed. Please retry.");
        setNotice("");
      }
    } finally {
      if (!signal.aborted) {
        requests.cancel();
        setBusy(false);
      }
    }
  }
  return {
    diff,
    edit,
    mode,
    choose,
    snapshot,
    label,
    error,
    setError,
    busy,
    notice,
    configuration,

    submit,
  };
}
