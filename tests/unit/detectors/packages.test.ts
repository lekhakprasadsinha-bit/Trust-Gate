// Built with Antigravity IDE
import { describe, expect, it } from "vitest";
import { popularPackages } from "../../../src/core/data/popularPackages.js";
import {
  collectPackageRefs,
  isValidPackageName,
  packagesDetector,
} from "../../../src/core/detectors/packages.js";
import type { PackageLookup } from "../../../src/core/types.js";
import { buildFiles, type FileSpec } from "../../fixtures/diffBuilder.js";

const now = "2026-06-30T00:00:00.000Z";
const old: PackageLookup = { exists: true, createdAt: "2015-01-01T00:00:00.000Z" };
const missing: PackageLookup = { exists: false };

const manifest = (...addedLines: string[]): FileSpec => ({ path: "package.json", addedLines });
const source = (...addedLines: string[]): FileSpec => ({ path: "src/app.ts", addedLines });
const rules = (...addedLines: string[]): FileSpec => ({ path: "AGENTS.md", addedLines });
const names = (spec: FileSpec) => collectPackageRefs(buildFiles([spec])).map(({ name }) => name);

function run(spec: FileSpec, lookups: Record<string, PackageLookup> = {}, offline = false) {
  const context = { packages: new Map(Object.entries(lookups)), offline, now };
  return packagesDetector.run(buildFiles([spec]), context);
}

describe("isValidPackageName", () => {
  it.each(["react", "@scope/pkg", "lodash.get", "a_b~c-1", "a".repeat(214)])("accepts %s", (n) => {
    expect(isValidPackageName(n)).toBe(true);
  });

  it.each([
    "",
    "React",
    "..",
    "../etc",
    "a/b",
    "@scope/../x",
    "@scope",
    "_private",
    "http://x.io/p",
    "git+ssh:x",
    "a b",
    "a%2fb",
    "a".repeat(215),
  ])("rejects %j", (name) => {
    expect(isValidPackageName(name)).toBe(false);
  });
});

