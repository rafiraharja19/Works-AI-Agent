// @vitest-environment jsdom
import { renderHook, waitFor, act } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const row = (id: string) => ({ id, title: `T ${id}`, archived: false, pinned: false, updated_at: "2026-11-03T00:00:00Z", created_at: "2026-11-03T00:00:00Z" });

const api = vi.hoisted(() => ({
  listConversations: vi.fn(),
  getLatestConversation: vi.fn(),
  getConversation: vi.fn(),
  readConversationChat: vi.fn(),
}));

vi.mock("@/lib/conversations", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/conversations")>()),
  listConversations: api.listConversations,
  getLatestConversation: api.getLatestConversation,
  getConversation: api.getConversation,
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
});
