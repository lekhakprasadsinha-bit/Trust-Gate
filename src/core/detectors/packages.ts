// Built with Antigravity IDE
import { popularPackages } from "../data/popularPackages.js";
import type { Detector, DetectorContext, DiffFile, Finding, PackageLookup } from "../types.js";
import { isAgentRuleFile } from "./agentRules.js";
import { capFindings, createFinding, type FindingDraft } from "./findings.js";
import { findInstallCommands } from "./installCommands.js";
import { scannableLines } from "./text.js";

export interface PackageRef {
  name: string;
  file: string;
  line: number;
  origin: "dependency" | "import" | "instruction";
  /** Set for file:, link: and workspace: dependencies, which do not come from the registry. */
  local?: true;
}

interface Candidate {
  ref: PackageRef;
  text: string;
}

const MAX_PACKAGE_REFS = 100;
const MAX_NAME_LENGTH = 214;
const NEW_PACKAGE_DAYS = 30;
const MILLISECONDS_PER_DAY = 86_400_000;
const MAX_LISTED_UNVERIFIED = 5;
/** Order in which refs survive the cap: declared dependencies matter most. */
const ORIGIN_RANK: Readonly<Record<PackageRef["origin"], number>> = {
  dependency: 0,
  instruction: 1,
  import: 2,
};

