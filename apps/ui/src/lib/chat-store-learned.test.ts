// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SseFrame } from "@/lib/chat-sse";

const mocks = vi.hoisted(() => ({ streamChat: vi.fn(), fetchLearned: vi.fn(), getConversation: vi.fn(), readConversationChat: vi.fn() }));

vi.mock("@/lib/chat-sse", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/chat-sse")>()), streamChat: mocks.streamChat }));
vi.mock("@/lib/activity/learned", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/activity/learned")>()), fetchLearned: mocks.fetchLearned }));
vi.mock("@/lib/conversations", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/conversations")>()),
  getConversation: mocks.getConversation,
  listConversations: vi.fn(async () => []),
}));
vi.mock("@/lib/chat/tree-api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/chat/tree-api")>()), readConversationChat: mocks.readConversationChat }));

const DONE: SseFrame = { type: "done", conversation_id: "c1", message_id: "m9", model: null, route: null, sources: null, web_sources: null, images: null, message: "Jawaban final yang cukup panjang." };

beforeEach(() => {
  vi.resetModules();
  Object.values(mocks).forEach((fn) => fn.mockReset());
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  mocks.getConversation.mockResolvedValue({ id: "c1", title: "T", archived: false, pinned: false, updated_at: "2026-11-03T00:00:00Z", created_at: "2026-11-03T00:00:00Z" });
  mocks.readConversationChat.mockResolvedValue({ messages: [], tree: null });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function send(frames: SseFrame[]) {
  mocks.streamChat.mockImplementation(async function* () {
    for (const frame of frames) yield frame;
  });
  const { sendChatMessage, useChatStore, loadConversation } = await import("@/lib/chat-store");
  const view = renderHook(() => useChatStore());
  await act(async () => {
    await loadConversation("c1");
  });
  await act(async () => {
    await sendChatMessage({ text: "halo", userName: "U", errorText: "gagal" });
  });
  return view;
}

describe("belajar otomatis dan preferensi di pesan (14b.9f)", () => {
  it("preference_saved menempel di pesan bot (satu per key) dan tidak lagi memunculkan toast", async () => {
    const { result } = await send([
      { type: "preference_saved", key: "language", label: "Language", value: "Indonesian", previous_value: null, version: 1 },
      { type: "preference_saved", key: "language", label: "Language", value: "English", previous_value: "Indonesian", version: 2 },
      DONE,
    ]);
    const bot = result.current.messages.find((message) => message.role === "bot");
    expect(bot?.savedPreferences).toEqual([expect.objectContaining({ key: "language", value: "English", version: 2 })]);
  });

  it("muat ulang jalur dari server sesudah giliran tidak menghapus keadaan yang hanya hidup di sesi", async () => {
    const node = { id: "m9", role: "bot", text: "Jawaban final yang cukup panjang.", createdAt: 5, conversationId: "c1", parentId: null, streamStatus: "final" };
    mocks.readConversationChat
      .mockResolvedValueOnce({ messages: [], tree: null })
      .mockResolvedValue({ messages: [node], tree: { conversationId: "c1", nodes: [node], activeLeafId: "m9" } });
    const { result } = await send([
      { type: "preference_saved", key: "language", label: "Language", value: "Indonesian", previous_value: null, version: 1 },
      { type: "subagent_activity", run_id: "r1", profile: "coder", status: "completed", tokens: 5 },
      { type: "background_update", id: "bg1", title: "t", status: "running" },
      DONE,
    ]);
    await waitFor(() => expect(mocks.readConversationChat.mock.calls.length).toBeGreaterThan(1));
    await waitFor(() => expect(result.current.tree?.activeLeafId).toBe("m9"));
    const bot = result.current.messages.find((message) => message.id === "m9");
    expect(bot).toMatchObject({
      savedPreferences: [expect.objectContaining({ key: "language" })],
      subagents: [expect.objectContaining({ runId: "r1" })],
      background: [expect.objectContaining({ id: "bg1" })],
    });
  });

  it("setelah jawaban final, `learned` ditarik ulang (jeda 2/4/8 dtk) dan berhenti begitu ada hasil", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const learned = [{ proposalId: 1, kind: "memory", summary: "Suka kopi", status: "approved", memoryId: "mem1" }];
    mocks.fetchLearned.mockResolvedValueOnce(new Map()).mockResolvedValueOnce(new Map([["m9", learned]]));
    const { result } = await send([DONE]);
    expect(mocks.fetchLearned).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2100);
    });
    expect(mocks.fetchLearned).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4100);
    });
    await waitFor(() => expect(result.current.messages.find((message) => message.id === "m9")?.learned).toEqual(learned));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(mocks.fetchLearned).toHaveBeenCalledTimes(2);
  });

  it("frame learning_update menempelkan hasil belajar di pesan final tanpa menarik ulang jalur aktif", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const items = [{ proposal_id: 7, kind: "memory", summary: "Suka kopi", status: "approved", memory_id: "mem1" }];
    const { result } = await send([DONE, { type: "learning_update", message_id: "m9", items }]);
    expect(result.current.messages.find((message) => message.id === "m9")?.learned).toEqual([
      { proposalId: 7, kind: "memory", summary: "Suka kopi", status: "approved", memoryId: "mem1" },
    ]);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000);
    });
    expect(mocks.fetchLearned).not.toHaveBeenCalled(); // polling cadangan berhenti karena frame sudah datang
  });

  it("learning_update kosong menghentikan polling dan tidak menambah `learned`; pesan lain diabaikan", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { result } = await send([DONE, { type: "learning_update", message_id: "lain", items: [{ proposal_id: 1, kind: "skill", summary: "x", status: "pending" }] }, { type: "learning_update", message_id: "m9", items: [] }]);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000);
    });
    expect(result.current.messages.find((message) => message.id === "m9")?.learned).toBeUndefined();
    expect(mocks.fetchLearned).not.toHaveBeenCalled();
  });

  it("hasil belajar per sesi yang datang belakangan menempel lewat polling status, hanya pada pesan percakapan itu", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mocks.fetchLearned.mockResolvedValue(new Map());
    const { result } = await send([DONE]);
    const { startConversationStatusSync } = await import("@/lib/chat-store");
    const row = await mocks.getConversation("c1");
    mocks.getConversation.mockResolvedValue({ ...row, learned: { m9: [{ proposal_id: 8, kind: "memory", summary: "Uses pnpm", status: "approved", memory_id: "mem2", replaced: "Uses npm" }], lain: [{ proposal_id: 9, kind: "skill", summary: "x", status: "pending" }] } });
    const stop = startConversationStatusSync();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(9_000);
    });
    stop();
    expect(result.current.messages.filter((message) => message.learned).map((message) => [message.id, message.learned])).toEqual([
      ["m9", [{ proposalId: 8, kind: "memory", summary: "Uses pnpm", status: "approved", memoryId: "mem2", replaced: "Uses npm" }]],
    ]);
  });

  it("ingatan yang dilupakan: daftar kosong dari polling menghapus barisnya", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mocks.fetchLearned.mockResolvedValue(new Map());
    const { result } = await send([DONE]);
    const { startConversationStatusSync } = await import("@/lib/chat-store");
    const row = await mocks.getConversation("c1");
    const learned = () => result.current.messages.find((message) => message.id === "m9")?.learned;
    mocks.getConversation.mockResolvedValue({ ...row, learned: { m9: [{ proposal_id: 8, kind: "memory", summary: "Uses pnpm", status: "approved", memory_id: "mem2" }] } });
    const stop = startConversationStatusSync();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    expect(learned()).toHaveLength(1);
    mocks.getConversation.mockResolvedValue({ ...row, learned: { m9: [] } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    stop();
    expect(learned()).toBeUndefined();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000); // habiskan percobaan `learned` sesudah jawaban, supaya tidak bocor ke tes berikutnya
    });
  });

  it("tanpa hasil sampai percobaan ketiga: berhenti dan tidak menambah `learned`", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mocks.fetchLearned.mockResolvedValue(new Map());
    const { result } = await send([DONE]);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000);
    });
    expect(mocks.fetchLearned).toHaveBeenCalledTimes(3);
    expect(result.current.messages.find((message) => message.id === "m9")?.learned).toBeUndefined();
  });
});
