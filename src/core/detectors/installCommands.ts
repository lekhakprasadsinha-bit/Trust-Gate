// Built with Antigravity IDE
export interface InstallCommand {
  runner: "node" | "python";
  /** Arguments that name something to install, as written (versions included). */
  targets: string[];
}

const COMMAND =
  /(?<![\w-])(?:(?:npm|pnpm)\s{1,10}(?:install|add|i)|yarn\s{1,10}add|npx|pip3?\s{1,10}install)(?![\w-])/g;
const END_OF_COMMAND = /&&|[;|`#()<>]/;
const LEADING_PUNCTUATION = /^["'[{]+/;
const TRAILING_PUNCTUATION = /(?<!["',.:!?\]}])["',.:!?\]}]+$/;
const END_OF_SENTENCE = /[,.:!?]$/;
/** Words that show the command was mentioned in a sentence rather than given arguments. */
const PROSE_WORDS = new Set(
  "a again after all an and any are as at before for first from if in is it of on once or that the then this to when will with you your".split(
    " ",
  ),
);

function readTargets(argumentText: string, takesOnlyOne: boolean): string[] {
  const targets: string[] = [];
  for (const token of argumentText.split(/\s+/)) {
    if (token === "" || token.startsWith("-")) continue;
    const target = token.replace(LEADING_PUNCTUATION, "").replace(TRAILING_PUNCTUATION, "");
    if (target === "" || PROSE_WORDS.has(target.toLowerCase())) break;
    targets.push(target);
    if (takesOnlyOne || END_OF_SENTENCE.test(token)) break;
  }
  return targets;
}

export function findInstallCommands(line: string): InstallCommand[] {
  return Array.from(line.matchAll(COMMAND), (match) => {
    const command = match[0];
    const rest = line.slice(match.index + command.length).split(END_OF_COMMAND, 1)[0] ?? "";
    return {
      runner: command.startsWith("pip") ? "python" : "node",
      targets: readTargets(rest, command === "npx"),
    };
  });
}
