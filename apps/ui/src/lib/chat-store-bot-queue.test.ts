// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const question = { pendingId: "p1", botMessageId: "b1", questions: [{ kind: "approval", question: "Allow?", header: "Approval", multiSelect: false, options: [] }] };
const HOLD = "/api/conversations/c1/bot-queue/hold";
let urls: string[] = [];

/** Percakapan c1 TANPA metadata (bot_id belum termuat), satu giliran dilanjutkan lewat jawaban izin. */
async function resumeTurn(stream: () => Promise<Response>) {
  vi.stubGlobal("fetch", vi.fn((input: unknown) => {
    const url = String(input);
    urls.push(url);
    return url.endsWith(HOLD) ? Promise.resolve(new Response("{}", { headers: { "Content-Type": "application/json" } })) : stream();
  }));
  const store = await import("@/lib/chat-store");
  renderHook(() => store.useChatStore());
  act(() => store.__devSeedChatState({
    conversationId: "c1",
    activeQuestion: question as never,
    messages: [{ id: "b1", role: "bot", text: "", createdAt: 1, streaming: false, streamStatus: "awaiting_input" }] as never,
  }));
  void act(() => { void store.respondToAskUserQuestion([{ question: "Allow?", selected: ["Allow once"] }] as never); });
  await act(async () => { await Promise.resolve(); });
  return store;
}

const held = () => urls.filter((url) => url.endsWith(HOLD)).length;

beforeEach(() => {
  urls = [];
  vi.resetModules();
  localStorage.setItem("works.connection", JSON.stringify({ apiBase: "http://127.0.0.1:8000", token: "t" }));
});

describe("antrean lanjutan Bot ditahan (35.5b)", () => {
  it("Stop menahan antrean walau metadata percakapan belum termuat", async () => {
    const store = await resumeTurn(() => new Promise(() => undefined));
    expect(held()).toBe(0);
    act(() => store.cancelStream());
    expect(held()).toBe(1);
  });

  it("giliran lanjutan yang putus tanpa jawaban final menahan antrean", async () => {
    await resumeTurn(() => Promise.resolve(new Response("", { headers: { "Content-Type": "text/event-stream" } })));
    await vi.waitFor(() => expect(held()).toBe(1));
  });
});