describe("collectPackageRefs", () => {
  it("reads dependency entries with every kind of specifier", () => {
    const spec = manifest(
      '"a": "^1.2.3",',
      '"b": "latest",',
      '"c": "*",',
      '"d": "github:me/d",',
      '"e": "git+https://host/e.git",',
      '"f": "https://host/f.tgz",',
      '"@s/g": ">= 2.0.0 <3",',
      '"dependencies": { "h": "1.x" }',
    );
    expect(names(spec)).toEqual(["a", "b", "c", "d", "e", "f", "@s/g", "h"]);
  });

  it("marks file, link and workspace dependencies as local", () => {
    const spec = manifest('"a": "file:../a",', '"b": "link:./b",', '"c": "workspace:*"');
    expect(collectPackageRefs(buildFiles([spec]))).toMatchObject([
      { name: "a", local: true },
      { name: "b", local: true },
      { name: "c", local: true },
    ]);
  });

  it("follows an npm: alias to the real package", () => {
    expect(names(manifest('"alias": "npm:@scope/real@^2"'))).toEqual(["@scope/real"]);
  });

  it("ignores non-dependency keys and script commands", () => {
    const spec = manifest(
      '"name": "1.0.0",',
      '"version": "2.0.0",',
      '"node": ">=22",',
      '"packageManager": "10.0.0",',
      '"url": "git+https://host/r.git",',
      '"build": "tsc -p .",',
    );
    expect(names(spec)).toEqual([]);
  });

  it("reads every import form and normalises subpaths", () => {
    const spec = source(
      'import a from "alpha/sub";',
      'import "beta";',
      "const c = require('gamma');",
      'const d = await import("@scope/delta/deep");',
      '} from "epsilon";',
      'export * from "zeta";',
    );
    expect(names(spec)).toEqual(["alpha", "beta", "gamma", "@scope/delta", "epsilon", "zeta"]);
  });

  it("skips relative paths, aliases, built-ins and comments", () => {
    const spec = source(
      'import a from "./a";',
      'import b from "/abs";',
      'import c from "node:fs";',
      'import d from "#internal";',
      'import e from "@/lib";',
      'import f from "~/lib";',
      'import g from "path";',
      'import h from "fs/promises";',
      '// import i from "commented";',
      "const q = \"select * from 'users'\";",
    );
    expect(names(spec)).toEqual([]);
  });

  it.each([
    'import { serve } from "bun:sqlite";',
    'import test from "bun:test";',
    'import routes from "virtual:generated-pages";',
    'import pwa from "virtual:pwa-register/react";',
    'import { page } from "$app/stores";',
    'import Button from "$lib/components/Button.svelte";',
    'import env from "$env/static/private";',
    'import x from "jsr:@std/path";',
    'import y from "npm:left-pad";',
    'import z from "https://deno.land/x/mod.ts";',
    'const w = await import("data:text/javascript,1");',
    'const v = require("virtual:icons");',
  ])("ignores scheme and alias specifier %s", (line) => {
    expect(names(source(line))).toEqual([]);
  });

  it("does not flag scheme or alias imports as missing or unverified", () => {
    const findings = run(
      source(
        'import { Database } from "bun:sqlite";',
        'import routes from "virtual:generated-pages";',
        'import Button from "$lib/Button.svelte";',
      ),
      {},
      true,
    );
    expect(findings).toEqual([]);
  });

  it("still reads bare packages next to ignored specifiers", () => {
    const spec = source('import a from "bun:test";', 'import b from "alpha";');
    expect(names(spec)).toEqual(["alpha"]);
  });

  it("reads install commands in agent rule files and stops at separators", () => {
    const spec = rules(
      "npm install -D alpha beta@1.2 && echo done",
      "yarn add gamma; ls",
      "pnpm add @scope/delta | tee log",
      "npx epsilon --write src",
      "Run `npm install` before you start.",
      "Run npm i before testing.",
      "pip install requests",
    );
    expect(names(spec)).toEqual(["alpha", "beta", "gamma", "@scope/delta", "epsilon"]);
  });

  it("ignores install commands outside agent rule files", () => {
    expect(names({ path: "README.md", addedLines: ["npm install alpha"] })).toEqual([]);
  });

  it("dedupes by name and origin", () => {
    const files = buildFiles([
      source('import a from "alpha";', 'import b from "alpha/x";'),
      manifest('"alpha": "^1.0.0"'),
    ]);
    expect(collectPackageRefs(files).map(({ origin }) => origin)).toEqual(["dependency", "import"]);
  });

  it("keeps at most 100 refs, dependencies first", () => {
    const imports = Array.from({ length: 120 }, (_, i) => `import "pkg-${i}";`);
    const files = buildFiles([source(...imports), manifest('"late-dep": "1.0.0"')]);
    const refs = collectPackageRefs(files);
    expect(refs).toHaveLength(100);
    expect(refs[0]?.name).toBe("late-dep");
  });
});

