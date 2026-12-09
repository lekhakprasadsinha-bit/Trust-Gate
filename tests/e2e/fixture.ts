// Built with Antigravity IDE
import { test as base } from "@playwright/test";
import { createApp } from "../../src/server/app.js";
import { loadEnv } from "../../src/server/config/env.js";

// Opt-in for environments that block loopback TCP. Browser requests still pass
// through the real application, including the static asset and API middleware.
export const test = base.extend({
  context: async ({ context, baseURL }, use) => {
    if (process.env.TRUSTGATE_BROWSER_TRANSPORT === "in-process") {
      const app = createApp({
        config: loadEnv({
          NPM_LOOKUP_ENABLED: "false",
          LOG_LEVEL: "error",
          RATE_LIMIT_PER_MINUTE: "1000",
        }),
        logger: () => undefined,
      });
      await context.route("**/*", async (route) => {
        const request = route.request();
        if (new URL(request.url()).origin !== baseURL) {
          await route.abort();
          return;
        }
        const body = request.postData();
        const headers = await request.allHeaders();
        delete headers["accept-encoding"];
        const response = await app.request(request.url(), {
          method: request.method(),
          headers,
          ...(body !== null && { body }),
        });
        await route.fulfill({
          status: response.status,
          headers: Object.fromEntries(response.headers),
          body: Buffer.from(await response.arrayBuffer()),
        });
      });
    }
    await use(context);
  },
});
