// @vitest-environment jsdom
import { renderHook, waitFor, act } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SseFrame } from "@/lib/chat-sse";

const row = (id: string) => ({ id, title: `T ${id}`, archived: false, pinned: false, updated_at: "2026-11-03T00:00:00Z", created_at: "2026-11-03T00:00:00Z" });
const userMessage = { id: "u1", role: "user" as const, text: "halo", createdAt: 1 };
const botMessage = { id: "b1", role: "bot" as const, text: "sudah selesai", createdAt: 2, streamStatus: "final" as const };

const api = vi.hoisted(() => ({
  getConversation: vi.fn(),
  readConversationChat: vi.fn(),
  findLiveChatTask: vi.fn(),
  streamTaskEvents: vi.fn(),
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
  streamTaskEvents: api.streamTaskEvents,
}));

beforeEach(() => {
  vi.resetModules();
  Object.values(api).forEach((fn) => fn.mockReset());
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  api.getConversation.mockResolvedValue(row("c1"));
});

/** Stream terkendali: frame didorong satu per satu dari tes. */
function controlledStream() {
  const queue: SseFrame[] = [];
  let wake: (() => void) | null = null;
  let closed = false;
  let hooks: { onReconnecting?: (value: boolean) => void } = {};
  async function* generator(params: { onReconnecting?: (value: boolean) => void }): AsyncGenerator<SseFrame> {
    hooks = params;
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
    reconnecting: (value: boolean) => hooks.onReconnecting?.(value),
  };
}

async function open() {
  const { loadConversation, useChatStore } = await import("@/lib/chat-store");
  const view = renderHook(() => useChatStore());
  await act(async () => {
    await loadConversation("c1");
  });
  return view;
}

