// Built with Antigravity IDE
import type { Confidence, Detector, DiffFile, Finding, Severity } from "../types.js";
import { capFindings, createFinding } from "./findings.js";
import { isCommentLine, isSourcePath } from "./sourceFiles.js";
import { scannableLines } from "./text.js";

const MAX_PER_RULE_PER_FILE = 5;

interface RiskRule {
  name: string;
  severity: Severity;
  confidence: Confidence;
  matches: (line: string) => boolean;
  /** Suppression directives live in comments, so these rules also read comment lines. */
  readsComments?: boolean;
  message: string;
  fix: string;
}

const matching =
  (pattern: RegExp) =>
  (line: string): boolean =>
    pattern.test(line);

const JS_EXEC =
  /(?<![\w$.])(?:exec|execSync)\s*\(|\b(?:child_process|childProcess|cp)\.exec(?:Sync)?\s*\(/;
const JS_SPAWN = /\bspawn(?:Sync)?\s*\(/;
const JS_SHELL_OPTION = /\bshell\s*:\s*true\b/;
const JS_DYNAMIC = /`[^`]*\$\{|["'`]\s*\+|\+\s*["'`]|\(\s*[\w$.]+\s*\+/;
const OS_SYSTEM = /\bos\.system\s*\(/;
const SUBPROCESS = /\bsubprocess\.\w+\s*\(/;
const PY_SHELL_OPTION = /\bshell\s*=\s*True\b/;
const PY_DYNAMIC = /\bf(?:"[^"]*\{|'[^']*\{)|\.format\s*\(|["']\s*[+%]|\+\s*["']/;

function isDynamicShellCall(line: string): boolean {
  const runsInJs = JS_EXEC.test(line) || (JS_SPAWN.test(line) && JS_SHELL_OPTION.test(line));
  if (runsInJs && JS_DYNAMIC.test(line)) return true;
  const runsInPython =
    OS_SYSTEM.test(line) || (SUBPROCESS.test(line) && PY_SHELL_OPTION.test(line));
  return runsInPython && PY_DYNAMIC.test(line);
}

/** The closing quote is optional so that matching never backtracks on unterminated strings. */
const STRING_LITERAL = /(?:\bf)?(?:"(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?|`(?:[^`\\]|\\.)*`?)/g;
const SQL_UPPERCASE = /\b(?:SELECT|INSERT|UPDATE|DELETE)\b/;
const SQL_PHRASE = /\binsert\s+into\b|\bdelete\s+from\b/i;
const SQL_SELECT = /\bselect\b/i;
const SQL_FROM = /\bfrom\b/i;
const SQL_UPDATE = /\bupdate\b/i;
const SQL_SET = /\bset\b/i;
const BRACE_FIELD = /\{[^{}]*\}/;
const FORMAT_CALL = /^\s*\.format\s*\(/;
const PLUS_VARIABLE = /^\s*\+\s*[A-Za-z_$]/;
const VALUE_END = /[\w$)\]]$/;

/** Lowercase keywords need a second clause, so prose such as "update ${count}" passes. */
function looksLikeSql(text: string): boolean {
  return (
    SQL_UPPERCASE.test(text) ||
    SQL_PHRASE.test(text) ||
    (SQL_SELECT.test(text) && SQL_FROM.test(text)) ||
    (SQL_UPDATE.test(text) && SQL_SET.test(text))
  );
}

function isJoinedToVariable(before: string, after: string): boolean {
  if (PLUS_VARIABLE.test(after)) return true;
  const head = before.trimEnd();
  return head.endsWith("+") && VALUE_END.test(head.slice(0, -1).trimEnd());
}

function isBuiltSql(line: string): boolean {
  return [...line.matchAll(STRING_LITERAL)].some((match) => {
    const [literal] = match;
    if (!looksLikeSql(literal)) return false;
    const after = line.slice(match.index + literal.length);
    return (
      (literal.startsWith("`") && literal.includes("${")) ||
      (BRACE_FIELD.test(literal) && (literal.startsWith("f") || FORMAT_CALL.test(after))) ||
      isJoinedToVariable(line.slice(0, match.index), after)
    );
  });
}

const RANDOM_CALL = /\bMath\.random\s*\(/;
const SENSITIVE_NAME = /token|password|secret|key|session/i;

const RULES: readonly RiskRule[] = [
  {
    name: "eval",
    severity: "high",
    confidence: "high",
    matches: matching(
      /(?<![\w$.]|\bdef )(?:(?:window|globalThis)\.)?eval\s*\(|\bnew\s+Function\s*\(/,
    ),
    message: "Dynamic code execution with eval or new Function.",
    fix: "Parse the data (for example with JSON.parse) or map allowed names to functions.",
  },
  {
    name: "rawHtml",
    severity: "medium",
    confidence: "high",
    matches: matching(
      /\.(?:inner|outer)HTML\s*(?:\+\s*)?=(?!=)|\bdangerouslySetInnerHTML\b|\bdocument\.write(?:ln)?\s*\(|\.insertAdjacentHTML\s*\(/,
    ),
    message: "Raw HTML is written to the page, which allows script injection.",
    fix: "Use textContent or framework escaping, or sanitize the HTML with a maintained sanitizer.",
  },
  {
    name: "shellInjection",
    severity: "high",
    confidence: "medium",
    matches: isDynamicShellCall,
    message: "Shell command built from variables, which allows command injection.",
    fix: "Run the program without a shell and pass arguments as an array (execFile or a list).",
  },
  {
    name: "sqlInjection",
    severity: "high",
    confidence: "medium",
    matches: isBuiltSql,
    message: "SQL built by concatenation or interpolation, which allows SQL injection.",
    fix: "Use parameterized queries or the query builder of the database library.",
  },
  {
    name: "tlsDisabled",
    severity: "high",
    confidence: "high",
    matches: matching(
      /\brejectUnauthorized\s*:\s*false\b|\bNODE_TLS_REJECT_UNAUTHORIZED\b["'\]]*\s*[=:]\s*["']?0\b|\bverify\s*=\s*False\b/,
    ),
    message: "TLS certificate verification is disabled.",
    fix: "Keep verification on and trust the required certificate authority explicitly.",
  },
  {
    name: "weakRandom",
    severity: "medium",
    confidence: "medium",
    matches: (line) => RANDOM_CALL.test(line) && SENSITIVE_NAME.test(line),
    message: "Math.random is predictable and must not create security values.",
    fix: "Use crypto.randomUUID or crypto.getRandomValues.",
  },
  {
    name: "weakHash",
    severity: "low",
    confidence: "medium",
    matches: matching(/\bcreateHash\s*\(\s*["'`](?:md5|sha1)["'`]/i),
    message: "MD5 and SHA-1 are broken for security use.",
    fix: "Use SHA-256, or a password hashing function for passwords.",
  },
  {
    name: "emptyCatch",
    severity: "low",
    confidence: "medium",
    matches: matching(/\bcatch\s*(?:\([^()]*\)\s*)?\{\s*\}/),
    message: "Empty catch block hides errors.",
    fix: "Handle or rethrow the error, or explain in a comment why it is safe to ignore.",
  },
  {
    name: "typeCheckOff",
    severity: "medium",
    confidence: "high",
    matches: matching(/\/[/*]\s*@ts-nocheck\b/),
    readsComments: true,
    message: "Type checking is switched off for the whole file.",
    fix: "Remove @ts-nocheck and fix the reported type errors.",
  },
  {
    name: "checkSuppressed",
    severity: "low",
    confidence: "medium",
    matches: matching(/\/[/*]\s*@ts-ignore\b|\/\*\s*eslint-disable(?![-\w])/),
    readsComments: true,
    message: "A type or lint check is suppressed.",
    fix: "Fix the underlying problem, or narrow the suppression to one rule and line with a reason.",
  },
];

function scanFile(file: DiffFile): Finding[] {
  const lines = scannableLines(file).map((added) => ({
    ...added,
    isComment: isCommentLine(added.text, file.path),
  }));
  return RULES.flatMap((rule) =>
    lines
      .filter(
        ({ text, isComment }) => (rule.readsComments === true || !isComment) && rule.matches(text),
      )
      .slice(0, MAX_PER_RULE_PER_FILE)
      .map(({ line, text }) =>
        createFinding("riskyCode", {
          rule: rule.name,
          file: file.path,
          line,
          severity: rule.severity,
          confidence: rule.confidence,
          evidence: text,
          message: rule.message,
          fix: rule.fix,
        }),
      ),
  );
}

export const riskyCodeDetector: Detector = {
  id: "riskyCode",
  run(files) {
    return capFindings(files.filter((file) => isSourcePath(file.path)).flatMap(scanFile));
  },
};
