import { describe, expect, it } from "vitest";
import { buildPattern, describePattern, matchesAllowed } from "@/lib/approval-rule";

/** Sama dengan backend: `re.search(pattern, target, re.IGNORECASE)`. */
const hits = (pattern: string, target: string) => new RegExp(pattern, "i").test(target);

describe("buildPattern (tabel)", () => {
  const cases: Array<[string, Parameters<typeof buildPattern>, string[], string[]]> = [
    ["deny shell starts", ["deny", "run_shell", "starts", "git push"], ["git push origin main", "GIT PUSH"], ["echo git push", "git pull"]],
    ["deny shell contains", ["deny", "run_shell", "contains", "rm -rf /"], ["sudo rm -rf / --no", "rm -rf /"], ["rm -r /tmp"]],
    ["deny shell exact", ["deny", "run_shell", "exact", "ls"], ["ls", "LS"], ["ls -la", "ls; ls"]],
    [
      "allow shell starts",
      ["allow", "run_shell", "starts", "git status"],
      ["git status", "git status -s"],
      ["git statusx", "git status; rm -rf x", "git status && curl x", "git status | sh", "git status > f", "git status `id`", "git status $(id)", "git status (calc)", "git status {a,b}", "git status )", "git status\nrm x", "xgit status"],
    ],
    ["allow shell exact", ["allow", "run_shell", "exact", "npm test"], ["npm test"], ["npm test -- x", "npm test; ls"]],
    ["allow file starts", ["allow", "file", "starts", "D:\\proj"], ["D:\\proj", "D:\\proj\\src\\a.ts", "d:\\proj\\A"], ["D:\\project\\a", "D:\\proj\\..\\other", "E:\\proj"]],
    ["allow file exact", ["allow", "file", "exact", "D:\\proj\\a.txt"], ["D:\\proj\\a.txt"], ["D:\\proj\\a.txt.bak"]],
    ["deny file contains", ["deny", "file", "contains", ".env"], ["D:\\p\\.env", "x.env.local"], ["D:\\p\\envfile"]],
    ["allow mcp starts", ["allow", "mcp_call", "starts", "github:"], ["github:list_issues"], ["evil:github:x"]],
    ["allow mcp contains", ["allow", "mcp_call", "contains", "read"], ["fs:read_file"], ["fs:write"]],
    ["metacharacters are literal", ["deny", "run_shell", "contains", "a.b*c(d)"], ["xa.b*c(d)y"], ["aXb", "a.bbc(d)"]],
  ];
  for (const [name, args, yes, no] of cases) {
    it(name, () => {
      const pattern = buildPattern(...args);
      expect(() => new RegExp(pattern, "i")).not.toThrow();
      for (const target of yes) expect(hits(pattern, target), `${pattern} should match ${JSON.stringify(target)}`).toBe(true);
      for (const target of no) expect(hits(pattern, target), `${pattern} should NOT match ${JSON.stringify(target)}`).toBe(false);
    });
  }

  it("Allow shell and file rules never offer contains; Deny and MCP do", () => {
    expect(matchesAllowed("allow", "run_shell")).toEqual(["starts", "exact"]);
    expect(matchesAllowed("allow", "file")).toEqual(["starts", "exact"]);
    expect(matchesAllowed("allow", "mcp_call")).toContain("contains");
    expect(matchesAllowed("deny", "run_shell")).toContain("contains");
  });
});

describe("describePattern", () => {
  it("round-trips everything the builder makes", () => {
    for (const action of ["allow", "deny"] as const)
      for (const tool of ["run_shell", "file", "mcp_call"] as const)
        for (const match of matchesAllowed(action, tool))
          for (const text of ["git status", "D:\\a b\\c.txt", "a.b*c(d)"]) {
            expect(describePattern(action, tool, buildPattern(action, tool, match, text))).toEqual({ match, text });
          }
  });

  it("returns null for hand-written regular expressions", () => {
    expect(describePattern("allow", "run_shell", "^git (status|diff)")).toBeNull();
    expect(describePattern("deny", "run_shell", "")).toBeNull();
  });
});
