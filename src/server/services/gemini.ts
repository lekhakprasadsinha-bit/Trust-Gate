// Built with Antigravity IDE
import { FinishReason, GoogleGenAI } from "@google/genai";
import type { Env } from "../config/env.js";
import { createDisabledReviewer, type AiReviewer } from "./aiReviewer.js";
import { createReviewGeneration, ReviewFailure } from "./reviewGeneration.js";

export function createGeminiReviewer(config: Env, now: () => number): AiReviewer {
  if (!config.GEMINI_API_KEY) return createDisabledReviewer();
  let client: GoogleGenAI;
  try {
    client = new GoogleGenAI({
      apiKey: config.GEMINI_API_KEY,
      enterprise: false,
      httpOptions: { retryOptions: { attempts: 1 } },
    });
  } catch {
    return createDisabledReviewer();
  }
  return createReviewGeneration(
    config,
    async ({ model, instruction, contents, signal }) => {
      const response = await client.models.generateContent({
        model,
        contents,
        config: {
          systemInstruction: instruction,
          abortSignal: signal,
          responseMimeType: "application/json",
          maxOutputTokens: 8192,
        },
      });
      const candidate = response.candidates?.[0];
      if (response.promptFeedback?.blockReason || candidate?.finishReason !== FinishReason.STOP)
        throw new ReviewFailure("ReviewInvalid");
      const parts = candidate.content?.parts ?? [];
      return parts
        .filter((part) => !part.thought)
        .map((part) => part.text ?? "")
        .join("");
    },
    now,
  );
}
