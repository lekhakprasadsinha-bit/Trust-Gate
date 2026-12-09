// Built with Antigravity IDE
const TEST_DIRECTORIES = new Set(["__tests__", "tests", "test", "spec", "e2e"]);
const TEST_NAME_MARKERS = new Set(["test", "spec", "e2e"]);
/** Matched case-sensitively so that names such as "Contest.java" are not treated as tests. */
const CLASS_STYLE_TEST = /[a-z0-9]Tests?\.(?:java|kt|cs|swift|php)$/;

const DOC_EXTENSIONS = [".md", ".mdx", ".markdown", ".rst", ".adoc"];
const DOC_NAMES = new Set(["license", "notice", "authors", "changelog"]);
const LOCK_FILES = new Set([
  "package-lock.json",
  "npm-shrinkwrap.json",
  "pnpm-lock.yaml",
  "bun.lockb",
  "go.sum",
]);

function splitPath(path: string): { directories: string[]; fileName: string } {
  const segments = path.replaceAll("\\", "/").split("/");
  const fileName = segments.pop() ?? "";
  return { directories: segments.map((segment) => segment.toLowerCase()), fileName };
}

export function isTestPath(path: string): boolean {
  const { directories, fileName } = splitPath(path);
  if (directories.some((directory) => TEST_DIRECTORIES.has(directory))) return true;
  if (CLASS_STYLE_TEST.test(fileName)) return true;

  const parts = fileName.toLowerCase().split(".");
  const stem = parts[0] ?? "";
  const isPythonTest = stem.startsWith("test_") && parts.at(-1) === "py";
  return (
    isPythonTest ||
    stem.endsWith("_test") ||
    stem.endsWith("_spec") ||
    parts.slice(1, -1).some((part) => TEST_NAME_MARKERS.has(part))
  );
}

export function isDocPath(path: string): boolean {
  const { directories, fileName } = splitPath(path);
  const name = fileName.toLowerCase();
  return (
    directories.includes("docs") ||
    DOC_EXTENSIONS.some((extension) => name.endsWith(extension)) ||
    DOC_NAMES.has(name) ||
    LOCK_FILES.has(name) ||
    name.endsWith(".lock")
  );
}