describe("packages detector", () => {
  it.each([
    ["dependency", manifest('"ghost-widget-kit": "^1.0.0"'), "critical", "high"],
    ["instruction", rules("npm i ghost-widget-kit"), "critical", "high"],
    ["import", source('import "ghost-widget-kit";'), "high", "medium"],
  ])("flags a missing %s package", (_, spec, severity, confidence) => {
    const findings = run(spec, { "ghost-widget-kit": missing });
    expect(findings).toMatchObject([{ severity, confidence, line: 1 }]);
    expect(findings[0]?.message).toContain("does not exist on the registry");
  });

  it("mentions path aliases only for imports", () => {
    const lookups = { "ghost-widget-kit": missing };
    expect(run(source('import "ghost-widget-kit";'), lookups)[0]?.message).toContain("path alias");
    expect(run(manifest('"ghost-widget-kit": "1.0.0"'), lookups)[0]?.message).not.toContain(
      "path alias",
    );
  });

  it.each([
    ["29 days", "2026-06-01T00:00:00.000Z", 1],
    ["30 days", "2026-05-31T00:00:00.000Z", 0],
  ])("treats a package created %s ago correctly", (_, createdAt, expected) => {
    const findings = run(manifest('"fresh-widget-kit": "1.0.0"'), {
      "fresh-widget-kit": { exists: true, createdAt },
    });
    expect(findings).toHaveLength(expected);
    if (expected) expect(findings[0]?.message).toContain("very new package");
  });

  it("accepts an existing package with no creation date", () => {
    expect(
      run(manifest('"some-widget-kit": "1.0.0"'), { "some-widget-kit": { exists: true } }),
    ).toEqual([]);
  });

  it.each([
    ["axois-x", 0],
    ["expres", 1],
    ["loadsh", 1],
    ["lodahs", 1],
    ["axois", 1],
    ["raect", 1],
    ["exrpess", 1],
    ["tyepscrpit", 1],
    ["lodahs-es", 1],
    ["typescrpt", 1],
    ["typscrpt", 1],
    ["axio", 1],
    ["vit", 0],
    ["hsadol", 0],
    ["rceat", 0],
    ["lodahs-xyz", 0],
    ["normal-helper-kit", 0],
  ])("applies the length and transposition rules to %s", (name, expected) => {
    expect(run(manifest(`"${name}": "1.0.0"`), { [name]: old })).toHaveLength(expected);
  });

  it("identifies lodash as the popular package resembled by adjacent swap lodahs", () => {
    const [finding] = run(manifest('"lodahs": "1.0.0"'), { lodahs: old });
    expect(finding).toMatchObject({
      id: "packages:lookalike-dependency:lodahs:package.json:1",
      severity: "high",
      confidence: "medium",
    });
    expect(finding?.message).toContain("name resembles lodash");
  });

  it("handles max-length package names quickly without false-positive lookalikes", () => {
    const longName = "a".repeat(214);
    expect(run(manifest(`"${longName}": "1.0.0"`), { [longName]: old })).toEqual([]);
  });

  it("preserves offline unverified warning alongside lookalike detection", () => {
    const findings = run(source('import "lodahs";'), {}, true);
    expect(findings).toHaveLength(2);
    expect(findings.map((f) => f.severity).sort()).toEqual(["high", "low"]);
    expect(findings.some((f) => f.message.includes("name resembles lodash"))).toBe(true);
    expect(findings.some((f) => f.message.includes("offline, no registry access"))).toBe(true);
  });

  it("names the popular package a lookalike resembles", () => {
    const [finding] = run(manifest('"expres": "1.0.0"'), { expres: old });
    expect(finding).toMatchObject({ severity: "high", confidence: "medium" });
    expect(finding?.message).toContain("name resembles express");
  });

  it("does not compare names inside the same scope", () => {
    expect(run(manifest('"@babel/node": "1.0.0"'), { "@babel/node": old })).toEqual([]);
  });

  it("reports nothing for an exact popular name", () => {
    expect(run(manifest('"react": "19.0.0"'), { react: old })).toEqual([]);
  });

  it("aggregates unverified names into one finding per file", () => {
    const imports = Array.from({ length: 7 }, (_, i) => `import "widget-kit-number-${i}";`);
    const findings = run(source(...imports), { "widget-kit-number-0": "unknown" });
    const unverified = findings.filter(({ severity }) => severity === "low");
    expect(unverified).toHaveLength(1);
    expect(unverified[0]?.message).toContain("7 package name(s) not verified");
    expect(unverified[0]?.message).toContain("registry lookup unavailable");
    expect(unverified[0]?.message).not.toContain("number-5");
  });

  it("says when verification failed because it is offline", () => {
    const [finding] = run(source('import "react";'), {}, true);
    expect(finding).toMatchObject({ severity: "low", confidence: "low" });
    expect(finding?.message).toMatch(/not verified \(offline/);
  });

  it("does not look up local dependencies", () => {
    expect(run(manifest('"@acme/ui-kit": "workspace:*"'), { "@acme/ui-kit": missing })).toEqual([]);
  });

  it("redacts secrets found on a flagged line", () => {
    const secret = ["gh", "p_", "Ab1".repeat(12)].join("");
    const spec = source(`import "ghost-widget-kit"; // ${secret}`);
    expect(run(spec, { "ghost-widget-kit": missing })[0]?.evidence).not.toContain(secret);
  });
});

describe("popular package data", () => {
  it("holds unique, valid names", () => {
    expect(new Set(popularPackages.names).size).toBe(popularPackages.names.length);
    expect(popularPackages.names.filter((name) => !isValidPackageName(name))).toEqual([]);
  });
});
