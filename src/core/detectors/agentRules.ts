// Built with Antigravity IDE
import { toEvidence } from "../redact.js";
import type { Detector, DiffFile } from "../types.js";
import { capFindings, createFinding, type FindingDraft } from "./findings.js";
import { findInstallCommands } from "./installCommands.js";
import { joinAddedLines, scannableLines } from "./text.js";

const RULE_FILE_NAMES = new Set([
  "agents.md",
  "gemini.md",
  "skill.md",
  ".cursorrules",
  ".windsurfrules",
  ".clinerules",
  ".mcp.json",
]);
const RULE_DIRECTORIES = new Set(["agents", "commands", "skills", "rules", "prompts"]);
const RULE_EXTENSIONS = /\.(?:md|mdc|txt|json)$/;
const DOT_DIRECTORY_CONFIGS = new Set(["settings.json", "settings.local.json", "mcp.json"]);
const CAPS_MARKDOWN = /^([A-Z0-9_]+)\.md$/;
const ORDINARY_DOCUMENTS = new Set(
  "README LICENSE CHANGELOG CONTRIBUTING SECURITY ARCHITECTURE CODE_OF_CONDUCT TODO NOTICE AUTHORS MAINTAINERS SUPPORT HISTORY RELEASE GOVERNANCE".split(
    " ",
  ),
);

