// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SseFrame } from "@/lib/chat-sse";

const userMessage = { id: "u1", role: "user" as const, text: "halo", createdAt: 1 };
const row = { id: "c1", title: "T", archived: false, pinned: false, updated_at: "2026-11-03T00:00:00Z", created_at: "2026-11-03T00:00:00Z" };

const mocks = vi.hoisted(() => ({
  getConversation: vi.fn(),
  readConversationChat: vi.fn(),
  findLiveChatTask: vi.fn(),
  streamTaskEvents: vi.fn(),
  streamChat: vi.fn(),
  stopTask: vi.fn(),
  adopt: vi.fn(),
  list: vi.fn(),
  notifyError: vi.fn(),
}));

vi.mock("@/lib/conversations", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/conversations")>()),
  getConversation: mocks.getConversation,
  listConversations: vi.fn(async () => []),
}));
vi.mock("@/lib/chat/tree-api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/chat/tree-api")>()), readConversationChat: mocks.readConversationChat }));
vi.mock("@/lib/chat-sse", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/chat-sse")>()),
  findLiveChatTask: mocks.findLiveChatTask,
  streamTaskEvents: mocks.streamTaskEvents,
  streamChat: mocks.streamChat,
  stopTask: mocks.stopTask,
}));
vi.mock("@/lib/bg-command", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/bg-command")>()),
  backgroundApi: { adopt: mocks.adopt, list: mocks.list },
}));
vi.mock("@/lib/notify", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/notify")>()),
  notify: { error: mocks.notifyError, undo: vi.fn() },
}));

beforeEach(() => {
  vi.resetModules();
  Object.values(mocks).forEach((fn) => fn.mockReset());
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  mocks.getConversation.mockResolvedValue(row);
  mocks.readConversationChat.mockResolvedValue({ messages: [userMessage], tree: null });
  mocks.findLiveChatTask.mockResolvedValue({ id: "t1", conversation_id: "c1" });
  mocks.adopt.mockResolvedValue({ id: "bg1", status: "running" });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Stream terkendali; `signals` mencatat signal tiap sambungan supaya tes bisa memastikan stream dilepas. */
function controlledStream() {
  const queue: SseFrame[] = [];
  let wake: (() => void) | null = null;
  const signals: Array<AbortSignal | undefined> = [];
  async function* generator(params: { signal?: AbortSignal; onTaskId?: (id: string) => void }): AsyncGenerator<SseFrame> {
    signals.push(params.signal);
    params.onTaskId?.("t1");
    for (;;) {
      if (params.signal?.aborted) throw new DOMException("aborted", "AbortError");
      while (queue.length > 0) yield queue.shift() as SseFrame;
      await new Promise<void>((resolve) => {
        wake = resolve;
        params.signal?.addEventListener("abort", () => resolve());
      });
    }
  }
  return {
    generator,
    signals,
    push: (frame: SseFrame) => {
      queue.push(frame);
      wake?.();
    },
  };
}

/** Buka percakapan c1 dengan giliran hidup (sambung otomatis) sampai bubble bot berstatus streaming. */
async function openRunning() {
  const stream = controlledStream();
  mocks.streamTaskEvents.mockImplementation((params) => stream.generator(params));
  const store = await import("@/lib/chat-store");
  const view = renderHook(() => store.useChatStore());
  await act(async () => {
    await store.loadConversation("c1");
  });
  await waitFor(() => expect(view.result.current.messages.at(-1)).toMatchObject({ role: "bot", streaming: true }));
  return { store, view, stream };
}

describe("pindah giliran ke latar (5.7c S3)", () => {
  it("adopt lalu lepas stream tanpa stopTask; pending false; bubble diganti catatan", async () => {
    const { store, view, stream } = await openRunning();
    let moved = false;
    await act(async () => {
      moved = await store.moveTurnToBackground();
    });
    expect(moved).toBe(true);
    expect(mocks.adopt).toHaveBeenCalledWith("t1", "c1");
    expect(mocks.stopTask).not.toHaveBeenCalled();
    expect(stream.signals[0]?.aborted).toBe(true);
    await waitFor(() => expect(view.result.current.pending).toBe(false));
    expect(view.result.current.messages.at(-1)).toMatchObject({ role: "bot", text: "Moved to background", streaming: false, streamStatus: "final" });
    expect(mocks.notifyError).not.toHaveBeenCalled();
  });

  it("409 already_background dianggap sukses (tanpa toast)", async () => {
    const { ApiError } = await import("@/lib/api");
    mocks.adopt.mockRejectedValue(new ApiError("http", "already", 409, "already_background"));
    const { store, view } = await openRunning();
    let moved = false;
    await act(async () => {
      moved = await store.moveTurnToBackground();
    });
    expect(moved).toBe(true);
    expect(mocks.notifyError).not.toHaveBeenCalled();
    expect(mocks.stopTask).not.toHaveBeenCalled();
    expect(view.result.current.messages.at(-1)?.text).toBe("Moved to background");
  });

  it.each(["not_running", "too_many_active", "not_adoptable"])("galat %s: toast, giliran tetap berjalan", async (code) => {
    const { ApiError } = await import("@/lib/api");
    mocks.adopt.mockRejectedValue(new ApiError("http", `pesan ${code}`, 409, code));
    const { store, view } = await openRunning();
    let moved = true;
    await act(async () => {
      moved = await store.moveTurnToBackground();
    });
    expect(moved).toBe(false);
    expect(mocks.notifyError).toHaveBeenCalledWith(`pesan ${code}`, expect.anything());
    expect(view.result.current.pending).toBe(true);
    expect(view.result.current.messages.at(-1)).toMatchObject({ streaming: true });
  });

  it("buka ulang percakapan yang masih berjalan di latar menyambung otomatis", async () => {
    const { store, view } = await openRunning();
    await act(async () => {
      await store.moveTurnToBackground();
    });
    await waitFor(() => expect(view.result.current.pending).toBe(false));
    const stream2 = controlledStream();
    mocks.streamTaskEvents.mockImplementation((params) => stream2.generator(params));
    mocks.readConversationChat.mockResolvedValue({ messages: [userMessage], tree: null });
    await act(async () => {
      await store.loadConversation("c1");
    });
    await waitFor(() => expect(view.result.current.pending).toBe(true));
    expect(mocks.findLiveChatTask).toHaveBeenCalledTimes(2);
    expect(mocks.streamTaskEvents).toHaveBeenLastCalledWith(expect.objectContaining({ taskId: "t1", after: 0 }));
  });

  it("tugas latar selesai: pendengar dipanggil dan pesan dimuat ulang", async () => {
    const tree = { conversationId: "c1", activeLeafId: "b2", nodes: [] };
    const { store, view } = await openRunning();
    vi.useFakeTimers({ toFake: ["setTimeout", "Date"] });
    mocks.list.mockResolvedValueOnce([{ id: "bg1", status: "running" }]).mockResolvedValue([{ id: "bg1", status: "completed" }]);
    const done = vi.fn();
    store.onBackgroundTurnDone(done);
    await act(async () => {
      await store.moveTurnToBackground();
    });
    mocks.readConversationChat.mockResolvedValue({
      messages: [userMessage, { id: "b2", role: "bot", text: "Hasil akhir", createdAt: 3, streamStatus: "final" }],
      tree,
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
    });
    expect(done).not.toHaveBeenCalled(); // masih running
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
    });
    expect(done).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
    await waitFor(() => expect(view.result.current.messages.at(-1)?.text).toBe("Hasil akhir"));
  });
});

