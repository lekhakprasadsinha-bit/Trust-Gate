// Built with Antigravity IDE
import { describe, expect, it } from "vitest";
import { findSecrets, SECRET_PATTERNS } from "../../src/core/secretPatterns.js";
import * as fake from "../fixtures/fakeSecrets.js";

const kinds = (line: string) => findSecrets(line).map((match) => match.kind);

describe("findSecrets", () => {
  it.each([
    ["googleApiKey", fake.googleApiKey()],
    ["githubToken", fake.githubToken()],
    ["githubToken", fake.githubFineGrainedToken()],
    ["awsAccessKeyId", fake.awsAccessKeyId()],
    ["privateKeyHeader", fake.privateKeyHeader()],
    ["privateKeyHeader", fake.privateKeyHeader("")],
    ["slackToken", fake.slackToken()],
  ])("finds %s", (kind, secret) => {
    expect(findSecrets(`x = ${secret};`)[0]).toMatchObject({ kind, start: 4 });
  });

  it.each(["o", "u", "s", "r"])("finds gh%s_ tokens", (prefix) => {
    expect(kinds(fake.githubToken(prefix))).toEqual(["githubToken"]);
  });

  it.each(["password", "DB_PASSWD", "clientSecret", "api_key", "apiKey", "API KEY", "token"])(
    "finds a quoted literal assigned to %s",
    (name) => {
      for (const line of [
        `${name} = "${fake.fakePassword()}"`,
        `"${name}": '${fake.fakePassword()}'`,
      ]) {
        expect(kinds(line)).toEqual(["passwordAssignment"]);
      }
    },
  );

  it("spans only the value of an assignment", () => {
    const line = `password: "${fake.fakePassword()}",`;
    const [match] = findSecrets(line);
    expect(line.slice(match?.start, match?.end)).toBe(fake.fakePassword());
  });

  it.each([
    "const token = getToken();",
    'const password = "short";',
    "const secret = process.env.SECRET;",
    'const tokenizer = "whitespace-based";',
    'if (password === "") return;',
    "const sha = 'AKIAshort';",
  ])("ignores normal code: %s", (line) => {
    expect(findSecrets(line)).toEqual([]);
  });

  it("returns multiple secrets sorted by start", () => {
    const line = `${fake.awsAccessKeyId()} ${fake.googleApiKey()} ${fake.githubToken()}`;
    expect(kinds(line)).toEqual(["awsAccessKeyId", "googleApiKey", "githubToken"]);
  });

  it("merges overlaps and keeps the specific kind", () => {
    const line = `token = "prefix-${fake.githubToken()}"`;
    const matches = findSecrets(line);
    expect(matches).toEqual([{ kind: "githubToken", start: 9, end: line.length - 1 }]);
  });

  it("gives the same result on repeated calls", () => {
    const line = fake.googleApiKey();
    expect(findSecrets(line)).toEqual(findSecrets(line));
  });

  it("stays fast on a very long hostile line", () => {
    expect(findSecrets('token="'.repeat(50_000)).length).toBeLessThanOrEqual(50_000);
  });

  it("describes every pattern", () => {
    expect(SECRET_PATTERNS.every((pattern) => pattern.description.length > 0)).toBe(true);
  });
});
