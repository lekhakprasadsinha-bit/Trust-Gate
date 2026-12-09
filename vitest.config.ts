// Built with Antigravity IDE
import { defineConfig } from "vitest/config";

/**
 * Coverage targets are declared now but only enforced once the core modules exist.
 * Set `enforceThresholds` to true to make `npm run test:coverage` fail below target.
 */
const coverageGate = {
  enforceThresholds: true,
  thresholds: {
    lines: 90,
    functions: 90,
    statements: 90,
    branches: 85,
  },
};

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["src/core/**/*.ts", "src/server/**/*.ts", "src/cli/**/*.ts"],
      exclude: ["src/server/index.ts"],
      reporter: ["text", "html", "lcov"],
      ...(coverageGate.enforceThresholds ? { thresholds: coverageGate.thresholds } : {}),
    },
  },
});
