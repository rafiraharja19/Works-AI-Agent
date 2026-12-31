// @vitest-environment jsdom
import { renderHook, waitFor, act } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const row = (id: string) => ({ id, title: `T ${id}`, archived: false, pinned: false, updated_at: "2026-11-03T00:00:00Z", created_at: "2026-11-03T00:00:00Z" });

const api = vi.hoisted(() => ({
  listConversations: vi.fn(),
  getLatestConversation: vi.fn(),
  getConversation: vi.fn(),
  setConversationArchived: vi.fn(),
  readConversationChat: vi.fn(),
}));

vi.mock("@/lib/conversations", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/conversations")>()),
  listConversations: api.listConversations,
  getLatestConversation: api.getLatestConversation,
  getConversation: api.getConversation,
  setConversationArchived: api.setConversationArchived,
}));
vi.mock("@/lib/chat/tree-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/chat/tree-api")>()),
  readConversationChat: api.readConversationChat,
}));

beforeEach(() => {
  vi.resetModules();
  Object.values(api).forEach((fn) => fn.mockReset());
});

describe("daftar riwayat (S2-7)", () => {
  it("hasil daftar tetap dipakai walau initChat memilih percakapan terakhir saat daftar masih dimuat", async () => {
    const { initChat, refreshConversationList, useChatStore } = await import("@/lib/chat-store");
    let resolveList!: (rows: unknown[]) => void;
    api.listConversations.mockReturnValue(new Promise((resolve) => (resolveList = resolve)));
    api.getLatestConversation.mockResolvedValue(row("c1"));
    api.getConversation.mockResolvedValue(row("c1"));
    api.readConversationChat.mockResolvedValue({ messages: [], tree: null });

    const { result } = renderHook(() => useChatStore());
    const pendingRefresh = refreshConversationList(); // tiket diambil saat belum ada percakapan aktif
    await act(async () => {
      await initChat(); // memilih c1 -> tujuan sesi berubah sebelum daftar kembali
    });
    await waitFor(() => expect(result.current.conversationId).toBe("c1"));
    await act(async () => {
      resolveList([row("c1"), row("c2")]);
      await pendingRefresh;
    });
    expect(result.current.conversations.map((item) => item.id)).toEqual(["c1", "c2"]);
  });

  it("pembaruan baris di tengah pemuatan tidak membuang daftar penuh (N14b-49)", async () => {
    const { refreshConversationList, applyConversationChange, useChatStore } = await import("@/lib/chat-store");
    let resolveList!: (rows: unknown[]) => void;
    api.listConversations.mockReturnValue(new Promise((resolve) => (resolveList = resolve)));
    const { result } = renderHook(() => useChatStore());
    const pending = refreshConversationList();
    act(() => {
      applyConversationChange({ eventType: "UPDATE", new: { ...row("c2"), title: "Baru", updated_at: "2026-11-05T00:00:00Z" } as never, old: {} });
      applyConversationChange({ eventType: "UPDATE", new: { ...row("c9"), updated_at: "2026-11-05T01:00:00Z" } as never, old: {} });
      applyConversationChange({ eventType: "DELETE", new: {}, old: { id: "c3" } });
    });
    await act(async () => {
      resolveList([row("c1"), row("c2"), row("c3")]);
      await pending;
    });
    expect(result.current.conversations.map((item) => item.id)).toEqual(["c9", "c2", "c1"]);
    expect(result.current.conversations.find((item) => item.id === "c2")?.title).toBe("Baru");
  });

  it("asks for every starred chat and counts only the recent rows as the page", async () => {
    const { refreshConversationList, useChatStore } = await import("@/lib/chat-store");
    const recent = Array.from({ length: 29 }, (_, n) => row(`c${n}`));
    const old = { ...row("old"), pinned: true, beyond_recent: true };
    api.listConversations.mockResolvedValueOnce([...recent, old]).mockResolvedValue([...recent, { ...row("old"), pinned: true }]);
    const { result } = renderHook(() => useChatStore());
    await act(() => refreshConversationList());
    expect(api.listConversations).toHaveBeenCalledWith(30, true);
    expect(result.current.conversationsComplete).toBe(true);
    await act(() => refreshConversationList());
    expect(result.current.conversations.at(-1)?.beyond_recent).toBeUndefined();
  });

  it("daftar yang hanya beda work_mode tetap diterapkan (lencana Full access di Recents, 31d.2)", async () => {
    const { refreshConversationList, useChatStore } = await import("@/lib/chat-store");
    api.listConversations.mockResolvedValueOnce([{ ...row("c1"), work_mode: "manual" }]).mockResolvedValue([{ ...row("c1"), work_mode: "full_access" }]);
    const { result } = renderHook(() => useChatStore());
    await act(() => refreshConversationList());
    await act(() => refreshConversationList());
    expect(result.current.conversations[0]?.work_mode).toBe("full_access");
  });

  it("arsip di tengah pemuatan tetap membuang hasil daftar basi (tidak mengembalikan baris arsip)", async () => {
    const { refreshConversationList, archiveConversation, useChatStore } = await import("@/lib/chat-store");
    let resolveList!: (rows: unknown[]) => void;
    api.listConversations.mockReturnValue(new Promise((resolve) => (resolveList = resolve)));
    api.setConversationArchived.mockResolvedValue({ ...row("c1"), archived: true });
    const { result } = renderHook(() => useChatStore());
    const pending = refreshConversationList();
    await act(async () => {
      await archiveConversation(row("c1") as never, true, false);
    });
    await act(async () => {
      resolveList([row("c1"), row("c2")]);
      await pending;
    });
    expect(result.current.conversations.map((item) => item.id)).not.toContain("c1");
  });

  it("tidak memicu re-render saat refreshConversationList mengembalikan daftar dan activeConversation identik", async () => {
    const { initChat, refreshConversationList, useChatStore } = await import("@/lib/chat-store");
    const fullRow = (overrides: Record<string, unknown> = {}) => ({
      ...row("c1"),
      ai_status: "idle",
      unread: false,
      active_leaf_id: "m1",
      ...overrides,
    });
    api.getLatestConversation.mockResolvedValue(fullRow());
    api.readConversationChat.mockResolvedValue({ messages: [], tree: null });
    api.listConversations.mockImplementation(async () => [fullRow()]);
    api.getConversation.mockImplementation(async () => fullRow());

    let renders = 0;
    const { result } = renderHook(() => {
      renders += 1;
      return useChatStore();
    });

    await act(async () => {
      await initChat();
    });
    await waitFor(() => expect(result.current.conversationId).toBe("c1"));

    // Panggilan pertama tetap setState karena !conversationsLoaded
    await act(async () => {
      await refreshConversationList();
    });
    expect(result.current.conversationsLoaded).toBe(true);

    const rendersAfterFirst = renders;
    // Panggilan kedua & ketiga dengan data ekuivalen (objek baru tiap fetch) -> 0 re-render
    await act(async () => {
      await refreshConversationList();
      await refreshConversationList();
    });
    expect(renders).toBe(rendersAfterFirst);

    // Perubahan field (mis. ai_status / title) tetap memicu setState
    api.listConversations.mockResolvedValueOnce([fullRow({ title: "Judul Baru", ai_status: "running" })]);
    api.getConversation.mockResolvedValueOnce(fullRow({ title: "Judul Baru", ai_status: "running" }));
    await act(async () => {
      await refreshConversationList();
    });
    expect(renders).toBeGreaterThan(rendersAfterFirst);
    expect(result.current.conversations[0]?.title).toBe("Judul Baru");
    expect(result.current.activeConversation?.ai_status).toBe("running");
  });
});
