// Built with Antigravity IDE
import { tmpdir } from "node:os";
import { join } from "node:path";
const port = Number(process.env.TRUSTGATE_TEST_PORT ?? 43179);
const baseURL = `http://127.0.0.1:${port}`;
export default {
  testDir: "./tests/e2e",
  testMatch: "**/*.spec.ts",
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 45000,
  reporter: "list",
  outputDir: join(tmpdir(), "trustgate-browser-results-" + String(port)),
  use: {
    baseURL,
    ...(process.env.TRUSTGATE_BROWSER_CHANNEL && {
      channel: process.env.TRUSTGATE_BROWSER_CHANNEL,
    }),
    browserName: "chromium",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer:
    process.env.TRUSTGATE_BROWSER_TRANSPORT === "in-process"
      ? undefined
      : {
          command: "node dist/node/server/index.js",
          url: baseURL + "/api/health",
          reuseExistingServer: false,
          env: {
            PORT: String(port),
            NODE_ENV: "test",
            GEMINI_API_KEY: "",
            NPM_LOOKUP_ENABLED: "false",
            RATE_LIMIT_PER_MINUTE: "1000",
          },
        },
};