const PACKAGE_NAME = /^(?:@[a-z0-9~-][a-z0-9._~-]*\/)?[a-z0-9~-][a-z0-9._~-]*$/;
const DEPENDENCY_ENTRY = /"([^"]+)"\s{0,10}:\s{0,10}"([^"]*)"/g;
const VERSION_SPECIFIER =
  /^(?:latest$|\*|(?:npm|github|file|link|workspace):|git\+|https?:\/\/|\s{0,5}(?:[\^~]|[<>]=?|=)?\s{0,5}v?\d+(?:$|[.\s|x-]))/;
const LOCAL_SPECIFIER = /^(?:file|link|workspace):/;
const NON_DEPENDENCY_KEYS = new Set(
  "name version description main module type license author homepage packageManager node npm pnpm yarn url registry".split(
    " ",
  ),
);
const SOURCE_FILE = /\.(?:[tj]sx?|[mc]js)$/i;
const COMMENT_LINE = /^\s*(?:\/\/|\*|\/\*)/;
const IMPORT_PATTERNS: readonly RegExp[] = [
  /^\s*(?:import\b|export\b|\})[^"'`]*?\bfrom\s{0,10}["']([^"']+)["']/g,
  /^\s*import\s{0,10}["']([^"']+)["']/g,
  /(?<![.\w$])(?:require|import)\s{0,10}\(\s{0,10}["']([^"']+)["']\s{0,10}\)/g,
];
/**
 * Relative and absolute paths, path aliases ($lib, ~, @/) and scheme specifiers
 * (node:, bun:, jsr:, npm:, virtual:, https:) that never resolve to a bare npm name.
 */
const NOT_BARE = /^(?:\.|\/|#|~|\$|@\/|[a-z][\w+.-]*:)/i;
const NODE_BUILTINS = new Set(
  "assert async_hooks buffer child_process cluster console constants crypto dgram diagnostics_channel dns domain events fs http http2 https inspector module net os path perf_hooks process punycode querystring readline repl stream string_decoder sys timers tls trace_events tty url util v8 vm wasi worker_threads zlib".split(
    " ",
  ),
);
const POPULAR = new Set(popularPackages.names);

export function isValidPackageName(name: string): boolean {
  return name.length <= MAX_NAME_LENGTH && PACKAGE_NAME.test(name);
}

function stripVersion(specifier: string): string {
  const at = specifier.lastIndexOf("@");
  return at > 0 ? specifier.slice(0, at) : specifier;
}

function dependencyCandidates(file: DiffFile): Candidate[] {
  return scannableLines(file).flatMap(({ line, text }) =>
    Array.from(text.matchAll(DEPENDENCY_ENTRY), ([, key = "", value = ""]) => {
      if (NON_DEPENDENCY_KEYS.has(key) || !VERSION_SPECIFIER.test(value)) return [];
      // An npm: alias installs the target package, not the name used as the key.
      const name = value.startsWith("npm:") ? stripVersion(value.slice(4)) : key;
      const ref: PackageRef = { name, file: file.path, line, origin: "dependency" };
      if (LOCAL_SPECIFIER.test(value)) ref.local = true;
      return [{ ref, text }];
    }).flat(),
  );
}

function toPackageName(specifier: string): string | undefined {
  if (NOT_BARE.test(specifier)) return undefined;
  const segments = specifier.split("/");
  const name = segments.slice(0, specifier.startsWith("@") ? 2 : 1).join("/");
  return NODE_BUILTINS.has(name) ? undefined : name;
}

function importCandidates(file: DiffFile): Candidate[] {
  return scannableLines(file)
    .filter(({ text }) => !COMMENT_LINE.test(text))
    .flatMap(({ line, text }) =>
      IMPORT_PATTERNS.flatMap((pattern) =>
        Array.from(text.matchAll(pattern), ([, specifier = ""]) => toPackageName(specifier)),
      )
        .filter((name) => name !== undefined)
        .map((name) => ({ ref: { name, file: file.path, line, origin: "import" }, text })),
    );
}

function instructionCandidates(file: DiffFile): Candidate[] {
  return scannableLines(file).flatMap(({ line, text }) =>
    findInstallCommands(text)
      .filter(({ runner }) => runner === "node")
      .flatMap(({ targets }) => targets)
      .map((target) => ({
        ref: { name: stripVersion(target), file: file.path, line, origin: "instruction" },
        text,
      })),
  );
}

function fileCandidates(file: DiffFile): Candidate[] {
  if (isAgentRuleFile(file.path)) return instructionCandidates(file);
  if (file.path.split("/").at(-1) === "package.json") return dependencyCandidates(file);
  return SOURCE_FILE.test(file.path) ? importCandidates(file) : [];
}

function collectCandidates(files: readonly DiffFile[]): Candidate[] {
  const unique = new Map<string, Candidate>();
  for (const candidate of files.flatMap(fileCandidates)) {
    const { name, origin, local } = candidate.ref;
    if (!isValidPackageName(name)) continue;
    const key = `${origin}:${name}`;
    const existing = unique.get(key);
    if (!existing || (existing.ref.local && !local)) unique.set(key, candidate);
  }
  return [...unique.values()]
    .sort((a, b) => ORIGIN_RANK[a.ref.origin] - ORIGIN_RANK[b.ref.origin])
    .slice(0, MAX_PACKAGE_REFS);
}

export function collectPackageRefs(files: readonly DiffFile[]): PackageRef[] {
  return collectCandidates(files).map(({ ref }) => ref);
}

/**
 * Bounded Optimal String Alignment (restricted Damerau-Levenshtein) distance.
 * Counts adjacent swaps at cost 1 and exits early (`limit + 1`) once the bound cannot be met.
 */
function boundedDistance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let twoRowsBack: number[] = [];
  let previous = Array.from({ length: b.length + 1 }, (_, column) => column);
  for (let row = 1; row <= a.length; row += 1) {
    const current = [row];
    let rowMinimum = row;
    for (let column = 1; column <= b.length; column += 1) {
      const substitution = a[row - 1] === b[column - 1] ? 0 : 1;
      let cost = Math.min(
        (previous[column] ?? 0) + 1,
        (current[column - 1] ?? 0) + 1,
        (previous[column - 1] ?? 0) + substitution,
      );
      if (row > 1 && column > 1 && a[row - 1] === b[column - 2] && a[row - 2] === b[column - 1]) {
        cost = Math.min(cost, (twoRowsBack[column - 2] ?? 0) + 1);
      }
      current.push(cost);
      rowMinimum = Math.min(rowMinimum, cost);
    }
    if (rowMinimum > limit) return limit + 1;
    twoRowsBack = previous;
    previous = current;
  }
  return previous[b.length] ?? limit + 1;
}

function scopeOf(name: string): string | undefined {
  return name.startsWith("@") ? name.split("/", 1)[0] : undefined;
}

function findLookalike(name: string): string | undefined {
  if (name.length < 4 || POPULAR.has(name)) return undefined;
  const limit = name.length >= 8 ? 2 : 1;
  const scope = scopeOf(name);
  let closest: string | undefined;
  let closestDistance = limit + 1;
  for (const popular of popularPackages.names) {
    // Names inside one scope belong to one publisher, so they cannot be squatted.
    if (scope !== undefined && scopeOf(popular) === scope) continue;
    const distance = boundedDistance(name, popular, limit);
    if (distance < closestDistance) {
      closest = popular;
      closestDistance = distance;
    }
  }
  return closest;
}

function isVeryNew(createdAt: string | undefined, now: string): boolean {
  if (createdAt === undefined) return false;
  const ageInDays = (Date.parse(now) - Date.parse(createdAt)) / MILLISECONDS_PER_DAY;
  return ageInDays < NEW_PACKAGE_DAYS;
}

type Assessment = Pick<FindingDraft, "rule" | "severity" | "confidence" | "message" | "fix">;

function assessLookup(
  { name, origin }: PackageRef,
  lookup: Exclude<PackageLookup, "unknown">,
  now: string,
): Assessment | undefined {
  if (!lookup.exists) {
    const isImport = origin === "import";
    return {
      rule: `missing-${origin}:${name}`,
      severity: isImport ? "high" : "critical",
      confidence: isImport ? "medium" : "high",
      message: `"${name}": package does not exist on the registry (possible hallucinated package)${
        isImport ? "; it might also be a path alias." : "."
      }`,
      fix: "Remove it or replace it with the real package. Do not publish or install the missing name.",
    };
  }
  if (!isVeryNew(lookup.createdAt, now)) return undefined;
  return {
    rule: `new-${origin}:${name}`,
    severity: "high",
    confidence: "medium",
    message: `"${name}": very new package, published less than ${NEW_PACKAGE_DAYS} days ago.`,
    fix: "Check the publisher, source repository and install scripts before depending on it.",
  };
}

function assessName({ name, origin }: PackageRef): Assessment | undefined {
  const popular = findLookalike(name);
  if (popular === undefined) return undefined;
  return {
    rule: `lookalike-${origin}:${name}`,
    severity: "high",
    confidence: "medium",
    message: `"${name}": name resembles ${popular}. It may be a typo or an impersonating package.`,
    fix: `Confirm you meant "${name}" and not "${popular}".`,
  };
}

function toFinding({ ref, text }: Candidate, assessment: Assessment): Finding {
  return createFinding("packages", {
    ...assessment,
    file: ref.file,
    line: ref.line,
    evidence: text,
  });
}

/** One note per file, so an offline run does not report every single package. */
function unverifiedFindings(refs: readonly PackageRef[], ctx: DetectorContext): Finding[] {
  const byFile = new Map<string, PackageRef[]>();
  for (const ref of refs) {
    const group = byFile.get(ref.file);
    if (group) group.push(ref);
    else byFile.set(ref.file, [ref]);
  }

  return Array.from(byFile, ([file, fileRefs]) => {
    const names = [...new Set(fileRefs.map(({ name }) => name))];
    const listed = names.slice(0, MAX_LISTED_UNVERIFIED).join(", ");
    const reason = ctx.offline ? "offline, no registry access" : "registry lookup unavailable";
    return createFinding("packages", {
      rule: "unverified",
      file,
      line: fileRefs[0]?.line,
      severity: "low",
      confidence: "low",
      evidence: listed,
      message: `${names.length} package name(s) not verified (${reason}): ${listed}.`,
      fix: "Check that these packages exist and are the ones you intend to use.",
    });
  });
}

export const packagesDetector: Detector = {
  id: "packages",
  run(files, ctx) {
    const findings: Finding[] = [];
    const unverified: PackageRef[] = [];
    for (const candidate of collectCandidates(files)) {
      const { ref } = candidate;
      const lookalike = assessName(ref);
      if (lookalike) findings.push(toFinding(candidate, lookalike));
      if (ref.local) continue;

      const lookup = ctx.packages.get(ref.name);
      if (lookup === undefined || lookup === "unknown") {
        unverified.push(ref);
        continue;
      }
      const assessment = assessLookup(ref, lookup, ctx.now);
      if (assessment) findings.push(toFinding(candidate, assessment));
    }
    return capFindings([...findings, ...unverifiedFindings(unverified, ctx)]);
  },
};
