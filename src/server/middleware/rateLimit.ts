// Built with Antigravity IDE
// Updated with Google Antigravity: hardened trusted-proxy IP extraction and direct-connection defaults.
import { isIP } from "node:net";
import type { MiddlewareHandler } from "hono";
import { FixedWindowLimiter } from "../lib/fixedWindowLimiter.js";
import { errorResponse, type Runtime } from "./requestContext.js";

function rightmostTrustedIps(header: string | undefined, hops: number): string[] | undefined {
  if (!header || !Number.isInteger(hops) || hops <= 0) return undefined;
  const collected: string[] = [];
  let end = header.length;
  while (collected.length < hops && end > 0) {
    const comma = header.lastIndexOf(",", end - 1);
    const segment = header.slice(comma + 1, end).trim();
    if (!segment || segment.includes("%") || !isIP(segment)) return undefined;
    collected.push(segment);
    if (comma === -1) break;
    end = comma;
  }
  return collected.length === hops ? collected : undefined;
}

export function clientIp(header: string | undefined, hops: number, socket?: string) {
  const trusted = rightmostTrustedIps(header, hops);
  const ip = trusted ? trusted[hops - 1] : socket;
  if (!ip || !isIP(ip) || ip.includes("%")) return "unknown";
  return isIP(ip) === 6 ? new URL("http://[" + ip + "]/").hostname : ip;
}
function socketAddress(bindings?: Runtime["Bindings"]) {
  return bindings?.incoming?.socket.remoteAddress;
}
export function rateLimit(
  limit: number,
  hops: number,
  now: () => number,
): MiddlewareHandler<Runtime> {
  const limiter = new FixedWindowLimiter({ limit, windowMs: 60000, maxKeys: 10000, now });
  return async (c, next) => {
    const decision = limiter.hit(
      clientIp(c.req.header("x-forwarded-for"), hops, socketAddress(c.env)),
    );
    if (!decision.allowed) {
      c.header("Retry-After", String(decision.retryAfterSeconds));
      return errorResponse(c, "RATE_LIMITED");
    }
    await next();
  };
}