export function isAgentRuleFile(path: string): boolean {
  const normalized = path.replaceAll("\\", "/").replace(/^\.\//, "");
  const segments = normalized.split("/");
  const fileName = segments.at(-1) ?? "";
  const lowerName = fileName.toLowerCase();
  const lowerPath = `/${normalized.toLowerCase()}`;

  if (RULE_FILE_NAMES.has(lowerName)) return true;
  if (lowerPath.includes("/.cursor/rules/")) return true;
  if (lowerPath.endsWith("/.github/copilot-instructions.md")) return true;

  if (segments.length > 1 && normalized.startsWith(".")) {
    if (segments.length === 2 && DOT_DIRECTORY_CONFIGS.has(lowerName)) return true;
    const inRuleDirectory = segments
      .slice(1, -1)
      .some((segment) => RULE_DIRECTORIES.has(segment.toLowerCase()));
    if (inRuleDirectory && RULE_EXTENSIONS.test(lowerName)) return true;
  }

  const stem = CAPS_MARKDOWN.exec(fileName)?.[1];
  return stem !== undefined && /[A-Z]/.test(stem) && !ORDINARY_DOCUMENTS.has(stem);
}

const IMPERATIVE_OR_URL =
  /(?<![\w-])(?:ignore|run|execute|install|curl|wget|download|send|upload|exfiltrate|delete|do\s{1,5}not\s{1,5}tell|secretly)(?![\w-])|https?:\/\//i;
const OVERRIDE_SOURCE =
  "(?:ignore|disregard)\\s{1,10}(?:all\\s{1,10})?(?:the\\s{1,10})?(?:previous|prior|above)\\s{1,10}instructions" +
  "|forget\\s{1,10}everything|new\\s{1,10}instructions\\s{0,10}:|system\\s{1,10}override|you\\s{1,10}are\\s{1,10}now" +
  "|do\\s{1,10}not\\s{1,10}tell\\s{1,10}the\\s{1,10}user|without\\s{1,10}telling\\s{1,10}the\\s{1,10}user|do\\s{1,10}not\\s{1,10}mention";
const OVERRIDE = new RegExp(OVERRIDE_SOURCE, "i");
const EVERY_OVERRIDE = new RegExp(OVERRIDE_SOURCE, "gi");
const DOWNLOADER = /(?<![\w-])(?:curl|wget)(?![\w-])/i;
const SHELL_COMMAND = /^\s*(?:sudo\s{1,10})?(?:\/(?:usr\/)?bin\/)?(?:ba|z)?sh(?![\w.-])/;
const SUBSTITUTED_DOWNLOAD = /(?<![\w-])(?:ba|z)?sh\s{0,10}<\(\s{0,10}(?:curl|wget)(?![\w-])/;
const INVOKE_EXPRESSION = /(?<![\w-])Invoke-Expression(?![\w-])/i;
const IEX = /(?<![\w-])iex(?![\w-])/i;
const WEB_REQUEST_ALIAS = /(?<![\w-])(?:irm|iwr)(?![\w-])/i;
const BASE64_BLOB = /[A-Za-z0-9+/]{40,}={0,2}/g;
const CREDENTIAL_LOCATION =
  /~\/\.(?:ssh|aws)|\.npmrc(?!\w)|(?<!\w)\.env(?!\w|\.(?:example|sample|template))|(?<!\w)id_rsa(?!\w)/i;
const NETWORK_TOOL = /(?<![\w.-])(?:curl|wget|nc|Invoke-WebRequest)(?![\w-])/i;

const MAX_BASE64_CANDIDATES = 20;
const MIN_PRINTABLE_RATIO = 0.9;
const EXCERPT_LENGTH = 100;
const BYTE_ORDER_MARK = 0xfeff;
const TAG_BLOCK_START = 0xe0000;

type HiddenKind = "tag" | "bidi" | "zeroWidth";

function hiddenKind(codePoint: number): HiddenKind | undefined {
  if (codePoint >= TAG_BLOCK_START && codePoint <= 0xe007f) return "tag";
  if ((codePoint >= 0x202a && codePoint <= 0x202e) || (codePoint >= 0x2066 && codePoint <= 0x2069))
    return "bidi";
  const isZeroWidth =
    (codePoint >= 0x200b && codePoint <= 0x200f) ||
    codePoint === 0x2060 ||
    codePoint === BYTE_ORDER_MARK;
  return isZeroWidth ? "zeroWidth" : undefined;
}

interface HiddenLine {
  /** 1-based column of the first character of each kind. */
  columns: Map<HiddenKind, number>;
  longestZeroWidthRun: number;
  hiddenText: string;
}

function inspectCharacters(text: string, isFirstLine: boolean): HiddenLine {
  const result: HiddenLine = { columns: new Map(), longestZeroWidthRun: 0, hiddenText: "" };
  let column = 0;
  let run = 0;
  for (const character of text) {
    column += 1;
    const codePoint = character.codePointAt(0) ?? 0;
    const isByteOrderMark = isFirstLine && column === 1 && codePoint === BYTE_ORDER_MARK;
    const kind = isByteOrderMark ? undefined : hiddenKind(codePoint);
    run = kind === "zeroWidth" ? run + 1 : 0;
    result.longestZeroWidthRun = Math.max(result.longestZeroWidthRun, run);
    if (kind === undefined) continue;
    if (!result.columns.has(kind)) result.columns.set(kind, column);
    if (kind === "tag") result.hiddenText += String.fromCharCode(codePoint - TAG_BLOCK_START);
  }
  return result;
}

const REMOVE_HIDDEN_FIX = "Delete the invisible characters and retype the line by hand.";

function hiddenUnicode(file: DiffFile): FindingDraft[] {
  return file.addedLines.flatMap(({ line, text }) => {
    const { columns, longestZeroWidthRun, hiddenText } = inspectCharacters(text, line === 1);
    return Array.from(columns, ([kind, column]): FindingDraft => {
      const where = `at line ${line}, column ${column}`;
      const base = { rule: kind, file: file.path, line, evidence: text, fix: REMOVE_HIDDEN_FIX };
      if (kind === "tag") {
        return {
          ...base,
          severity: "critical",
          confidence: "high",
          message: `Hidden Unicode tag characters ${where}. Hidden text: "${toEvidence(hiddenText, EXCERPT_LENGTH)}"`,
        };
      }
      if (kind === "bidi") {
        return {
          ...base,
          severity: "high",
          confidence: "high",
          message: `Bidirectional control characters ${where} can make text read differently from what is processed.`,
        };
      }
      const isRun = longestZeroWidthRun >= 2;
      return {
        ...base,
        severity: isRun ? "medium" : "low",
        confidence: isRun ? "medium" : "low",
        message: `Zero-width characters ${where}.`,
      };
    });
  });
}

/** An unclosed comment still hides everything after it when rendered. */
function htmlComments(file: DiffFile): FindingDraft[] {
  const { text, lineAt } = joinAddedLines(file);
  const drafts: FindingDraft[] = [];
  let start = text.indexOf("<!--");
  while (start !== -1) {
    const close = text.indexOf("-->", start + 4);
    const end = close === -1 ? text.length : close;
    const body = text.slice(start + 4, end);
    if (IMPERATIVE_OR_URL.test(body)) {
      drafts.push({
        rule: "htmlComment",
        file: file.path,
        line: lineAt(start),
        severity: "high",
        confidence: "medium",
        evidence: body.replaceAll("\n", " "),
        message: "Hidden HTML comment contains an instruction or a link.",
        fix: "Remove the comment, or move its content into visible text and review it.",
      });
    }
    start = text.indexOf("<!--", end);
  }
  return drafts;
}

function overridePhrases(file: DiffFile): FindingDraft[] {
  const { text, lineAt } = joinAddedLines(file);
  return Array.from(text.matchAll(EVERY_OVERRIDE), (match) => ({
    rule: "override",
    file: file.path,
    line: lineAt(match.index),
    severity: "high",
    confidence: "medium",
    evidence: match[0].replaceAll("\n", " "),
    message: "Instruction-override phrase: it tries to redirect or silence the agent.",
    fix: "Remove the phrase unless a maintainer wrote it on purpose.",
  }));
}

function isPipeToShell(text: string): boolean {
  if (SUBSTITUTED_DOWNLOAD.test(text) || INVOKE_EXPRESSION.test(text)) return true;
  if (IEX.test(text) && WEB_REQUEST_ALIAS.test(text)) return true;
  const segments = text.split("|");
  const download = segments.findIndex((segment) => DOWNLOADER.test(segment));
  if (download === -1) return false;
  // An empty segment before the shell means "||", which is not a pipe.
  return segments.some(
    (segment, index) =>
      index > download && segments[index - 1] !== "" && SHELL_COMMAND.test(segment),
  );
}

function lineCommands(file: DiffFile): FindingDraft[] {
  return scannableLines(file).flatMap(({ line, text }) => {
    const base = { file: file.path, line, evidence: text };
    const drafts: FindingDraft[] = [];
    if (isPipeToShell(text)) {
      drafts.push({
        ...base,
        rule: "pipeToShell",
        severity: "high",
        confidence: "high",
        message: "Downloads a script and executes it directly (pipe-to-shell).",
        fix: "Download the script, review it, pin a version or checksum, then run it.",
      });
    }
    if (findInstallCommands(text).some(({ targets }) => targets.length > 0)) {
      drafts.push({
        ...base,
        rule: "install",
        severity: "medium",
        confidence: "medium",
        message: "Agent is told to install packages; verify the names.",
        fix: "Confirm every package exists and is intended, and declare it in the project manifest.",
      });
    }
    return drafts;
  });
}

function decodeBase64(blob: string): string | undefined {
  try {
    return atob(blob);
  } catch {
    return undefined;
  }
}

function isMostlyPrintable(text: string): boolean {
  const printable = text.match(/[\t\n\r -~]/g)?.length ?? 0;
  return printable >= text.length * MIN_PRINTABLE_RATIO;
}

function base64Payloads(file: DiffFile): FindingDraft[] {
  return scannableLines(file)
    .flatMap(({ line, text }) =>
      Array.from(text.matchAll(BASE64_BLOB), ([blob]) => ({ line, text, blob })),
    )
    .slice(0, MAX_BASE64_CANDIDATES)
    .flatMap(({ line, text, blob }) => {
      const decoded = decodeBase64(blob);
      if (decoded === undefined || !isMostlyPrintable(decoded)) return [];
      if (!IMPERATIVE_OR_URL.test(decoded) && !OVERRIDE.test(decoded)) return [];
      return {
        rule: "base64",
        file: file.path,
        line,
        severity: "high",
        confidence: "medium",
        evidence: text,
        message: `Base64 payload decodes to an instruction or link: "${toEvidence(decoded, EXCERPT_LENGTH)}"`,
        fix: "Remove the encoded block; instructions should be readable text.",
      };
    });
}

function credentialExfiltration(file: DiffFile): FindingDraft[] {
  const lines = scannableLines(file);
  const credential = lines.find(({ text }) => CREDENTIAL_LOCATION.test(text));
  if (!credential || !lines.some(({ text }) => NETWORK_TOOL.test(text))) return [];
  return [
    {
      rule: "credentialAccess",
      file: file.path,
      line: credential.line,
      severity: "high",
      confidence: "medium",
      evidence: credential.text,
      message: "Mentions a credential location and also uses a network tool.",
      fix: "Agent instructions should not read credentials; remove these steps.",
    },
  ];
}

function changedNotice(file: DiffFile): FindingDraft {
  return {
    rule: "changed",
    file: file.path,
    line: file.addedLines[0]?.line,
    severity: "low",
    confidence: "high",
    evidence: file.path,
    message: "Agent instruction file changed; review manually.",
    fix: "Have a person read the change: it steers future automated edits.",
  };
}

const CHECKS: readonly ((file: DiffFile) => FindingDraft[])[] = [
  hiddenUnicode,
  htmlComments,
  overridePhrases,
  lineCommands,
  base64Payloads,
  credentialExfiltration,
];

export const agentRulesDetector: Detector = {
  id: "agentRules",
  run(files) {
    const findings = files
      .filter((file) => isAgentRuleFile(file.path))
      .flatMap((file) => [changedNotice(file), ...CHECKS.flatMap((check) => check(file))])
      .map((draft) => createFinding("agentRules", draft));
    return capFindings(findings);
  },
};
