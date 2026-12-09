// Built with Antigravity IDE
import { describe, expect, it } from "vitest";
import { createEmptyContext } from "../../../src/core/context.js";
import { secretsDetector } from "../../../src/core/detectors/secrets.js";
import { buildFiles, type FileSpec } from "../../fixtures/diffBuilder.js";
import * as fake from "../../fixtures/fakeSecrets.js";

const context = createEmptyContext("2026-01-01T00:00:00.000Z");
const scan = (...specs: FileSpec[]) => secretsDetector.run(buildFiles(specs), context);
const scanLine = (line: string, path = "src/config.ts") => scan({ path, addedLines: [line] });
const assign = (name: string, value: string) => `const ${name} = "${value}";`;

describe("secrets detector", () => {
  it.each([
    ["Google API key", fake.googleApiKey(), "critical", "high"],
    ["GitHub token", fake.githubToken(), "critical", "high"],
    ["AWS access key id", fake.awsAccessKeyId(), "critical", "high"],
    ["private key header", fake.privateKeyHeader(), "critical", "high"],
    ["Slack token", fake.slackToken(), "high", "high"],
  ])("flags a %s", (_, secret, severity, confidence) => {
    const findings = scanLine(`const value = "${secret}";`);
    expect(findings).toMatchObject([{ severity, confidence, line: 1, source: "rule" }]);
    expect(findings[0]?.evidence).not.toContain(secret);
  });

  it("flags a password assignment as high with medium confidence", () => {
    const findings = scanLine(assign("password", fake.fakePassword()));
    expect(findings).toMatchObject([{ severity: "high", confidence: "medium" }]);
    expect(findings[0]?.evidence).toContain("[REDACTED:passwordAssignment]");
    expect(findings[0]?.evidence).not.toContain(fake.fakePassword());
  });

  it("explains the Gemini exposure and asks for rotation", () => {
    const [finding] = scanLine(fake.googleApiKey());
    expect(finding?.message).toMatch(/Gemini API.*restrict.*rotate/);
    expect(finding?.fix).toMatch(/environment variable.*secret manager.*rotate/);
  });

  it.each([
    "my-example-value",
    "changeme123",
    "your_password_here",
    "xxxxxxxxxxxx",
    "placeholder1",
    "dummy-value-1",
    "test-password",
    "<password-here>",
    "${DB_PASSWORD}",
    "aaaaaaaaaaaa",
  ])("skips the placeholder %s", (value) => {
    expect(scanLine(assign("password", value))).toEqual([]);
  });

  it.each(["tests/login.ts", "docs/setup.md"])("downgrades a password in %s", (path) => {
    const findings = scanLine(assign("password", fake.fakePassword()), path);
    expect(findings).toMatchObject([{ severity: "low", confidence: "low" }]);
  });

  it("does not downgrade a real token in a test file", () => {
    expect(scanLine(fake.githubToken(), "tests/a.test.ts")).toMatchObject([
      { severity: "critical" },
    ]);
  });

  it.each([".env", "api/.env.production"])("flags %s being added", (path) => {
    const findings = scan({ path, status: "added", addedLines: ["PORT=1"] });
    expect(findings).toMatchObject([{ severity: "high", confidence: "high", file: path }]);
    expect(findings[0]?.message).toContain("Environment file added");
  });

  it.each([".env.example", ".env.sample", ".env.template"])("allows %s", (path) => {
    expect(scan({ path, status: "added", addedLines: ["PORT="] })).toEqual([]);
  });

  it("ignores an edit to an existing env file", () => {
    expect(scan({ path: ".env", addedLines: ["PORT=1"] })).toEqual([]);
  });

  it("reports each of several secrets on one line, none visible", () => {
    const line = `${fake.githubToken()} ${fake.awsAccessKeyId()}`;
    const findings = scanLine(line);
    expect(findings).toHaveLength(2);
    expect(new Set(findings.map(({ id }) => id)).size).toBe(2);
    for (const { evidence } of findings) {
      expect(evidence).not.toContain(fake.githubToken());
      expect(evidence).not.toContain(fake.awsAccessKeyId());
    }
  });

  it("caps findings at 50 per file and 200 in total", () => {
    const addedLines = Array.from({ length: 60 }, () => fake.awsAccessKeyId());
    const specs = Array.from({ length: 5 }, (_, i) => ({ path: `src/f${i}.ts`, addedLines }));
    expect(scan({ path: "src/a.ts", addedLines })).toHaveLength(50);
    expect(scan(...specs)).toHaveLength(200);
  });

  it("still scans lines longer than 2000 characters so padding cannot hide a secret", () => {
    const [file] = buildFiles([{ path: "src/a.ts", addedLines: ["x"] }]);
    const text = `${fake.googleApiKey()}${" ".repeat(5000)}`;
    if (!file) throw new Error("no file parsed");
    const long = { ...file, addedLines: [{ line: 1, text }] };
    expect(secretsDetector.run([long], context)).toMatchObject([{ severity: "critical", line: 1 }]);
  });

  it.each(["contest2024!xyz", "latest-release-1", "attestation99"])(
    "does not mistake %s for a test placeholder",
    (value) => {
      expect(scanLine(assign("password", value))).toHaveLength(1);
    },
  );
});
