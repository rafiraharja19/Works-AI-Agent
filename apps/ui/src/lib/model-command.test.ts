// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { getConversationModel, parseModelCommand, resolveModelArg, setConversationModel } from "@/lib/model-command";
import { stubBackend } from "@/test/render";

afterEach(() => vi.unstubAllGlobals());

const AVAILABLE = [
  { id: "claude-sonnet-x", provider_id: "anthropic" },
  { id: "claude-haiku-x", provider_id: "anthropic" },
  { id: "gemini-3.1-flash-lite", provider_id: "gemini" },
];

describe("parseModelCommand", () => {
  it("recognises the bare command and the command with a name", () => {
    expect(parseModelCommand("/model")).toEqual({});
    expect(parseModelCommand("  /MODEL  ")).toEqual({});
    expect(parseModelCommand("/model claude-sonnet-x")).toEqual({ arg: "claude-sonnet-x" });
  });

  it("ignores everything else", () => {
    for (const text of ["model", "/modelx", "/models", "tolong /model", "", "/compact"]) {
      expect(parseModelCommand(text), text).toBeNull();
    }
  });
});

describe("resolveModelArg", () => {
  it("maps auto/default to automatic choice", () => {
    expect(resolveModelArg("auto", AVAILABLE)).toEqual({ kind: "auto" });
    expect(resolveModelArg("Default", AVAILABLE)).toEqual({ kind: "auto" });
  });

  it("accepts an exact id (any case) or a part that matches exactly one model", () => {
    expect(resolveModelArg("CLAUDE-HAIKU-X", AVAILABLE)).toEqual({ kind: "model", id: "claude-haiku-x" });
    expect(resolveModelArg("sonnet", AVAILABLE)).toEqual({ kind: "model", id: "claude-sonnet-x" });
    expect(resolveModelArg("flash", AVAILABLE)).toEqual({ kind: "model", id: "gemini-3.1-flash-lite" });
  });

  it("refuses ambiguous or unknown names", () => {
    expect(resolveModelArg("claude", AVAILABLE)).toEqual({ kind: "unknown" });
    expect(resolveModelArg("gpt", AVAILABLE)).toEqual({ kind: "unknown" });
  });
});

describe("conversation model API", () => {
  it("reads and writes the model of one conversation", async () => {
    const calls = stubBackend({
      "GET /api/conversations/c%2F1/model": { model: null, available: AVAILABLE },
      "PUT /api/conversations/c%2F1/model": { model: "claude-haiku-x", cache_reset: true },
    });
    expect((await getConversationModel("c/1")).available).toHaveLength(3);
    expect(await setConversationModel("c/1", "claude-haiku-x")).toEqual({ model: "claude-haiku-x", cache_reset: true });
    expect(calls[1]).toEqual({ key: "PUT /api/conversations/c%2F1/model", body: { model: "claude-haiku-x" } });
    await setConversationModel("c/1", null);
    expect(calls[2]?.body).toEqual({ model: null });
  });
});
