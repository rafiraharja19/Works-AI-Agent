import { describe, expect, it } from "vitest";
import { groupTools } from "./tool-groups";

describe("groupTools", () => {
  const groups = groupTools([
    { name: "run_shell", source: "builtin", tier: "write", description: "Run a shell command." },
    { name: "read_file", source: "builtin", tier: "read" },
    { name: "gh__issue_search", source: "mcp", tier: "read" },
    { name: "adder", source: "authored", tier: "exec", detail: "Version 2" },
    { name: "fs__list", source: "mcp", tier: "exec" },
  ]);

  it("orders Built-in, one group per MCP server, then Created", () => {
    expect(groups.map((g) => g.label)).toEqual(["Built-in", "gh", "fs", "Created"]);
  });

  it("drops the server prefix from the label, fills descriptions, and maps tiers", () => {
    const gh = groups[1].items[0];
    expect(gh).toMatchObject({ name: "gh__issue_search", label: "issue_search", description: "MCP tool from gh", tier: "read" });
    expect(groups[0].items.find((i) => i.name === "read_file")?.description).toBe("Read a text file in an allowed folder.");
    expect(groups[0].items.find((i) => i.name === "run_shell")?.tier).toBe("write");
    expect(groups[3].items[0]).toMatchObject({ description: "Version 2", tier: "write" });
  });
});

describe("groupTools locked", () => {
  it("puts locked tools in a last, disabled group keeping the backend reason as description", () => {
    const groups = groupTools([
      { name: "delegate", source: "locked", tier: null, description: "Subagents cannot create more subagents." },
      { name: "read_file", source: "builtin", tier: "read" },
      { name: "adder", source: "authored", tier: "exec" },
    ]);
    expect(groups.map((g) => g.label)).toEqual(["Built-in", "Created", "Not available to subagents"]);
    expect(groups[2].items[0]).toMatchObject({ name: "delegate", disabled: true, description: "Subagents cannot create more subagents." });
    expect(groups[0].items[0].disabled).toBeUndefined();
  });
});
