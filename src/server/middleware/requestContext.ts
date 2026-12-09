// Built with Antigravity IDE
import { randomUUID } from "node:crypto";
import type { MiddlewareHandler, Context } from "hono";
import type { Logger } from "../services/logger.js";
export interface Runtime {
  Variables: { requestId: string };
  Bindings: { incoming?: { socket: { remoteAddress?: string } } };
}
export function requestContext(now: () => number, log: Logger): MiddlewareHandler<Runtime> {
  return async (c, next) => {
    const start = now(),
      requestId = randomUUID();
    c.set("requestId", requestId);
    c.header("X-Request-Id", requestId);
    await next();
    log({ message: "request", requestId, status: c.res.status, durationMs: now() - start });
  };
}
const errors = {
  INVALID_REQUEST: [400, "Invalid request."],
  PAYLOAD_TOO_LARGE: [413, "Request body is too large."],
  UNSUPPORTED_MEDIA_TYPE: [415, "Expected application/json."],
  RATE_LIMITED: [429, "Too many requests."],
  PR_UNAVAILABLE: [502, "Public pull request unavailable."],
  PR_RATE_LIMITED: [429, "GitHub rate limit reached. Retry later or paste the diff."],
  PR_TIMEOUT: [504, "GitHub did not respond in time. Retry or paste the diff."],
  NO_DIFF: [422, "No diff files found."],
  TOO_MANY_FILES: [422, "Too many files."],
  INTERNAL: [500, "Internal server error."],
  METHOD_NOT_ALLOWED: [405, "Method not allowed."],
  NOT_FOUND: [404, "Route not found."],
} as const;
export function errorResponse(c: Context<Runtime>, code: keyof typeof errors) {
  const [status, message] = errors[code];
  return c.json({ error: { code, message, requestId: c.get("requestId") } }, status);
}
