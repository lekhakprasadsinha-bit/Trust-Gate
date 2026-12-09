// Built with Antigravity IDE
import { serve } from "@hono/node-server";
import { createServer } from "node:http";
import { createApp } from "./app.js";
import { loadEnv } from "./config/env.js";
import { createLogger } from "./services/logger.js";
import { createNpmRegistryClient } from "./services/npmRegistry.js";
const config = loadEnv(),
  now = Date.now;
const logger = createLogger({
  level: config.LOG_LEVEL,
  write: (line) => process.stdout.write(line),
  now,
});
const app = createApp({
  config,
  now,
  logger,
  registry: createNpmRegistryClient({ fetchFn: fetch, now }),
});
const server = serve({
  fetch: app.fetch,
  port: config.PORT,
  hostname: "0.0.0.0",
  createServer,
  serverOptions: { requestTimeout: 30000, headersTimeout: 15000 },
});
let closing = false;
function shutdown(code: number) {
  if (code) process.exitCode = code;
  if (closing) return;
  closing = true;
  const deadline = setTimeout(() => process.exit(process.exitCode ?? 0), 10000);
  deadline.unref();
  server.close(() => process.exit(process.exitCode ?? 0));
}
function fatal() {
  logger({ message: "error", requestId: "process", errorName: "Error" });
  shutdown(1);
}
process.once("SIGTERM", () => {
  shutdown(0);
});
process.once("SIGINT", () => {
  shutdown(0);
});
process.on("uncaughtException", fatal);
process.on("unhandledRejection", fatal);