describe("muat ulang menyambung ke run hidup (14b.9a)", () => {
  it("pesan terakhir pesan pengguna + run hidup: bubble bot baru memutar ulang log dari after=0 sampai done", async () => {
    api.readConversationChat.mockResolvedValue({ messages: [userMessage], tree: null });
    api.findLiveChatTask.mockResolvedValue({ id: "t1", conversation_id: "c1" });
    const stream = controlledStream();
    api.streamTaskEvents.mockImplementation((params) => stream.generator(params));

    const { result } = await open();
    await waitFor(() => expect(result.current.messages.at(-1)?.role).toBe("bot"));
    expect(api.streamTaskEvents).toHaveBeenCalledWith(expect.objectContaining({ taskId: "t1", after: 0 }));
    expect(result.current.messages.at(-1)).toMatchObject({ streaming: true });
    expect(result.current.pending).toBe(true);

    await act(async () => {
      stream.push({ type: "tool_activity", id: "a", name: "run_shell", kind: "shell", summary: "Run ls", status: "running" });
      stream.push({ type: "todo_update", items: [{ content: "Baca", status: "in_progress" }] });
      stream.push({ type: "goal_update", phase: "active", step: 1, max_steps: 4, reason: "" });
      stream.push({ type: "background_update", id: "bg", title: "2 subagent task(s)", status: "running" });
      stream.push({ type: "subagent_activity", run_id: "r1", profile: "coder", status: "running", tokens: null });
      stream.push({ type: "subagent_activity", run_id: "r1", profile: "coder", status: "completed", tokens: 40 });
    });
    await waitFor(() => expect(result.current.messages.at(-1)?.background).toHaveLength(1));
    expect(result.current.messages.at(-1)).toMatchObject({
      toolActivity: [{ id: "a", status: "running" }],
      todos: [{ content: "Baca", status: "in_progress" }],
      goal: { phase: "active", step: 1, maxSteps: 4 },
      subagents: [{ runId: "r1", profile: "coder", status: "completed", tokens: 40 }],
    });

    await act(async () => {
      stream.push({ type: "background_update", id: "bg", title: "2 subagent task(s)", status: "completed" });
      stream.push({ type: "token", text: "Hasil" });
      stream.push({ type: "done", conversation_id: "c1", message_id: "b9", model: null, route: null, sources: null, web_sources: null, images: null, message: "Hasil" });
      stream.close();
    });
    await waitFor(() => expect(result.current.pending).toBe(false));
    const last = result.current.messages.at(-1);
    expect(last).toMatchObject({ text: "Hasil", streaming: false, streamStatus: "final" });
    expect(last?.background).toEqual([{ id: "bg", title: "2 subagent task(s)", status: "completed" }]);
  });

  it("reconnecting menyala selama putus dan padam saat frame berikutnya tiba", async () => {
    api.readConversationChat.mockResolvedValue({ messages: [userMessage], tree: null });
    api.findLiveChatTask.mockResolvedValue({ id: "t1", conversation_id: "c1" });
    const stream = controlledStream();
    api.streamTaskEvents.mockImplementation((params) => stream.generator(params));
    const { result } = await open();
    await waitFor(() => expect(result.current.messages.at(-1)?.role).toBe("bot"));

    await act(async () => stream.reconnecting(true));
    expect(result.current.messages.at(-1)?.reconnecting).toBe(true);
    await act(async () => stream.reconnecting(false));
    expect(result.current.messages.at(-1)?.reconnecting).toBe(false);
    await act(async () => stream.close());
  });

  it.each([
    ["cancelled", "cancelled", { cancelled: true }],
    ["budget_exceeded", "interrupted", { errorMessage: "The task hit its time limit." }],
    ["interrupted", "interrupted", { errorMessage: "The task was interrupted." }],
  ])("task_status %s menutup giliran sebagai %s dan menutup aktivitas yang berjalan", async (status, expected, extra) => {
    api.readConversationChat.mockResolvedValue({ messages: [userMessage], tree: null });
    api.findLiveChatTask.mockResolvedValue({ id: "t1", conversation_id: "c1" });
    const stream = controlledStream();
    api.streamTaskEvents.mockImplementation((params) => stream.generator(params));
    const { result } = await open();
    await waitFor(() => expect(result.current.messages.at(-1)?.role).toBe("bot"));

    const message = status === "budget_exceeded" ? "The task hit its time limit." : status === "interrupted" ? "The task was interrupted." : "The task was stopped.";
    await act(async () => {
      stream.push({ type: "tool_activity", id: "a", name: "run_shell", kind: "shell", summary: "Run ls", status: "running" });
      stream.push({ type: "task_status", status, message });
      stream.close();
    });
    await waitFor(() => expect(result.current.pending).toBe(false));
    expect(result.current.messages.at(-1)).toMatchObject({ streaming: false, streamStatus: expected, toolActivity: [{ id: "a", status: "cancelled" }], ...extra });
  });

  it("task_status failed tanpa teks parsial menjadi galat pada bubble", async () => {
    api.readConversationChat.mockResolvedValue({ messages: [userMessage], tree: null });
    api.findLiveChatTask.mockResolvedValue({ id: "t1", conversation_id: "c1" });
    const stream = controlledStream();
    api.streamTaskEvents.mockImplementation((params) => stream.generator(params));
    const { result } = await open();
    await waitFor(() => expect(result.current.messages.at(-1)?.role).toBe("bot"));
    await act(async () => {
      stream.push({ type: "task_status", status: "failed", message: "Sorry, something went wrong while processing your message." });
      stream.close();
    });
    await waitFor(() => expect(result.current.pending).toBe(false));
    expect(result.current.messages.at(-1)).toMatchObject({ error: true, streamStatus: "failed", text: "Sorry, something went wrong while processing your message." });
  });

  it("jawaban sudah tersimpan (pesan terakhir bot): tidak menyambung dan tidak menggandakan", async () => {
    api.readConversationChat.mockResolvedValue({ messages: [userMessage, botMessage], tree: null });
    api.findLiveChatTask.mockResolvedValue({ id: "t1", conversation_id: "c1" });
    const { result } = await open();
    await act(async () => undefined);
    expect(api.findLiveChatTask).not.toHaveBeenCalled();
    expect(api.streamTaskEvents).not.toHaveBeenCalled();
    expect(result.current.messages).toHaveLength(2);
  });

  it("tanpa run hidup percakapan dimuat seperti biasa", async () => {
    api.readConversationChat.mockResolvedValue({ messages: [userMessage], tree: null });
    api.findLiveChatTask.mockResolvedValue(null);
    const { result } = await open();
    await waitFor(() => expect(api.findLiveChatTask).toHaveBeenCalled());
    expect(result.current.messages).toHaveLength(1);
    expect(result.current.pending).toBe(false);
  });
});
