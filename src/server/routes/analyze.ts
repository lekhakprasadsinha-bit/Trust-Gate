// Built with Antigravity IDE
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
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
    bodyLimit({
      maxSize: 1048576,
      onError: (c: Context<Runtime>) => errorResponse(c, "PAYLOAD_TOO_LARGE"),
    }),
    async (c) => {
      if (c.req.header("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json")
        return errorResponse(c, "UNSUPPORTED_MEDIA_TYPE");
      let value: unknown;
      try {
        value = await c.req.json();
      } catch {
        return errorResponse(c, "INVALID_REQUEST");
      }
      const parsed = schema.safeParse(value);
      if (!parsed.success) return errorResponse(c, "INVALID_REQUEST");
      try {
        return c.json(await service.analyze({ ...parsed.data, requestId: c.get("requestId") }));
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
