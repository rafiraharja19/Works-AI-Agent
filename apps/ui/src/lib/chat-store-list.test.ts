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
});
