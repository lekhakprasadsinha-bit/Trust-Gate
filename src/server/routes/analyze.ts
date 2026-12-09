// Built with Antigravity IDE
import { Hono } from "hono";
import { z } from "zod";
import { rateLimit } from "../middleware/rateLimit.js";
import { errorResponse, type Runtime } from "../middleware/requestContext.js";
import {
  createAnalysisService,
  ServiceError,
  type AnalysisDeps,
} from "../services/analysisService.js";
const schema = z.strictObject({
  diff: z.string().min(1).max(200000),
  mode: z.enum(["full", "rules"]).default("full"),
});
export function analyzeRoutes(deps: AnalysisDeps) {
  const app = new Hono<Runtime>(),
    service = createAnalysisService(deps);
  app.post(
    "/",
    rateLimit(deps.config.RATE_LIMIT_PER_MINUTE, deps.config.TRUST_PROXY_HOPS, deps.now),

    async (c) => {
      if (c.req.header("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json")
        return errorResponse(c, "UNSUPPORTED_MEDIA_TYPE");
      let value: unknown;
      try {
        const maxBytes = 1048576;
        if (Number(c.req.header("content-length")) > maxBytes)
          return errorResponse(c, "PAYLOAD_TOO_LARGE");
        const reader = c.req.raw.body?.getReader();
        if (!reader) return errorResponse(c, "INVALID_REQUEST");
        const decoder = new TextDecoder("utf-8", { fatal: true });
        let bytes = 0;
        let text = "";
        try {
          for (;;) {
            const chunk = await reader.read();
            if (chunk.done) break;
            bytes += chunk.value.byteLength;
            if (bytes > maxBytes) return errorResponse(c, "PAYLOAD_TOO_LARGE");
            text += decoder.decode(chunk.value, { stream: true });
          }
          value = JSON.parse(text + decoder.decode());
        } finally {
          void reader.cancel().catch(() => undefined);
          reader.releaseLock();
        }
      } catch {
        return errorResponse(c, "INVALID_REQUEST");
      }
      const parsed = schema.safeParse(value);
      if (!parsed.success) return errorResponse(c, "INVALID_REQUEST");
      try {
        return c.json(
          await service.analyze({
            ...parsed.data,
            requestId: c.get("requestId"),
            signal: c.req.raw.signal,
          }),
        );
      } catch (e) {
        if (e instanceof ServiceError) return errorResponse(c, e.code);
        throw e;
      }
    },
  );
  app.all("/", (c) => {
    c.header("Allow", "POST");
    return errorResponse(c, "METHOD_NOT_ALLOWED");
  });
  return app;
}