describe("409 conversation_busy saat kirim (5.7c S3)", () => {
  const busy = "The previous answer in this conversation is still running.";

  it("toast, pesan ditarik, teks kembali ke composer", async () => {
    mocks.findLiveChatTask.mockResolvedValue(null);
    const { ChatBusyError } = await import("@/lib/chat-sse");
    mocks.streamChat.mockImplementation(() => (async function* (): AsyncGenerator<SseFrame> {
      yield* [];
      throw new ChatBusyError(busy);
    })());
    const store = await import("@/lib/chat-store");
    const view = renderHook(() => store.useChatStore());
    await act(async () => {
      await store.loadConversation("c1");
    });
    await act(async () => {
      await store.sendChatMessage({ text: "pesan baru", userName: "U", errorText: "gagal" });
    });
    expect(mocks.notifyError).toHaveBeenCalledWith(busy);
    expect(view.result.current.prefill).toBe("pesan baru");
    expect(view.result.current.pending).toBe(false);
    expect(view.result.current.messages.map((m) => m.id)).toEqual(["u1"]);
  });

  it("Stop lalu langsung kirim: Run lama belum selesai, ditolak dan teks tetap ada", async () => {
    const { store, view } = await openRunning();
    await act(async () => store.cancelStream());
    expect(mocks.stopTask).toHaveBeenCalledWith("t1");
    await waitFor(() => expect(view.result.current.pending).toBe(false));
    const { ChatBusyError } = await import("@/lib/chat-sse");
    mocks.streamChat.mockImplementation(() => (async function* (): AsyncGenerator<SseFrame> {
      yield* [];
      throw new ChatBusyError(busy);
    })());
    await act(async () => {
      await store.sendChatMessage({ text: "langsung kirim", userName: "U", errorText: "gagal" });
    });
    expect(mocks.notifyError).toHaveBeenCalledWith(busy);
    expect(view.result.current.prefill).toBe("langsung kirim");
  });
});

