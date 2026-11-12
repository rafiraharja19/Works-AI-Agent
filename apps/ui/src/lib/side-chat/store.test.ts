// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SseFrame } from "@/lib/chat-sse";

type Deferred = { push: (frame: SseFrame) => void; end: () => void };

const mocks = vi.hoisted(() => ({
  streams: [] as Array<{ options: Record<string, unknown>; deferred: Deferred }>,
  streamChat: vi.fn(),
  listSideChatTabs: vi.fn(),
  createSideChatTab: vi.fn(),
  updateSideChatTab: vi.fn(),
  deleteSideChatTab: vi.fn(),
}));

vi.mock("@/lib/chat-sse", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/chat-sse")>()),
  streamChat: mocks.streamChat,
}));
vi.mock("@/lib/side-chat/api", () => ({
  listSideChatTabs: mocks.listSideChatTabs,
  createSideChatTab: mocks.createSideChatTab,
  updateSideChatTab: mocks.updateSideChatTab,
  deleteSideChatTab: mocks.deleteSideChatTab,
}));

/** Stream yang dikendalikan tes: frame didorong manual sampai `end()`. */
function controlledStream(options: Record<string, unknown>) {
  const queue: SseFrame[] = [];
  let wake: (() => void) | null = null;
  let ended = false;
  const deferred: Deferred = {
    push: (frame) => {
      queue.push(frame);
      wake?.();
    },
    end: () => {
      ended = true;
      wake?.();
    },
  };
  mocks.streams.push({ options, deferred });
  return (async function* () {
    while (true) {
      if (queue.length) yield queue.shift()!;
      else if (ended) return;
      else await new Promise<void>((resolve) => (wake = resolve));
    }
  })();
}

const done = (message: string): SseFrame => ({ type: "done", message }) as SseFrame;
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(async () => {
  vi.resetModules();
  mocks.streams.length = 0;
  mocks.streamChat.mockReset().mockImplementation((options: Record<string, unknown>) => controlledStream(options));
  mocks.listSideChatTabs.mockReset().mockResolvedValue([]);
  mocks.createSideChatTab.mockReset().mockResolvedValue("srv-1");
  mocks.updateSideChatTab.mockReset().mockResolvedValue(true);
  mocks.deleteSideChatTab.mockReset().mockResolvedValue(true);
});

