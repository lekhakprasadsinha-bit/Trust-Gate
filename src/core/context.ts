// Built with Antigravity IDE
import type { DetectorContext } from "./types.js";

/** Context with no registry data, so it is marked offline: nothing can be verified. */
export function createEmptyContext(now: string = new Date().toISOString()): DetectorContext {
  return { packages: new Map(), offline: true, now };
}
