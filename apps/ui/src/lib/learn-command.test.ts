import { describe, expect, it } from "vitest";
import { parseLearnCommand } from "@/lib/learn-command";

describe("parseLearnCommand", () => {
  it("reads a folder or URL after /learn", () => {
    expect(parseLearnCommand("/learn D:\\Docs\\guide")).toEqual({ source: "D:\\Docs\\guide" });
    expect(parseLearnCommand("  /LEARN https://example.com/doc  ")).toEqual({ source: "https://example.com/doc" });
  });
  it("strips matching quotes around a path with spaces", () => {
    expect(parseLearnCommand('/learn "D:\\My Docs"')).toEqual({ source: "D:\\My Docs" });
  });
  it("is a command without a source, so the composer can show the usage hint", () => {
    expect(parseLearnCommand("/learn")).toEqual({});
    expect(parseLearnCommand("/learn   ")).toEqual({});
  });
  it("ignores other text and similar command names", () => {
    expect(parseLearnCommand("/learning x")).toBeNull();
    expect(parseLearnCommand("please /learn x")).toBeNull();
  });
});
