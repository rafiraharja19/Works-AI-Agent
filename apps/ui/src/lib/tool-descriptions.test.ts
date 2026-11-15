import { describe, expect, it } from "vitest";
import { TOOL_DESCRIPTIONS, WRITE_TOOLS, describeTool } from "@/lib/tool-descriptions";

describe("tool-descriptions", () => {
  it("13 tool bawaan bisa-dipilih punya deskripsi satu kalimat berhuruf awal besar", () => {
    expect(Object.keys(TOOL_DESCRIPTIONS)).toHaveLength(13);
    for (const text of Object.values(TOOL_DESCRIPTIONS)) expect(text).toMatch(/^[A-Z].*[.)]$/);
  });
  it("tool tulis hanya yang ada di katalog", () => {
    for (const name of WRITE_TOOLS) expect(TOOL_DESCRIPTIONS[name]).toBeTruthy();
  });
  it("describeTool: bawaan, MCP (dengan/tanpa server), tak dikenal", () => {
    expect(describeTool("read_file")).toBe("Read a text file in an allowed folder.");
    expect(describeTool("gh_search", { kind: "mcp", server: "GitHub" })).toBe("MCP tool from GitHub");
    expect(describeTool("x", { kind: "mcp", server: "?" })).toBe("MCP tool");
    expect(describeTool("zzz")).toBe("");
  });
});
