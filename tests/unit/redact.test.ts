// Built with Antigravity IDE
import { describe, expect, it } from "vitest";
import { redactSecrets, toEvidence } from "../../src/core/redact.js";
import * as fake from "../fixtures/fakeSecrets.js";

describe("redactSecrets", () => {
  it("replaces a secret with its kind", () => {
    expect(redactSecrets(`key=${fake.googleApiKey()};`)).toBe("key=[REDACTED:googleApiKey];");
  });

  it("replaces every secret in a line", () => {
    expect(redactSecrets(`${fake.githubToken()} and ${fake.slackToken()}`)).toBe(
      "[REDACTED:githubToken] and [REDACTED:slackToken]",
    );
  });

  it("leaves ordinary text unchanged", () => {
    expect(redactSecrets("const a = 1;")).toBe("const a = 1;");
  });

  it("removes key material that follows a private key header", () => {
    const body = "MIIEow".repeat(10);
    const text = `${fake.privateKeyHeader()}\n+${body}\n`;
    expect(redactSecrets(text)).not.toContain(body);
  });
});

describe("toEvidence", () => {
  it("trims the line", () => {
    expect(toEvidence("   run();  ")).toBe("run();");
  });

  it("never contains a secret", () => {
    for (const secret of [fake.googleApiKey(), fake.githubToken(), fake.awsAccessKeyId()]) {
      expect(toEvidence(`const value = "${secret}";`)).not.toContain(secret);
    }
  });

  it("redacts before truncating so no partial secret survives", () => {
    const secret = fake.githubToken();
    const evidence = toEvidence(`${"a".repeat(140)} ${secret}`);
    expect(evidence).not.toContain(secret.slice(0, 8));
    expect(evidence).toHaveLength(160);
  });

  it("hides a password whose closing quote was cut off", () => {
    expect(toEvidence(`password = "${fake.fakePassword()}`)).not.toContain(fake.fakePassword());
  });

  it("truncates with an ellipsis at the given length", () => {
    expect(toEvidence("abcdefghij", 5)).toBe("abcd…");
  });

  it("keeps text that is exactly the maximum length", () => {
    expect(toEvidence("abcde", 5)).toBe("abcde");
  });
});

describe("redaction is idempotent", () => {
  it("keeps the original label when text is redacted twice", () => {
    const once = redactSecrets(`const apiKey = "${["AI", "za", "Q".repeat(35)].join("")}";`);
    expect(once).toContain("[REDACTED:googleApiKey]");
    expect(redactSecrets(once)).toBe(once);
  });
});

it("redacts password-bearing connection URLs without removing their hosts", () => {
  const password = fake.fakePassword();
  const text = "postgresql://review:" + password + "@example.invalid/db";
  const result = redactSecrets(text);
  expect(result).toBe("postgresql://review:[REDACTED:urlPassword]@example.invalid/db");
  expect(redactSecrets(result)).toBe(result);
});
