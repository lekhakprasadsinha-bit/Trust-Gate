// Built with Antigravity IDE
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.resetModules();
  vi.doUnmock("react-dom/client");
  vi.unstubAllGlobals();
});

it("throws when #root element is missing", async () => {
  vi.stubGlobal("document", { getElementById: vi.fn(() => null) });
  await expect(import("../../../src/web/main.js")).rejects.toThrow("Root element #root not found");
});

it("mounts App into #root when present", async () => {
  const render = vi.fn();
  const createRoot = vi.fn(() => ({ render }));
  const rootElement = { id: "root" };

  vi.doMock("react-dom/client", () => ({ createRoot }));
  vi.stubGlobal("document", { getElementById: vi.fn(() => rootElement) });

  await import("../../../src/web/main.js");

  expect(createRoot).toHaveBeenCalledWith(rootElement);
  expect(render).toHaveBeenCalledTimes(1);
});
