// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { pluginCommandsApi } from "@/lib/plugin-commands-api";
import { stubBackend } from "@/test/render";

afterEach(() => vi.unstubAllGlobals());

describe("plugin slash commands", () => {
  it("never calls the backend for ordinary messages or built-in commands", async () => {
    const calls = stubBackend({});
    for (const text of ["hello there", "/goal tidy notes", "/compact", "/learn https://x.test", "  ", "/notes: x", "/Notes:go", "see /notes:go later"]) {
      expect(await pluginCommandsApi.expand(text)).toBeNull();
    }
    expect(calls).toEqual([]);
  });

  it("expands a plugin command into its prompt", async () => {
    const calls = stubBackend({ "POST /api/plugin-commands/expand": { expanded: true, command: "/notes:summarize", prompt: "Summarise report.pdf in three bullets." } });
    expect(await pluginCommandsApi.expand("/notes:summarize report.pdf")).toBe("Summarise report.pdf in three bullets.");
    expect(calls[0]?.body).toEqual({ text: "/notes:summarize report.pdf" });
  });

  it("accepts plugin names up to 32 characters and ignores longer ones", async () => {
    const calls = stubBackend({ "POST /api/plugin-commands/expand": { expanded: true, command: "/enterprise-search:digest", prompt: "Digest." } });
    expect(await pluginCommandsApi.expand("/enterprise-search:digest today")).toBe("Digest.");
    expect(calls).toHaveLength(1);
    const long = `/${"a".repeat(33)}:go`;
    expect(await pluginCommandsApi.expand(long)).toBeNull();
    expect(calls).toHaveLength(1);
  });

  it("sends the text as typed when the command is unknown or the backend fails", async () => {
    stubBackend({ "POST /api/plugin-commands/expand": { expanded: false } });
    expect(await pluginCommandsApi.expand("/ghost:run now")).toBeNull();
    stubBackend({});
    expect(await pluginCommandsApi.expand("/notes:summarize x")).toBeNull();
  });

  it("lists the commands for the slash menu", async () => {
    stubBackend({ "GET /api/plugin-commands": { commands: [{ plugin: "notes", name: "summarize", command: "/notes:summarize", description: "Summarise a file", argument_hint: "<file>" }] } });
    expect((await pluginCommandsApi.list()).map((item) => item.command)).toEqual(["/notes:summarize"]);
  });
});
