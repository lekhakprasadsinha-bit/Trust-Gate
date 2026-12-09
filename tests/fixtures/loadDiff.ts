// Built with Antigravity IDE
import { readFileSync } from "node:fs";

export function loadDiff(name: string): string {
  return readFileSync(new URL(`./diffs/${name}.diff`, import.meta.url), "utf8");
}
