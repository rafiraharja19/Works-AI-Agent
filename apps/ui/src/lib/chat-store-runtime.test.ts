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
    // 38.2b2: sesudah setelan diterapkan tetap SATU toast, sebab dulu.
    const { notify } = await import("@/lib/notify");
    const toast = vi.spyOn(notify, "error");
    await act(async () => {
      await store.sendChatMessage({ text: "m5", applied: "Plan mode", userName: "U", errorText: "gagal" });
    });
    expect(toast.mock.calls).toEqual([["Up to 4 answers can run at once. Wait for one to finish. Already applied: Plan mode. Your message was not sent."]]);
    toast.mockRestore();
    await act(async () => streams.forEach((stream) => stream.close()));
  });

  it("state composer per pane (draft, lampiran, prefill, model, mode) tidak bocor antar runtime", async () => {
    const store = await import("@/lib/chat-store");
    const k1 = store.draftRuntimeKey("t1");
    const k2 = store.draftRuntimeKey("t2");
    const r1 = renderHook(() => store.useConversationRuntime(k1));
    const r2 = renderHook(() => store.useConversationRuntime(k2));

    const f1 = new File(["alpha"], "a.txt", { type: "text/plain" });
    const f2 = new File(["beta"], "b.txt", { type: "text/plain" });

    act(() => {
      store.setChatDraft("Draft pane 1", k1);
      store.setChatDraft("Draft pane 2", k2);
      store.addChatAttachment({ file: f1, url: null, name: "a.txt" }, k1);
      store.addChatAttachment({ file: f2, url: null, name: "b.txt" }, k2);
      store.setChatPrefill("Prefill 1", { runtimeKey: k1 });
      store.setRuntimePendingModel(k1, "gemini-2.5-flash");
      store.setRuntimePendingModel(k2, "gemini-2.5-pro");
      store.setRuntimePendingMode(k1, "plan");
      store.setRuntimePendingMode(k2, "manual");
    });

    expect(r1.result.current.draft).toBe("Draft pane 1");
    expect(r2.result.current.draft).toBe("Draft pane 2");
    expect(r1.result.current.attachments.map((a) => a.name)).toEqual(["a.txt"]);
    expect(r2.result.current.attachments.map((a) => a.name)).toEqual(["b.txt"]);
    expect(r1.result.current.prefill).toBe("Prefill 1");
    expect(r2.result.current.prefill).toBeNull();
    expect(r1.result.current.pendingModel).toBe("gemini-2.5-flash");
    expect(r2.result.current.pendingModel).toBe("gemini-2.5-pro");
    expect(r1.result.current.pendingMode).toBe("plan");
    expect(r2.result.current.pendingMode).toBe("manual");
  });

  it("dua runtime terpisah dapat mengirim, membatalkan, dan menampilkan galat secara independen", async () => {
    const streams = [controlledStream(), controlledStream()];
    api.streamChat.mockImplementation(() => streams[api.streamChat.mock.calls.length - 1].generator());
    const store = await import("@/lib/chat-store");
    const c1 = renderHook(() => store.useConversationRuntime("c1"));
    const c2 = renderHook(() => store.useConversationRuntime("c2"));

    await act(async () => store.ensureConversationRuntimeLoaded("c1"));
    await act(async () => store.ensureConversationRuntimeLoaded("c2"));

    await act(async () => void store.sendChatMessage({ runtimeKey: "c1", text: "from pane 1", userName: "Me", errorText: "err1" }));
    await act(async () => void store.sendChatMessage({ runtimeKey: "c2", text: "from pane 2", userName: "Me", errorText: "err2" }));

    await act(async () => {
      streams[0].push({ type: "token", text: "P1" });
      streams[1].push({ type: "token", text: "P2" });
    });
    await waitFor(() => expect(c1.result.current.messages.at(-1)?.text).toBe("P1"));
    await waitFor(() => expect(c2.result.current.messages.at(-1)?.text).toBe("P2"));

    // Galat di c1 tidak memengaruhi c2.
    await act(async () => {
      streams[0].push({ type: "error", message: "Folder busy", code: "main_chat_busy_folder" });
      streams[0].close();
    });
    await waitFor(() => expect(c1.result.current.pending).toBe(false));
    expect(c1.result.current.messages.at(-1)?.errorCode).toBe("main_chat_busy_folder");
    expect(c2.result.current.pending).toBe(true);

    // c2 tetap selesai normal.
    await act(async () => {
      streams[1].push({ type: "done", conversation_id: "c2", message_id: "m-c2", model: null, route: null, sources: null, web_sources: null, images: null, message: "P2 done" });
      streams[1].close();
    });
    await waitFor(() => expect(c2.result.current.pending).toBe(false));
    expect(c2.result.current.messages.at(-1)?.text).toBe("P2 done");
  });

  it("O-B: dua pembaca untuk percakapan sama mencerminkan satu runtime dan satu transkrip", async () => {
    const stream = controlledStream();
    api.streamChat.mockImplementation(() => stream.generator());
    const store = await import("@/lib/chat-store");
    const paneA = renderHook(() => store.useConversationRuntime("shared-1"));
    const paneB = renderHook(() => store.useConversationRuntime("shared-1"));

    await act(async () => store.ensureConversationRuntimeLoaded("shared-1"));
    await act(async () => void store.sendChatMessage({ runtimeKey: "shared-1", text: "mirror test", userName: "Me", errorText: "boom" }));
    await act(async () => stream.push({ type: "token", text: "Shared reply" }));

    await waitFor(() => expect(paneA.result.current.messages.at(-1)?.text).toBe("Shared reply"));
    expect(paneB.result.current.messages.at(-1)?.text).toBe("Shared reply");
    expect(paneA.result.current.pending).toBe(true);
    expect(paneB.result.current.pending).toBe(true);
    expect(paneA.result.current).toBe(paneB.result.current);

    // Kirim kedua pada percakapan yang sama ditolak selagi run hidup (satu run).
    let secondSent = true;
    await act(async () => {
      secondSent = await store.sendChatMessage({ runtimeKey: "shared-1", text: "duplicate", userName: "Me", errorText: "boom" });
    });
    expect(secondSent).toBe(false);
    expect(api.streamChat).toHaveBeenCalledTimes(1);

    await act(async () => {
      stream.push({ type: "done", conversation_id: "shared-1", message_id: "m-shared", model: null, route: null, sources: null, web_sources: null, images: null, message: "Shared reply" });
      stream.close();
    });
    await waitFor(() => expect(paneB.result.current.pending).toBe(false));
  });
});
