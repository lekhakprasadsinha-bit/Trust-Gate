// Built with Antigravity IDE
// Updated with Google Antigravity: regression tests for direct connections, spoofed headers, and proxy chains.
import { expect, it } from "vitest";
import { clientIp } from "../../src/server/middleware/rateLimit.js";
it.each([
  ["192.0.2.1, 192.0.2.2", 0, "127.0.0.1"],
  ["198.51.100.99", 0, "127.0.0.1"],
  ["192.0.2.1, 192.0.2.2", 1, "192.0.2.2"],
  ["ignored, 192.0.2.2", 1, "192.0.2.2"],
  ["203.0.113.5, 198.51.100.7, 35.191.0.1", 2, "198.51.100.7"],
  ["192.0.2.1, 192.0.2.2", 2, "192.0.2.1"],
  ["bad", 1, "127.0.0.1"],
  ["192.0.2.1, ", 1, "127.0.0.1"],
  [",192.0.2.1", 2, "127.0.0.1"],
  ["192.0.2.1, fe80::1%eth0", 1, "127.0.0.1"],
  [undefined, 1, "127.0.0.1"],
  ["192.0.2.1", 2, "127.0.0.1"],
  ["192.0.2.1", -1, "127.0.0.1"],
  ["192.0.2.1", 1.5, "127.0.0.1"],
  ["2001:db8:0:0::1", 1, "[2001:db8::1]"],
] as const)("resolves %s at depth %s", (header, hops, result) => {
  expect(clientIp(header, hops, "127.0.0.1")).toBe(result);
});
it("shares unknown bucket when direct socket is absent", () => {
  expect(clientIp(undefined, 0)).toBe("unknown");
  expect(clientIp("198.51.100.9", 0)).toBe("unknown");
  expect(clientIp(undefined, 1)).toBe("unknown");
});
