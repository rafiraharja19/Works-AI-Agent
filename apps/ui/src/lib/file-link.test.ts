import { describe, expect, it } from "vitest";
import { parseCodeFileLink, parseFileLink } from "./file-link";

describe("parseFileLink: tautan markdown (34.18c)", () => {
  it.each([
    ["src/a.ts", "src/a.ts", undefined],
    ["./docs/plan.md#setup", "./docs/plan.md", undefined],
    ["src/a.ts:5", "src/a.ts", 5],
    ["src/a.ts:5:12", "src/a.ts", 5],
    ["src/a.ts#L7-L9", "src/a.ts", 7],
    ["D:%5CGarden%5Ca.ts:5", "D:\\Garden\\a.ts", 5],
    ["D:/My%20Docs/a.ts", "D:/My Docs/a.ts", undefined],
    ["/D:/Garden/a.ts", "D:/Garden/a.ts", undefined],
    ["file:///D:/Garden/a%20b.ts", "D:/Garden/a b.ts", undefined],
    ["file://localhost/D:/a.ts", "D:/a.ts", undefined],
    ["app/(auth)/[id]/page.tsx", "app/(auth)/[id]/page.tsx", undefined],
  ])("%s", (input, path, line) => {
    expect(parseFileLink(input)).toEqual({ path, line });
  });

  it.each([
    "javascript:alert(1)",
    "javascript:alert(1)//a.js",
    "data:text/html,<script>x</script>.html",
    "vbscript:msgbox.vbs",
    "https://example.com/a.ts",
    "vscode://file/D:/a.ts",
    "mailto:a@b.co",
    "%5C%5Cserver%5Cshare%5Ca.ts",
    "\\\\server\\share\\a.ts",
    "//server/share/a.ts",
    "\\/server/a.ts",
    "%2F%2Fserver/a.ts",
    "%5C%5C%3F%5CC:%5Ca.ts",
    "\\\\.\\pipe\\a.ts",
    "file://server/share/a.ts",
    "file:////server/share/a.ts",
    "file:///%5C%5Cserver%5Ca.ts",
    "D:a.ts",
    "D:\\a.ts:stream",
    "#cite-1",
    "/api/files/a.png",
    "docs/readme",
    "%APPDATA%\\Works\\a.json",
    "~/a.ts",
    "src/*.ts",
    "a.ts?x=1",
    "%E0%A4%A.ts",
  ])("ditolak: %s", (input) => {
    expect(parseFileLink(input)).toBeNull();
  });
});

describe("parseCodeFileLink: jalur di dalam backtick", () => {
  it.each(["src/a.ts", "src\\a.ts:5", "D:\\My Docs\\a.ts", "README.md", "App.tsx", "package.json", "a.ts:5", "file:///D:/a.ts", "./run.sh"])("%s", (input) => {
    expect(parseCodeFileLink(input)).not.toBeNull();
  });

  it.each([
    "console.log",
    "res.json",
    "Math.PI",
    "array.map",
    "Node.js",
    "Next.js",
    "example.com",
    "e.g.",
    "1.2.3",
    ".env",
    "npm run build src/a.ts",
    "D:\\node.exe D:\\a.js",
    "--config=vite.config.ts",
    'from "./a.ts"',
    "/api/export.json",
    "\\\\server\\a.ts",
    "javascript:a.js",
    " a.ts ",
    "<slug>.md",
  ])("bukan tautan: %s", (input) => {
    expect(parseCodeFileLink(input)).toBeNull();
  });
});
