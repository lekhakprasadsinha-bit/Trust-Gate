// Built with Antigravity IDE
import { z } from "zod";

/** Treats empty strings (e.g. `GEMINI_API_KEY=` in a .env file) as unset. */
function optionalValue<T extends z.ZodType>(schema: T) {
  return z.preprocess((value) => (value === "" ? undefined : value), schema);
}

const envSchema = z.object({
  PORT: optionalValue(z.coerce.number().int().min(1).max(65535).default(8080)),
  NODE_ENV: optionalValue(z.enum(["development", "production", "test"]).default("development")),
  LOG_LEVEL: optionalValue(z.enum(["debug", "info", "warn", "error"]).default("info")),
  GEMINI_API_KEY: z
    .string()
    .optional()
    .transform((value) => (value?.trim() === "" ? undefined : value?.trim())),
  GEMINI_MODEL: optionalValue(z.string().trim().min(1).default("gemini-3.8-flash")),
  GEMINI_FALLBACK_MODEL: optionalValue(z.string().trim().min(1).default("gemini-3.5-flash-lite")),
  // Default to 0 so direct connections never trust client-supplied X-Forwarded-For headers.
  TRUST_PROXY_HOPS: optionalValue(z.coerce.number().int().nonnegative().default(0)),
  AI_GLOBAL_PER_MINUTE: optionalValue(z.coerce.number().int().positive().default(30)),
  NPM_LOOKUP_ENABLED: optionalValue(
    z
      .enum(["true", "false"])
      .default("true")
      .transform((value) => value === "true"),
  ),
  STATIC_DIR: optionalValue(z.string().trim().min(1).default("dist/web")),
  RATE_LIMIT_PER_MINUTE: optionalValue(z.coerce.number().int().min(1).max(10_000).default(10)),
});

export type Env = z.infer<typeof envSchema>;

export class EnvValidationError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Invalid environment configuration: ${issues.join("; ")}`);
    this.name = "EnvValidationError";
  }
}

/**
 * Validates environment variables. Error messages name the variable and the rule
 * but never echo the received value, so secrets cannot leak into logs.
 */
export function loadEnv(source: Readonly<Record<string, string | undefined>> = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    throw new EnvValidationError(
      parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`),
    );
  }
  return parsed.data;
}

/** AI features run only when a Gemini key is configured; otherwise the app is rules-only. */
export function isAiEnabled(env: Env): boolean {
  return env.GEMINI_API_KEY !== undefined;
}
