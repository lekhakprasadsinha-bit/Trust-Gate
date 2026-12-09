// Built with Antigravity IDE
import { describe, expect, it } from "vitest";
import { EnvValidationError, isAiEnabled, loadEnv } from "../../src/server/config/env.js";

describe("loadEnv", () => {
  it("applies safe defaults when nothing is set", () => {
    const env = loadEnv({});

    expect(env).toEqual({
      PORT: 8080,
      NODE_ENV: "development",
      LOG_LEVEL: "info",
      GEMINI_API_KEY: undefined,
      GEMINI_MODEL: "gemini-3.8-flash",
      GEMINI_FALLBACK_MODEL: "gemini-3.5-flash-lite",
      TRUST_PROXY_HOPS: 0,
      AI_GLOBAL_PER_MINUTE: 30,
      NPM_LOOKUP_ENABLED: true,
      STATIC_DIR: "dist/web",
      RATE_LIMIT_PER_MINUTE: 10,
    });
  });

  it("parses provided values", () => {
    const env = loadEnv({ PORT: "3000", NODE_ENV: "production", RATE_LIMIT_PER_MINUTE: "30" });

    expect(env.PORT).toBe(3000);
    expect(env.NODE_ENV).toBe("production");
    expect(env.RATE_LIMIT_PER_MINUTE).toBe(30);
  });

  it.each(["abc", "0", "70000", "80.5"])("rejects invalid PORT %s", (port) => {
    expect(() => loadEnv({ PORT: port })).toThrow(EnvValidationError);
  });

  it("names the invalid variable without echoing its value", () => {
    expect(() => loadEnv({ PORT: "not-a-port" })).toThrow(
      /^Invalid environment configuration: PORT:/,
    );
    expect(() => loadEnv({ PORT: "not-a-port" })).not.toThrow(/not-a-port/);
  });

  it("rejects an unknown NODE_ENV", () => {
    expect(() => loadEnv({ NODE_ENV: "staging" })).toThrow(EnvValidationError);
  });

  it("allows a missing GEMINI_API_KEY and runs rules-only", () => {
    const env = loadEnv({});

    expect(env.GEMINI_API_KEY).toBeUndefined();
    expect(isAiEnabled(env)).toBe(false);
  });

  it("treats an empty GEMINI_API_KEY as missing", () => {
    expect(isAiEnabled(loadEnv({ GEMINI_API_KEY: "" }))).toBe(false);
  });

  it("enables AI when a key is configured", () => {
    expect(isAiEnabled(loadEnv({ GEMINI_API_KEY: "placeholder" }))).toBe(true);
  });
});
it.each([
  ["TRUST_PROXY_HOPS", "-1"],
  ["AI_GLOBAL_PER_MINUTE", "0"],
  ["NPM_LOOKUP_ENABLED", "yes"],
])("rejects invalid %s", (name, value) => {
  expect(() => loadEnv({ [name]: value })).toThrow(EnvValidationError);
});
it("reads backend overrides", () => {
  expect(
    loadEnv({
      NPM_LOOKUP_ENABLED: "false",
      STATIC_DIR: "public",
      TRUST_PROXY_HOPS: "2",
      AI_GLOBAL_PER_MINUTE: "5",
    }),
  ).toMatchObject({
    NPM_LOOKUP_ENABLED: false,
    STATIC_DIR: "public",
    TRUST_PROXY_HOPS: 2,
    AI_GLOBAL_PER_MINUTE: 5,
  });
  expect(loadEnv({ TRUST_PROXY_HOPS: "1" }).TRUST_PROXY_HOPS).toBe(1);
});