describe("side chat bertab (14b.10c)", () => {
  it("dua tab mengalir bersamaan, masing-masing dengan jawabannya sendiri", async () => {
    const store = await import("@/lib/side-chat/store");
    const a = store.openSideChatTab("c1", "m1")!;
    const b = store.openSideChatTab("c1", "m1")!;
    void store.sendSideChat(a, "pertanyaan A", { userName: "u" });
    void store.sendSideChat(b, "pertanyaan B", { userName: "u" });
    await tick();
    expect(store.getSideChat()!.tabs.map((tab) => tab.pending)).toEqual([true, true]);
    mocks.streams[1]!.deferred.push(done("jawaban B"));
    mocks.streams[0]!.deferred.push(done("jawaban A"));
    await tick();
    await tick();
    const [tabA, tabB] = store.getSideChat()!.tabs;
    expect(tabA!.messages.map((m) => m.text)).toEqual(["pertanyaan A", "jawaban A"]);
    expect(tabB!.messages.map((m) => m.text)).toEqual(["pertanyaan B", "jawaban B"]);
    expect([tabA!.pending, tabB!.pending]).toEqual([false, false]);
  });

  it("konteks dibekukan: anchor tab dikirim apa adanya walau tab lain dibuka untuk jawaban yang lebih baru", async () => {
    const store = await import("@/lib/side-chat/store");
    const a = store.openSideChatTab("c1", "m1")!;
    store.openSideChatTab("c1", "m9");
    void store.sendSideChat(a, "halo", { userName: "u" });
    await tick();
    expect((mocks.streams[0]!.options.sideChat as { anchorMessageId: string }).anchorMessageId).toBe("m1");
    expect(mocks.streams[0]!.options.conversationId).toBeNull();
    mocks.streams[0]!.deferred.push(done("ok"));
  });

  it("giliran pertama membuat tab di server (POST), giliran berikutnya memperbarui (PATCH)", async () => {
    const store = await import("@/lib/side-chat/store");
    const a = store.openSideChatTab("c1", "m1")!;
    expect(mocks.createSideChatTab).not.toHaveBeenCalled(); // tab kosong hanya lokal
    void store.sendSideChat(a, "satu", { userName: "u" });
    await tick();
    mocks.streams[0]!.deferred.push(done("jawab satu"));
    await tick();
    await tick();
    expect(mocks.createSideChatTab).toHaveBeenCalledTimes(1);
    expect(mocks.createSideChatTab.mock.calls[0]!.slice(0, 2)).toEqual(["c1", "m1"]);
    expect(store.getSideChat()!.tabs[0]!.serverId).toBe("srv-1");
    void store.sendSideChat(a, "dua", { userName: "u" });
    await tick();
    mocks.streams[1]!.deferred.push(done("jawab dua"));
    await tick();
    await tick();
    expect(mocks.updateSideChatTab).toHaveBeenCalledTimes(1);
    expect(mocks.updateSideChatTab.mock.calls[0]![1]).toBe("srv-1");
    expect(mocks.createSideChatTab).toHaveBeenCalledTimes(1);
  });

  it("gagal simpan menandai tab belum tersimpan dan dicoba lagi di giliran berikutnya", async () => {
    const store = await import("@/lib/side-chat/store");
    mocks.createSideChatTab.mockResolvedValueOnce(null);
    const a = store.openSideChatTab("c1", "m1")!;
    void store.sendSideChat(a, "satu", { userName: "u" });
    await tick();
    mocks.streams[0]!.deferred.push(done("jawab"));
    await tick();
    await tick();
    expect(store.getSideChat()!.tabs[0]!.saved).toBe(false);
    void store.sendSideChat(a, "dua", { userName: "u" });
    await tick();
    mocks.streams[1]!.deferred.push(done("jawab dua"));
    await tick();
    await tick();
    expect(mocks.createSideChatTab).toHaveBeenCalledTimes(2);
    expect(store.getSideChat()!.tabs[0]!.saved).toBe(true);
  });

  it("pasangan pengalihan tidak ikut disimpan", async () => {
    const store = await import("@/lib/side-chat/store");
    const a = store.openSideChatTab("c1", "m1")!;
    void store.sendSideChat(a, "buatkan file", { userName: "u" });
    await tick();
    mocks.streams[0]!.deferred.push({ type: "side_chat_redirect", question: "buatkan file" } as SseFrame);
    mocks.streams[0]!.deferred.push(done("Tanyakan di main chat."));
    await tick();
    await tick();
    expect(mocks.createSideChatTab).not.toHaveBeenCalled();
  });

  it("menutup tab menghapusnya di server; Undo membuatnya lagi", async () => {
    const store = await import("@/lib/side-chat/store");
    const a = store.openSideChatTab("c1", "m1")!;
    void store.sendSideChat(a, "satu", { userName: "u" });
    await tick();
    mocks.streams[0]!.deferred.push(done("jawab"));
    await tick();
    await tick();
    const removed = store.closeSideChatTab(a)!;
    expect(removed.title).toBeNull();
    expect(store.getSideChat()!.tabs).toHaveLength(0);
    await tick();
    expect(mocks.deleteSideChatTab).toHaveBeenCalledWith("c1", "srv-1");
    store.reopenSideChatTab(removed);
    await tick();
    expect(store.getSideChat()!.tabs).toHaveLength(1);
    expect(mocks.createSideChatTab).toHaveBeenCalledTimes(2);
  });

  it("pindah percakapan membatalkan stream yang berjalan dan memuat tab percakapan tujuan", async () => {
    const store = await import("@/lib/side-chat/store");
    const a = store.openSideChatTab("c1", "m1")!;
    void store.sendSideChat(a, "satu", { userName: "u" });
    await tick();
    const signal = mocks.streams[0]!.options.signal as AbortSignal;
    mocks.listSideChatTabs.mockResolvedValueOnce([{ id: "t9", anchor_message_id: "m5", title: "Lama", messages: [{ role: "user", content: "x" }] }]);
    await store.loadSideChats("c2");
    expect(signal.aborted).toBe(true);
    const state = store.getSideChat()!;
    expect(state.conversationId).toBe("c2");
    expect(state.tabs.map((tab) => tab.id)).toEqual(["t9"]);
    expect(state.panelOpen).toBe(false);
  });

  it("sideChatsReady menunggu pemulihan tab, jadi Ctrl+; sesudahnya membuka tab server (bukan tab kosong)", async () => {
    const store = await import("@/lib/side-chat/store");
    let resolveList!: (rows: unknown[]) => void;
    mocks.listSideChatTabs.mockReturnValueOnce(new Promise((resolve) => (resolveList = resolve)));
    const loading = store.loadSideChats("c3");
    let ready = false;
    void store.sideChatsReady().then(() => (ready = true));
    await tick();
    expect(ready).toBe(false);
    resolveList([{ id: "t1", anchor_message_id: "m1", title: "A", messages: [{ role: "user", content: "x" }] }]);
    await loading;
    await store.sideChatsReady();
    expect(store.requestOpenSideChat("c3", "m9")).toBe(store.getSideChat()!.activeTabId);
    expect(store.getSideChat()!.tabs.map((tab) => tab.id)).toEqual(["t1"]);
    expect(store.getSideChat()!.panelOpen).toBe(true);
  });

  it("menutup tab yang sedang menjawab membatalkan stream-nya tanpa mengganggu tab lain", async () => {
    const store = await import("@/lib/side-chat/store");
    const a = store.openSideChatTab("c1", "m1")!;
    const b = store.openSideChatTab("c1", "m1")!;
    void store.sendSideChat(a, "A", { userName: "u" });
    void store.sendSideChat(b, "B", { userName: "u" });
    await tick();
    store.closeSideChatTab(a);
    expect((mocks.streams[0]!.options.signal as AbortSignal).aborted).toBe(true);
    expect((mocks.streams[1]!.options.signal as AbortSignal).aborted).toBe(false);
  });

  it("frame status mengisi tahap jawaban dan tahap tidak ikut payload simpan", async () => {
    const store = await import("@/lib/side-chat/store");
    const a = store.openSideChatTab("c1", "m1")!;
    void store.sendSideChat(a, "tanya", { userName: "u" });
    await tick();
    mocks.streams[0]!.deferred.push({ type: "status", stage: "routing" } as SseFrame);
    mocks.streams[0]!.deferred.push({ type: "status", stage: "generating" } as SseFrame);
    await tick();
    const streaming = store.getSideChat()!.tabs[0]!.messages.at(-1)!;
    expect(streaming.stages).toEqual(["routing", "generating"]);
    mocks.streams[0]!.deferred.push(done("jawab"));
    await tick();
    await tick();
    const finished = store.getSideChat()!.tabs[0]!.messages.at(-1)!;
    expect(finished.stages).toEqual(["routing", "generating"]);
    expect(typeof finished.durationMs).toBe("number");
    expect(JSON.stringify(mocks.createSideChatTab.mock.calls)).not.toContain("routing");
  });

  it("batas 8 tab", async () => {
    const store = await import("@/lib/side-chat/store");
    for (let i = 0; i < 8; i += 1) store.openSideChatTab("c1", "m1")!;
    expect(store.getSideChat()!.tabs).toHaveLength(8);
    expect(store.openSideChatTab("c1", "m1")).toBeNull();
    expect(store.getSideChat()!.tabs).toHaveLength(8);
  });
});
