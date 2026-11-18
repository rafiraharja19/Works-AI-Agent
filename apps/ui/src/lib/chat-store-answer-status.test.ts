// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const question = { pendingId: "p1", botMessageId: "b1", questions: [{ kind: "approval", question: "Allow?", header: "Approval", multiSelect: false, options: [] }] };

beforeEach(() => {
  vi.resetModules();
  localStorage.setItem("works.connection", JSON.stringify({ apiBase: "http://127.0.0.1:8000", token: "t" }));
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => undefined))); // aliran jawaban tidak pernah selesai: keadaan "sedang berjalan setelah dijawab"
});

describe("jawaban izin (14c-6): status giliran sesudah dijawab", () => {
  it("setelah Allow, pesan berstatus generating (header berjalan), bukan awaiting_input (Waiting for you)", async () => {
    const store = await import("@/lib/chat-store");
    const view = renderHook(() => store.useChatStore());
    act(() => store.__devSeedChatState({
      conversationId: "c1",
      activeQuestion: question as never,
      messages: [{ id: "b1", role: "bot", text: "", createdAt: 1, streaming: false, streamStatus: "awaiting_input" }] as never,
    }));
    void act(() => { void store.respondToAskUserQuestion([{ question: "Allow?", selected: ["Allow once"] }] as never); });
    await act(async () => { await Promise.resolve(); });
    const bot = view.result.current.messages.find((m) => m.id === "b1");
    expect(view.result.current.activeQuestion).toBeNull();
    expect(bot?.streaming).toBe(true);
    expect(bot?.streamStatus).toBe("generating");
  });
});
