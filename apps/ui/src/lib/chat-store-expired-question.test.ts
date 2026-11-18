// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const question = { pendingId: "p1", botMessageId: "b1", questions: [{ kind: "approval", question: "Allow?", header: "Approval", multiSelect: false, options: [] }] };
const tree = { conversationId: "c1", activeLeafId: "u1", nodes: [] };
let calls: string[];

beforeEach(() => {
  vi.resetModules();
  calls = [];
  localStorage.setItem("works.connection", JSON.stringify({ apiBase: "http://127.0.0.1:8000", token: "t" }));
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    calls.push(String(url));
    return String(url).includes("pending-question")
      ? new Response(JSON.stringify({ conversation_id: "c1", pending_question: null }), { status: 200 })
      : new Response("{}", { status: 404 });
  }));
});

async function seeded() {
  const store = await import("@/lib/chat-store");
  const view = renderHook(() => store.useChatStore());
  act(() => store.__devSeedChatState({ conversationId: "c1", tree: tree as never, activeQuestion: question as never }));
  return { store, view };
}

describe("settleExpiredQuestion (14c-4)", () => {
  it("melepas kartu yang kedaluwarsa dari state dan meminta backend menutupnya lewat baca pending-question", async () => {
    const { store, view } = await seeded();
    await act(async () => { await store.settleExpiredQuestion("p1"); });
    expect(view.result.current.activeQuestion).toBeNull();
    expect(calls.some((url) => url.includes("/api/conversations/c1/pending-question"))).toBe(true);
    expect(calls.some((url) => url.includes("/api/conversations/c1/active-path"))).toBe(true); // pesan not run dimuat ulang
    expect(calls.some((url) => url.includes("/api/conversations?"))).toBe(true); // titik sidebar mengikuti status baru
  });

  it("mengabaikan id kartu lain (kartu baru tidak ikut terlepas)", async () => {
    const { store, view } = await seeded();
    await act(async () => { await store.settleExpiredQuestion("lain"); });
    expect(view.result.current.activeQuestion).not.toBeNull();
    expect(calls).toEqual([]);
  });
});
