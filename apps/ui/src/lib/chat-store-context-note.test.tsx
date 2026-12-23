// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SseFrame } from "@/lib/chat-sse";

const api = vi.hoisted(() => ({ getConversation: vi.fn(), readConversationChat: vi.fn(), findLiveChatTask: vi.fn(), streamTaskEvents: vi.fn() }));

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
  streamTaskEvents: api.streamTaskEvents,
}));

const COMPACTED = "Earlier messages were summarized to fit this model.";
const FAILED = "Couldn't summarize earlier messages. This reply may miss some of them.";

beforeEach(() => {
  vi.resetModules();
  Object.values(api).forEach((fn) => fn.mockReset());
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  api.getConversation.mockResolvedValue({ id: "c1", title: "T", archived: false, pinned: false, updated_at: "2026-11-03T00:00:00Z", created_at: "2026-11-03T00:00:00Z" });
  api.readConversationChat.mockResolvedValue({ messages: [{ id: "u1", role: "user", text: "halo", createdAt: 1 }], tree: null });
  api.findLiveChatTask.mockResolvedValue({ id: "t1", conversation_id: "c1" });
});
afterEach(cleanup);

async function replay(frames: SseFrame[]) {
  api.streamTaskEvents.mockImplementation(async function* () {
    yield* frames;
  });
  const { loadConversation, useChatStore } = await import("@/lib/chat-store");
  const view = renderHook(() => useChatStore());
  await act(async () => {
    await loadConversation("c1");
  });
  await waitFor(() => expect(view.result.current.messages.at(-1)).toMatchObject({ role: "bot", streaming: false }));
  return view.result.current.messages.at(-1)!;
}

const done = { type: "done", conversation_id: "c1", message_id: "b9", model: null, route: null, sources: null, web_sources: null, images: null, message: "Hasil" } as SseFrame;

async function show(message: unknown) {
  const { ChatMessageItem } = await import("@/components/chat-message-item");
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ChatMessageItem message={message as never} pending={false} onRetry={async () => true} onSend={() => undefined} onOpenPanel={() => undefined} onRespondToAction={async () => ({ ok: true })} />
    </QueryClientProvider>,
  );
}

describe("catatan kompaksi otomatis (31c.2)", () => {
  it.each([
    ["compacted", COMPACTED],
    ["failed", FAILED],
  ] as const)("frame %s tampil sekali di awal pesan asisten, juga bila log diputar ulang", async (status, text) => {
    const frame: SseFrame = { type: "context_compaction", status, messages: 4, message: text };
    const message = await replay([frame, { type: "token", text: "Hasil" }, frame, done]);
    expect(message.contextNote).toBe(text);

    await show(message);
    const note = screen.getByText(text); // getByText gagal bila ganda
    expect(note.getAttribute("role")).toBe("status");
    expect(note.compareDocumentPosition(screen.getByText("Hasil")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(note.className).not.toContain("destructive");
  });
});
