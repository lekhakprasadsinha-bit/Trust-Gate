// Built with Antigravity IDE
import { serveStatic } from "@hono/node-server/serve-static";
import { existsSync } from "node:fs";
import { Hono } from "hono";
import { compress } from "hono/compress";
import { loadEnv } from "./config/env.js";
import { createGeminiReviewer } from "./services/gemini.js";
import { createLogger } from "./services/logger.js";
import { createNpmRegistryClient } from "./services/npmRegistry.js";
import type { AnalysisDeps } from "./services/analysisService.js";
import { requestContext, errorResponse, type Runtime } from "./middleware/requestContext.js";
import { securityHeaders } from "./middleware/securityHeaders.js";
import { analyzeRoutes } from "./routes/analyze.js";
import { capabilities } from "./routes/capabilities.js";
import { publicPrRoutes } from "./routes/publicPr.js";
export interface AppDeps extends Partial<AnalysisDeps> {
  fetchPr?: typeof fetch;
  staticRoot?: string;
  staticDir?: string;
}
export function createApp(options: AppDeps = {}) {
  const config = options.config ?? loadEnv(),
    now = options.now ?? Date.now;
  const deps = {
    config,
    now,
    reviewer: options.reviewer ?? createGeminiReviewer(config, now),
    registry: options.registry ?? createNpmRegistryClient({ fetchFn: fetch, now }),
    logger:
      options.logger ??
      createLogger({ level: config.LOG_LEVEL, now, write: (line) => process.stdout.write(line) }),
  };
  const app = new Hono<Runtime>();
  app.use("*", requestContext(now, deps.logger), securityHeaders, compress());
  app.use("/api/*", async (c, next) => {
    c.header("Cache-Control", "no-store");
    await next();
  });
  app.get("/api/health", (c) => c.json({ status: "ok" }));
  app.get("/api/capabilities", (c) => c.json(capabilities(deps)));
  for (const path of ["/api/health", "/api/capabilities", "/api/public-pr"])
    app.on(["POST", "PUT", "PATCH", "DELETE"], path, (c) => {
      c.header("Allow", "GET, HEAD");
      return errorResponse(c, "METHOD_NOT_ALLOWED");
    });
  app.route("/api/public-pr", publicPrRoutes(config, now, options.fetchPr ?? fetch));
  app.route("/api/analyze", analyzeRoutes(deps));
  app.all("/api", (c) => errorResponse(c, "NOT_FOUND"));
  app.all("/api/*", (c) => errorResponse(c, "NOT_FOUND"));
  const root = options.staticDir ?? options.staticRoot ?? config.STATIC_DIR;
  if (existsSync(root)) {
    app.use("*", async (c, next) => {
      await next();
      if (c.res.ok)
        c.header(
          "Cache-Control",
          c.req.path.startsWith("/assets/") &&
            !c.res.headers.get("content-type")?.startsWith("text/html")
            ? "public, max-age=31536000, immutable"
            : "no-cache",
        );
    });
    app.use("*", serveStatic({ root }));
    app.get("*", serveStatic({ root, path: "index.html" }));
  }
  app.notFound((c) => errorResponse(c, "NOT_FOUND"));
  app.onError((_, c) => {
    deps.logger({ message: "error", requestId: c.get("requestId"), errorName: "Error" });
    return errorResponse(c, "INTERNAL");
  });
  return app;
}
