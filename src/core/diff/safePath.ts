// Built with Antigravity IDE
import { redactSecrets } from "../redact.js";

export function safePath(path: string) {
  return (
    path.length > 0 &&
    path.length <= 300 &&
    !/[\\:%\p{Cc}]/u.test(path) &&
    !/(?:^|\/)(?:\.git|\.env(?:\.[^/]*)?|\.ssh|\.aws|\.npmrc)(?:\/|$)/i.test(path) &&
    !/(?:^|\/)(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|\/|$)/i.test(path) &&
    !/[<>|?*"\p{Cf}]/u.test(path) &&
    path
      .split("/")
      .every((part) => part !== "" && part !== "." && part !== ".." && !/[. ]$/.test(part)) &&
    redactSecrets(path) === path
  );
}
