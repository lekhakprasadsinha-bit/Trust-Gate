// Built with Antigravity IDE
export interface DeprecatedModel {
  model: string;
  /** YYYY-MM-DD, or null when no date is published. */
  shutdownDate: string | null;
  replacement: string;
  /** "rerouted": the id keeps answering, but the replacement serves the requests. */
  behavior: "shutdown" | "rerouted";
  note?: string;
}

const entry = (
  model: string,
  shutdownDate: string | null,
  replacement: string,
  behavior: DeprecatedModel["behavior"] = "shutdown",
  note?: string,
): DeprecatedModel => ({
  model,
  shutdownDate,
  replacement,
  behavior,
  ...(note === undefined ? {} : { note }),
});

export const deprecatedModelData: {
  lastUpdated: string;
  source: string;
  entries: readonly DeprecatedModel[];
} = {
  lastUpdated: "2026-12-09",
  source: "https://aistudio.google.com/docs/deprecations",
  entries: [
    entry(
      "gemini-2.5-pro",
      "2026-12-01",
      "gemini-3.8-flash",
      "rerouted",
      "Requests are routed to the replacement; behaviour and billing change.",
    ),
    entry("gemini-2.5-flash", "2026-12-01", "gemini-3.5-flash-lite", "rerouted"),
    entry("gemini-2.5-flash-preview-05-20", "2025-11-18", "gemini-3.6-flash"),
    entry("gemini-2.0-flash", "2026-06-01", "gemini-3.6-flash"),
    entry("gemini-2.0-flash-lite", "2026-06-01", "gemini-3.1-flash-lite"),
    entry("gemini-2.0-flash-lite-001", "2026-06-01", "gemini-3.1-flash-lite"),
    entry("gemini-3-pro-preview", "2026-03-09", "gemini-3.1-pro-preview"),
    entry("gemini-3.1-flash-lite-preview", "2026-05-25", "gemini-3.1-flash-lite"),
    entry("gemini-2.5-computer-use-preview-10-2025", "2026-07-28", "gemini-3.8-flash"),
    entry("gemini-2.5-flash-image", "2027-03-15", "gemini-3.1-flash-lite-image"),
    entry("gemini-3.1-flash-lite", "2027-05-07", "gemini-3.5-flash-lite"),
    entry("gemini-3.5-flash", null, "gemini-3.6-flash", "rerouted"),
    entry("gemini-3.7-flash", null, "gemini-3.8-flash", "rerouted"),
  ],
};
