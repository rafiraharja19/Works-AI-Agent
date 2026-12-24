import { describe, expect, it } from "vitest";
import { parseCodeFileLink, parseFileLink, resolveDocLink } from "./file-link";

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

describe("resolveDocLink (34.18d)", () => {
  const doc = "D:\\Garden\\docs\\README.md";
  const at = (href: string) => resolveDocLink(doc, href)?.path ?? null;

  it("dihitung dari folder dokumen", () => {
    expect(at("soil.md")).toBe("D:\\Garden\\docs\\soil.md");
    expect(at("./img/My%20bed.png")).toBe("D:\\Garden\\docs\\img\\My bed.png");
    expect(at("img%5Cbed.png")).toBe("D:\\Garden\\docs\\img\\bed.png");
    expect(at("a/../b.md")).toBe("D:\\Garden\\docs\\b.md");
    expect(resolveDocLink(doc, "a.ts:12")).toEqual({ path: "D:\\Garden\\docs\\a.ts", line: 12 });
    expect(resolveDocLink("D:\\README.md", "a.md")?.path).toBe("D:\\a.md");
  });

  it("`..` boleh keluar folder dokumen, tidak melewati akar drive atau share (34.18d)", () => {
    expect(at("../secret.md")).toBe("D:\\Garden\\secret.md");
    expect(at("a/../../secret.md")).toBe("D:\\Garden\\secret.md");
    expect(at("%2e%2e/secret.md")).toBe("D:\\Garden\\secret.md");
    expect(at("..%5C..%5Csecret.md")).toBe("D:\\secret.md");
    expect(at("../../../secret.md")).toBeNull();
    expect(resolveDocLink("\\\\srv\\share\\docs\\a.md", "../b.md")?.path).toBe("\\\\srv\\share\\b.md");
    expect(resolveDocLink("\\\\srv\\share\\a.md", "../b.md")).toBeNull();
  });

  it("menolak UNC, perangkat, absolut, dan skema", () => {
    const refused = [
      "a/.. /.. /secret.md",
      "a/.../secret.md",
      "//server/share/a.png",
      "%5C%5Cserver%5Cshare%5Ca.png",
      "\\\\?\\C:\\a.png",
      "\\\\.\\C:\\a.png",
      "/etc/a.md",
      "C:\\a.md",
      "C:a.md",
      "file:///C:/a.md",
      "https://example.com/a.png",
      "data:image/png;base64,AA.png",
      "javascript:alert.js",
      "bad%zz.md",
      "a.md:stream.md",
      "",
    ];
    expect(refused.filter((href) => at(href) !== null)).toEqual([]);
  });
});
