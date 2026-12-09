// Built with Antigravity IDE
import { Hono } from "hono";
import { parseDiff } from "../../core/diff/parseDiff.js";
import { DiffParseError } from "../../core/diff/errors.js";
import type { Env } from "../config/env.js";
import { errorResponse, type Runtime } from "../middleware/requestContext.js";
import { rateLimit } from "../middleware/rateLimit.js";

const publicUrl =
  /^https:\/\/github\.com\/([A-Za-z0-9-]{1,39})\/([A-Za-z0-9_.-]{1,100})\/pull\/([1-9]\d{0,9})\/?$/;

/** Registers the SSRF-hardened GET route for importing public GitHub pull request diffs. */
export function publicPrRoutes(config: Env, now: () => number, fetchPr: typeof fetch) {
  const app = new Hono<Runtime>();
  app.get("/", rateLimit(config.RATE_LIMIT_PER_MINUTE, config.TRUST_PROXY_HOPS, now), async (c) => {
    const query = new URL(c.req.url).searchParams;
    if (query.size !== 1) return errorResponse(c, "INVALID_REQUEST");
    const input = query.get("url") ?? "";
    const match = publicUrl.exec(input);
    if (match?.[0] !== input || match[2] === "." || match[2] === "..")
      return errorResponse(c, "INVALID_REQUEST");
    const [, owner = "", repo = "", number = ""] = match;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, 6000);
    try {
      const response = await fetchPr(
        `https://api.github.com/repos/${owner}/${repo}/pulls/${number}`,
        {
          headers: { Accept: "application/vnd.github.diff", "User-Agent": "TrustGate" },
          redirect: "error",
          signal: AbortSignal.any([controller.signal, c.req.raw.signal]),
          credentials: "omit",
        },
      );
      if (response.status === 404 || response.status === 410 || response.status === 451)
        return errorResponse(c, "NOT_FOUND");
      if (
        response.status === 429 ||
        (response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0")
      ) {
        const retry = Number(response.headers.get("retry-after"));
        if (Number.isInteger(retry) && retry > 0 && retry <= 3600)
          c.header("Retry-After", String(retry));
        return errorResponse(c, "PR_RATE_LIMITED");
      }
      if (!response.ok || !response.body) return errorResponse(c, "PR_UNAVAILABLE");
      const length = Number(response.headers.get("content-length"));
      if (length > 800000) return errorResponse(c, "PAYLOAD_TOO_LARGE");
      const reader = response.body.getReader(),
        decoder = new TextDecoder("utf-8", { fatal: true });
      let diff = "",
        bytes = 0;
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          bytes += value.length;
          if (bytes > 800000) return errorResponse(c, "PAYLOAD_TOO_LARGE");
          diff += decoder.decode(value, { stream: true });
          if (diff.length > 200000) return errorResponse(c, "PAYLOAD_TOO_LARGE");
        }
        diff += decoder.decode();
      } finally {
        void reader.cancel().catch(() => undefined);
        reader.releaseLock();
      }
      if (!parseDiff(diff).length) return errorResponse(c, "NO_DIFF");
      return c.json({ diff, reference: `${owner}/${repo}#${number}` });
    } catch (error) {
      if (error instanceof DiffParseError) return errorResponse(c, error.code);
      return errorResponse(c, controller.signal.aborted ? "PR_TIMEOUT" : "PR_UNAVAILABLE");
    } finally {
      clearTimeout(timer);
      controller.abort();
    }
  });
  return app;
}
