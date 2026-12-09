// Built with Antigravity IDE
// Runs the API server and the Vite dev server side by side.
// Stops both when either exits or when the process is interrupted.
import { spawn } from "node:child_process";

const tasks = ["dev:server", "dev:web"];
const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";

const children = tasks.map((task) =>
  spawn(npmCommand, ["run", task], { stdio: "inherit", shell: process.platform === "win32" }),
);

let stopping = false;

function stopAll(exitCode) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (child.exitCode === null) child.kill();
  }
  process.exitCode = exitCode;
}

for (const child of children) {
  child.on("exit", (code) => stopAll(code ?? 0));
}

process.on("SIGINT", () => stopAll(0));
process.on("SIGTERM", () => stopAll(0));
