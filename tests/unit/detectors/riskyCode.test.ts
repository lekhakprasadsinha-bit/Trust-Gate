// Built with Antigravity IDE
import { describe, expect, it } from "vitest";
import { createEmptyContext } from "../../../src/core/context.js";
import { riskyCodeDetector } from "../../../src/core/detectors/riskyCode.js";
import { buildFiles } from "../../fixtures/diffBuilder.js";

const scan = (addedLines: string[], path = "src/a.ts") =>
  riskyCodeDetector.run(buildFiles([{ path, addedLines }]), createEmptyContext());
const ruleOf = (line: string, path?: string) =>
  scan([line], path).map(({ id }) => id.split(":")[1]);

describe("riskyCode detector", () => {
  it.each([
    ["eval", "const v = eval(input);"],
    ["eval", 'const f = new Function("a", body);'],
    ["rawHtml", "node.innerHTML = value;"],
    ["rawHtml", "node.outerHTML += value;"],
    ["rawHtml", "<div dangerouslySetInnerHTML={{ __html: v }} />"],
    ["rawHtml", "document.write(v);"],
    ["rawHtml", 'node.insertAdjacentHTML("beforeend", v);'],
    ["shellInjection", "exec(`ls ${dir}`);"],
    ["shellInjection", 'execSync("ls " + dir);'],
    ["shellInjection", 'spawn("ls " + dir, { shell: true });'],
    ["shellInjection", 'os.system(f"ls {path}")'],
    ["shellInjection", 'subprocess.run("ls {}".format(path), shell=True)'],
    ["sqlInjection", "db.query(`SELECT * FROM t WHERE id = ${id}`);"],
    ["sqlInjection", 'const q = "delete from t where id = " + id;'],
    ["sqlInjection", 'cur.execute(f"UPDATE t SET a = {value}")'],
    ["sqlInjection", 'cur.execute("INSERT INTO t VALUES ({})".format(v))'],
    ["tlsDisabled", "const agent = { rejectUnauthorized: false };"],
    ["tlsDisabled", 'process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";'],
    ["tlsDisabled", "requests.get(url, verify=False)"],
    ["weakRandom", "const sessionId = Math.random();"],
    ["weakHash", 'createHash("md5");'],
    ["weakHash", "createHash('sha1');"],
    ["emptyCatch", "try { go(); } catch {}"],
    ["emptyCatch", "} catch (e) {}"],
    ["typeCheckOff", "// @ts-nocheck"],
    ["checkSuppressed", "// @ts-ignore"],
    ["checkSuppressed", "/* eslint-disable */"],
  ])("flags %s in: %s", (rule, line) => {
    expect(ruleOf(line)).toEqual([rule]);
  });

  it.each([
    "const v = evaluate(input);",
    "model.eval()",
    "const html = node.innerHTML;",
    "if (node.innerHTML === value) go();",
    'exec("ls -la");',
    "pattern.exec(`${a}`);",
    'spawn("ls", [dir + "x"]);',
    'subprocess.run(["ls", path + "x"])',
    'db.query("SELECT * FROM t WHERE id = ?", [id]);',
    "const label = `update ${count} items`;",
    'const q = "SELECT a " + "FROM t";',
    "const agent = { rejectUnauthorized: true };",
    'process.env.NODE_TLS_REJECT_UNAUTHORIZED = "1";',
    "const jitter = Math.random() * 100;",
    'createHash("sha256");',
    "try { go(); } catch (e) { report(e); }",
    "load().catch(() => {});",
    "// @ts-expect-error legacy",
    "// eslint-disable-next-line no-console",
  ])("accepts the near miss: %s", (line) => {
    expect(scan([line])).toEqual([]);
  });

  it("assigns the documented severity and confidence", () => {
    expect(scan(["eval(x);"])).toMatchObject([{ severity: "high", confidence: "high" }]);
  });

  it("skips comment-only lines but not code after a comment", () => {
    expect(scan(["// eval(x)", " * eval(x)", "/* eval(x) */"])).toEqual([]);
    expect(scan(["# eval(x)"], "src/a.py")).toEqual([]);
    expect(scan(["/* note */ eval(x);"])).toHaveLength(1);
  });

  it.each(["tests/a.test.ts", "docs/a.js", "README.md", "data/a.json"])("skips %s", (path) => {
    expect(scan(["eval(x);"], path)).toEqual([]);
  });

  it("reports at most 5 findings per rule per file", () => {
    const lines = Array.from({ length: 8 }, () => "eval(x);");
    expect(scan([...lines, 'createHash("md5");'])).toHaveLength(6);
  });

  it("finds nothing in ordinary code", () => {
    const lines = [
      'import { readUser } from "./users.js";',
      "export async function greet(id: string): Promise<string> {",
      "  const user = await readUser(id);",
      '  if (!user) throw new Error("Select a user from the list");',
      "  element.textContent = `Hello ${user.name}`;",
      '  return "Hello " + user.name;',
      "}",
    ];
    expect(scan(lines)).toEqual([]);
  });
});
