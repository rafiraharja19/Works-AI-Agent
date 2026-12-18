// @vitest-environment jsdom
import { renderHook, waitFor, act } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SseFrame } from "@/lib/chat-sse";

const row = (id: string) => ({ id, title: `T ${id}`, archived: false, pinned: false, updated_at: "2026-11-03T00:00:00Z", created_at: "2026-11-03T00:00:00Z" });

const api = vi.hoisted(() => ({
  getConversation: vi.fn(),
  readConversationChat: vi.fn(),
  findLiveChatTask: vi.fn(),
  streamChat: vi.fn(),
}));

vi.mock("@/lib/conversations", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/conversations")>()),
  getConversation: api.getConversation,
  listConversations: vi.fn(async () => []),
}));
vi.mock("@/lib/chat/tree-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/chat/tree-api")>()),
  readConversationChat: api.readConversationChat,
}));
vi.mock("@/lib/chat-sse", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/chat-sse")>()),
  findLiveChatTask: api.findLiveChatTask,
  streamChat: api.streamChat,
}));

beforeEach(() => {
  vi.resetModules();
  Object.values(api).forEach((fn) => fn.mockReset());
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  api.getConversation.mockImplementation(async (id: string) => row(id));
  api.readConversationChat.mockResolvedValue({ messages: [], tree: null });
  api.findLiveChatTask.mockResolvedValue(null);
});

function controlledStream() {
  const queue: SseFrame[] = [];
  let wake: (() => void) | null = null;
  let closed = false;
  async function* generator(): AsyncGenerator<SseFrame> {
    for (;;) {
      while (queue.length > 0) yield queue.shift() as SseFrame;
      if (closed) return;
      await new Promise<void>((resolve) => (wake = resolve));
    }
  }
  return {
    generator,
    push: (frame: SseFrame) => {
      queue.push(frame);
      wake?.();
    },
    close: () => {
      closed = true;
      wake?.();
    },
  };
}

const send = (store: typeof import("@/lib/chat-store"), text: string) =>
  store.sendChatMessage({ text, userName: "Me", errorText: "boom" });

describe("runtime per percakapan (ADR 17.3)", () => {
  it("dua percakapan streaming serentak tidak saling mengganggu", async () => {
    const streams = [controlledStream(), controlledStream()];
    api.streamChat.mockImplementation(() => streams[api.streamChat.mock.calls.length - 1].generator());
    const store = await import("@/lib/chat-store");
    const view = renderHook(() => store.useChatStore());
    const c1 = renderHook(() => store.useConversationRuntime("c1"));
    const c2 = renderHook(() => store.useConversationRuntime("c2"));

    await act(async () => store.loadConversation("c1"));
    await act(async () => void send(store, "satu"));
    await act(async () => streams[0].push({ type: "token", text: "A1" }));
    await waitFor(() => expect(view.result.current.messages.at(-1)?.text).toBe("A1"));

    await act(async () => store.loadConversation("c2"));
    await act(async () => void send(store, "dua"));
    await act(async () => streams[1].push({ type: "token", text: "B1" }));
    await waitFor(() => expect(c2.result.current.messages.at(-1)?.text).toBe("B1"));
    expect(store.liveStreamCount()).toBe(2);

    // c1 terlepas di latar dan terus menerima tokennya sendiri.
    await act(async () => streams[0].push({ type: "token", text: "A2" }));
    await waitFor(() => expect(c1.result.current.messages.at(-1)?.text).toBe("A1A2"));
    expect(c1.result.current).toMatchObject({ live: true, shown: false, pending: true });
    expect(c2.result.current).toMatchObject({ live: true, shown: true });
    expect(view.result.current.conversationId).toBe("c2");
    expect(view.result.current.messages.at(-1)?.text).toBe("B1");

    // c2 selesai tanpa menyentuh c1.
    await act(async () => {
      streams[1].push({ type: "done", conversation_id: "c2", message_id: "m2", model: null, route: null, sources: null, web_sources: null, images: null, message: "B1" });
      streams[1].close();
    });
    await waitFor(() => expect(view.result.current.pending).toBe(false));
    expect(c1.result.current.pending).toBe(true);
    expect(c1.result.current.messages.at(-1)?.text).toBe("A1A2");
    await act(async () => streams[0].close());
  });

  it("menolak stream kelima (batas 4 serentak)", async () => {
    const streams = Array.from({ length: 5 }, () => controlledStream());
    api.streamChat.mockImplementation(() => streams[api.streamChat.mock.calls.length - 1].generator());
    const store = await import("@/lib/chat-store");
    renderHook(() => store.useChatStore());
    for (let i = 1; i <= 4; i += 1) {
      await act(async () => store.loadConversation(`c${i}`));
      await act(async () => void send(store, `m${i}`));
    }
    expect(store.liveStreamCount()).toBe(store.MAX_CONCURRENT_STREAMS);
    await act(async () => store.loadConversation("c5"));
    let ok = true;
    await act(async () => {
      ok = await send(store, "m5");
    });
    expect(ok).toBe(false);
    expect(api.streamChat).toHaveBeenCalledTimes(4);
    await act(async () => streams.forEach((stream) => stream.close()));
  });
});
