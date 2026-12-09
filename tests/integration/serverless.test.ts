// Built with Antigravity IDE
import { createServer } from "node:http";
import { Duplex } from "node:stream";
import { once } from "node:events";
import { expect, it } from "vitest";
import handler from "../../api/[...route].js";
import { cleanDiff } from "../../src/web/samples/diffs.js";

// Exercise the deployed Node entry point and HTTP parser without opening a port.
async function exchange(path: string, payload?: string) {
  const chunks: Buffer[] = [];
  const socket = new Duplex({
    read() {
      /* The test pushes a complete request below. */
    },
    write(chunk: Buffer, _encoding, done) {
      chunks.push(Buffer.from(chunk));
      done();
    },
  });
  const server = createServer((req, res) => {
    void handler(req, res);
  });
  const finished = once(socket, "finish");
  server.emit("connection", socket);
  const method = payload === undefined ? "GET" : "POST";
  const headers =
    payload === undefined
      ? ""
      : "Content-Type: application/json\r\nContent-Length: " +
        String(Buffer.byteLength(payload)) +
        "\r\n";
  socket.push(
    method +
      " " +
      path +
      " HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n" +
      headers +
      "\r\n" +
      (payload ?? ""),
  );
  try {
    await finished;
    return Buffer.concat(chunks).toString();
  } finally {
    socket.destroy();
    server.close();
  }
}
it.each(["/api/health", "/health"])("serves health on the Node handler at %s", async (path) => {
  expect(await exchange(path)).toContain('{"status":"ok"}');
});
it("serves capabilities and rules analysis through the serverless adapter", async () => {
  expect(await exchange("/api/capabilities")).toContain('"aiAvailable":');
  expect(
    await exchange("/api/analyze", JSON.stringify({ diff: cleanDiff, mode: "rules" })),
  ).toContain('"verdict":"merge"');
  expect(await exchange("/api/unknown")).toContain("404 Not Found");
});

it("keeps the API root and unsupported endpoint methods out of SPA routing", async () => {
  const root = await exchange("/api");
  expect(root).toMatch(/404 Not Found/);
  expect(root.toLowerCase()).toContain("application/json");
  expect(root).not.toContain("<html");
  for (const path of ["/api/health", "/api/capabilities", "/api/public-pr"]) {
    const reply = await exchange(path, "{}");
    expect(reply).toMatch(/405 Method Not Allowed/);
    expect(reply.toLowerCase()).toContain("allow: get, head");
    expect(reply).toContain('"code":"METHOD_NOT_ALLOWED"');
    expect(reply).not.toContain("<html");
  }
  const wrongMethod = await exchange("/api/analyze");
  expect(wrongMethod).toMatch(/405 Method Not Allowed/);
  expect(wrongMethod.toLowerCase()).toContain("allow: post");
  expect(wrongMethod.toLowerCase()).toContain("application/json");
  expect(wrongMethod).not.toContain("<html");
});
