// Built with Antigravity IDE
import type { IncomingMessage, ServerResponse } from "node:http";
import { getRequestListener } from "@hono/node-server";
import { createApp } from "../src/server/app.js";

const app = createApp();
const listener = getRequestListener(app.fetch, { hostname: "localhost" });

export default function handler(req: IncomingMessage, res: ServerResponse) {
  const url = req.url ?? "/api";
  if (!/^\/api(?:\/|\?|$)/.test(url)) {
    const suffix = url.startsWith("/") || url.startsWith("?") ? url : `/${url}`;
    req.url = `/api${suffix}`;
  }
  return listener(req, res);
}
