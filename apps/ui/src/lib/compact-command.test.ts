// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { compactConversation, parseCompactCommand } from "@/lib/compact-command";
import { stubBackend } from "@/test/render";

afterEach(() => vi.unstubAllGlobals());

describe("parseCompactCommand", () => {
  it("recognises the bare command and the command with a focus", () => {
    expect(parseCompactCommand("/compact")).toEqual({});
    expect(parseCompactCommand("  /compact  ")).toEqual({});
    expect(parseCompactCommand("/COMPACT fokus ke anggaran")).toEqual({ focus: "fokus ke anggaran" });
    expect(parseCompactCommand("/compact line one\nline two")).toEqual({ focus: "line one\nline two" });
  });

  it("caps the focus at 200 characters", () => {
    expect(parseCompactCommand(`/compact ${"x".repeat(500)}`)?.focus).toHaveLength(200);
  });

  it("ignores everything else", () => {
    for (const text of ["compact", "/compactor", "/compactx foo", "tolong /compact", "", "/btw", "/"]) {
      expect(parseCompactCommand(text), text).toBeNull();
    }
  });
});

describe("compactConversation", () => {
  it("posts the focus to the conversation and returns the result", async () => {
    const calls = stubBackend({ "POST /api/conversations/abc%2F1/compact": { compacted: true, messages_summarized: 6 } });
    const result = await compactConversation("abc/1", "anggaran");
    expect(result.compacted).toBe(true);
    expect(calls[0]).toEqual({ key: "POST /api/conversations/abc%2F1/compact", body: { focus: "anggaran" } });
    await compactConversation("abc/1");
    expect(calls[1]?.body).toEqual({});
  });
});
