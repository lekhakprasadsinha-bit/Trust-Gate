// Built with Antigravity IDE
import type { AiReviewer } from "./aiReviewer.js";
import { buildReviewContext, reviewInstruction } from "../prompts/reviewPrompt.js";
import { parseReviewOutput } from "../prompts/reviewOutput.js";
import type { Env } from "../config/env.js";
export interface GenerationRequest {
  model: string;
  instruction: string;
  contents: string;
  signal: AbortSignal;
}
export type Generate = (request: GenerationRequest) => Promise<string>;
type Category = "ReviewTimeout" | "ReviewUnavailable" | "ReviewRejected" | "ReviewInvalid";
export class ReviewFailure extends Error {
  constructor(readonly category: Category) {
    super(category);
  }
}
function classify(error: unknown): Category {
  if (error instanceof ReviewFailure) return error.category;
  const status =
    typeof error === "object" && error !== null && "status" in error ? error.status : undefined;
  if (
    status === 404 ||
    status === 408 ||
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    error instanceof TypeError
  )
    return "ReviewUnavailable";
  return "ReviewRejected";
}
export function createReviewGeneration(
  config: Env,
  generate: Generate,
  now = Date.now,
): AiReviewer {
  const available = Boolean(config.GEMINI_API_KEY?.trim() && config.GEMINI_MODEL.trim());
  return {
    isAvailable: () => available,
    async review({ files, result }, reserveFallback, requestSignal) {
      if (!available) throw new ReviewFailure("ReviewRejected");
      const deadline = now() + 12000;
      const controller = new AbortController();
      const signal = requestSignal
        ? AbortSignal.any([controller.signal, requestSignal])
        : controller.signal;
      signal.throwIfAborted();
      const context = buildReviewContext(files, result);
      if (!context.excerpts.length) throw new ReviewFailure("ReviewRejected");
      const expired = new Promise<never>((_, reject) => {
        signal.addEventListener(
          "abort",
          () => {
            reject(new ReviewFailure("ReviewTimeout"));
          },
          { once: true },
        );
      });
      const timer = setTimeout(
        () => {
          controller.abort();
        },
        Math.max(0, deadline - now()),
      );
      async function attempt(model: string) {
        return Promise.race([
          expired,
          generate({
            model,
            instruction: reviewInstruction,
            contents: context.contents,
            signal,
          }),
        ]);
      }
      try {
        let raw: string;
        try {
          raw = await attempt(config.GEMINI_MODEL);
        } catch (error) {
          const category = classify(error);
          if (
            signal.aborted ||
            category !== "ReviewUnavailable" ||
            config.GEMINI_FALLBACK_MODEL === config.GEMINI_MODEL ||
            deadline - now() < 1000 ||
            !reserveFallback?.()
          )
            throw new ReviewFailure(category);
          try {
            raw = await attempt(config.GEMINI_FALLBACK_MODEL);
          } catch (fallbackError) {
            throw new ReviewFailure(classify(fallbackError));
          }
        }
        if (now() >= deadline) throw new ReviewFailure("ReviewTimeout");
        try {
          return parseReviewOutput(raw, context);
        } catch {
          throw new ReviewFailure("ReviewInvalid");
        }
      } finally {
        clearTimeout(timer);
        controller.abort();
      }
    },
  };
}