describe("skill ditolak server (38.2b1)", () => {
  it("nama skill terkirim; pesan ditarik dan draf berchip kembali ke composer", async () => {
    mocks.findLiveChatTask.mockResolvedValue(null);
    const { ChatSkillError } = await import("@/lib/chat-sse");
    mocks.streamChat.mockImplementation(() => (async function* (): AsyncGenerator<SseFrame> {
      yield* [];
      throw new ChatSkillError("That skill is turned off.");
    })());
    const store = await import("@/lib/chat-store");
    const view = renderHook(() => store.useChatStore());
    await act(async () => {
      await store.loadConversation("c1");
    });
    await act(async () => {
      await store.sendChatMessage({ text: "use pdf here", skills: ["pdf"], draft: "use /pdf here", userName: "U", errorText: "gagal" });
    });
    expect(mocks.streamChat).toHaveBeenCalledWith(expect.objectContaining({ message: "use pdf here", skills: ["pdf"] }));
    expect(mocks.notifyError).toHaveBeenCalledWith("That skill is turned off.");
    expect(view.result.current.prefill).toBe("use /pdf here");
    expect(view.result.current.messages.map((m) => m.id)).toEqual(["u1"]);
  });
});

describe("pesan gagal setelah mode/model diterapkan (38.2b2)", () => {
  it.each([false, true])("kegagalan sebelum frame pertama menarik pesan dan memulihkan draf (skill=%s)", async (typed) => {
    mocks.findLiveChatTask.mockResolvedValue(null);
    const { ChatSkillError } = await import("@/lib/chat-sse");
    mocks.streamChat.mockImplementation(() => (async function* (): AsyncGenerator<SseFrame> {
      yield* [];
      throw typed ? new ChatSkillError("That skill is turned off.") : new Error("Chat stream request failed: 500");
    })());
    const store = await import("@/lib/chat-store");
    const view = renderHook(() => store.useChatStore());
    await act(async () => {
      await store.loadConversation("c1");
    });
    await act(async () => {
      await store.sendChatMessage({ text: "look around", draft: "/plan look around", applied: "Plan mode", userName: "U", errorText: "gagal" });
    });
    expect(mocks.notifyError).toHaveBeenCalledWith(`${typed ? "That skill is turned off." : "Your message was not sent."} Already applied: Plan mode.`);
    expect(view.result.current.prefill).toBe("/plan look around");
    expect(view.result.current.messages.map((m) => m.id)).toEqual(["u1"]);
  });
});

describe("percakapan Bot gagal dibuat setelah setelan diterapkan (38.2b2)", () => {
  it("draf kembali dan yang sudah diterapkan disebut", async () => {
    mocks.findLiveChatTask.mockResolvedValue(null);
    const store = await import("@/lib/chat-store");
    const view = renderHook(() => store.useChatStore());
    await act(async () => {
      await store.sendChatMessage({ text: "look around", draft: "/plan look around", applied: "Plan mode", userName: "U", errorText: "gagal", ensureConversation: async () => null });
    });
    expect(mocks.notifyError).toHaveBeenCalledWith("Your message was not sent. Already applied: Plan mode.");
    expect(view.result.current.prefill).toBe("/plan look around");
    expect(mocks.streamChat).not.toHaveBeenCalled();
  });
});

describe("percakapan Bot: mode gagal disimpan (38.2b2)", () => {
  it("tidak membuat percakapan dan tidak mengirim; draf kembali", async () => {
    mocks.findLiveChatTask.mockResolvedValue(null);
    const store = await import("@/lib/chat-store");
    const { workModeApi } = await import("@/lib/work-mode");
    vi.spyOn(workModeApi, "setLastMode").mockRejectedValueOnce(new Error("403"));
    const view = renderHook(() => store.useChatStore());
    const ensureConversation = vi.fn(async () => "c-bot");
    await act(async () => {
      store.setRuntimePendingMode(store.getActiveRuntimeKey(), "plan");
      await store.sendChatMessage({ text: "look around", draft: "/plan look around", applied: "Plan mode", userName: "U", errorText: "gagal", ensureConversation });
    });
    expect(mocks.notifyError).toHaveBeenCalledWith("Could not change the mode. Your message was not sent.");
    expect(view.result.current.prefill).toBe("/plan look around");
    expect(ensureConversation).not.toHaveBeenCalled();
    expect(mocks.streamChat).not.toHaveBeenCalled();
  });
});
