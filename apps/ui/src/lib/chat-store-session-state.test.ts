// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ fetchSessionState: vi.fn(), getConversation: vi.fn(), readConversationChat: vi.fn() }));

vi.mock("@/lib/session-state", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/session-state")>()), fetchSessionState: mocks.fetchSessionState }));
vi.mock("@/lib/conversations", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/conversations")>()),
  getConversation: mocks.getConversation,
  listConversations: vi.fn(async () => []),
}));
vi.mock("@/lib/chat/tree-api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/chat/tree-api")>()), readConversationChat: mocks.readConversationChat }));

const bot = (id: string) => ({ id, role: "bot", text: "Jawaban", createdAt: 1, streamStatus: "final" });
const pref = (key: string, message_id: string | null) => ({ key, label: key, value: "v", version: 2, message_id, updated_at: "x" });

beforeEach(() => {
  vi.resetModules();
  Object.values(mocks).forEach((fn) => fn.mockReset());
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  mocks.getConversation.mockResolvedValue({ id: "c1", title: "T", archived: false, pinned: false, updated_at: "2026-11-03T00:00:00Z", created_at: "2026-11-03T00:00:00Z" });
  mocks.readConversationChat.mockResolvedValue({ messages: [bot("m1"), bot("m2")], tree: null });
});
afterEach(() => vi.unstubAllGlobals());

async function open() {
  const { useChatStore, loadConversation } = await import("@/lib/chat-store");
  const view = renderHook(() => useChatStore());
  await act(async () => {
    await loadConversation("c1");
  });
  return view;
}

describe("pulihkan keadaan sesi saat percakapan dibuka (L5.2)", () => {
  it("preferensi tersimpan menempel ke pesan bot asalnya, tanpa Undo", async () => {
    mocks.fetchSessionState.mockResolvedValue({ saved_preferences: [pref("language", "m2"), pref("tone", "m2"), pref("orphan", null)] });
    const { result } = await open();
    await waitFor(() => expect(result.current.messages.find((m) => m.id === "m2")?.savedPreferences).toHaveLength(2));
    expect(result.current.messages.find((m) => m.id === "m2")?.savedPreferences?.[0]).toMatchObject({ key: "language", undoable: false });
    expect(result.current.messages.find((m) => m.id === "m1")?.savedPreferences).toBeUndefined();
  });

  it("respons kosong: tidak ada yang berubah", async () => {
    mocks.fetchSessionState.mockResolvedValue({ subagents: [], saved_preferences: [] });
    const { result } = await open();
    await waitFor(() => expect(mocks.fetchSessionState).toHaveBeenCalledWith("c1"));
    expect(result.current.messages.every((m) => m.savedPreferences === undefined)).toBe(true);
  });

  it("galat endpoint: percakapan tetap terbuka", async () => {
    mocks.fetchSessionState.mockRejectedValue(new Error("500"));
    const { result } = await open();
    await waitFor(() => expect(mocks.fetchSessionState).toHaveBeenCalled());
    expect(result.current.conversationId).toBe("c1");
    expect(result.current.messages).toHaveLength(2);
  });
  it("subagen, tugas latar, dan goal menempel ke bot yang menjawab pesan pengguna bertanda; baris lama tanpa message_id tidak ditempel (L5.2b)", async () => {
    mocks.readConversationChat.mockResolvedValue({ messages: [{ id: "u1", role: "user", text: "a", createdAt: 1 }, bot("b1"), { id: "u2", role: "user", text: "b", createdAt: 2 }, bot("b2")], tree: null });
    mocks.fetchSessionState.mockResolvedValue({
      subagents: [
        { id: "r1", profile_name: "Peneliti", status: "completed", instruction: " cari ", tokens: 12, message_id: "u2" },
        { id: "r0", profile_name: "Lama", status: "completed", instruction: "x", tokens: null, message_id: null },
      ],
      background: [{ id: "g1", title: "Tugas", status: "running", message_id: "u2" }],
      goal: { phase: "continue", steps: 3, max_steps: 30, reason: null, message_id: "u1" },
    });
    const { result } = await open();
    await waitFor(() => expect(result.current.messages.find((m) => m.id === "b2")?.subagents).toHaveLength(1));
    const b1 = result.current.messages.find((m) => m.id === "b1")!;
    const b2 = result.current.messages.find((m) => m.id === "b2")!;
    expect(b2.subagents?.[0]).toEqual({ runId: "r1", profile: "Peneliti", status: "completed", tokens: 12, task: "cari" });
    expect(b2.background).toEqual([{ id: "g1", title: "Tugas", status: "running" }]);
    expect(b1.goal).toEqual({ phase: "continue", step: 3, maxSteps: 30, reason: "" });
    expect(b1.subagents).toBeUndefined();
    expect(b2.goal).toBeUndefined();
  });
});
