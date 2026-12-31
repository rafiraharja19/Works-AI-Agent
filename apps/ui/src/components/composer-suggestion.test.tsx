// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatComposer } from "@/components/chat-composer";
import type { SseFrame } from "@/lib/chat-sse";
import { loadConversation, sendChatMessage } from "@/lib/chat-store";
import { renderWithApp, stubBackend } from "@/test/render";

const userMessage = { id: "u1", role: "user" as const, text: "halo", createdAt: 1 };

const mocks = vi.hoisted(() => ({
  getConversation: vi.fn(),
  readConversationChat: vi.fn(),
  findLiveChatTask: vi.fn(),
  streamTaskEvents: vi.fn(),
  streamChat: vi.fn(),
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
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

let coarsePointer = false;

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => undefined;
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({ matches: coarsePointer && query === "(pointer: coarse)", media: query, addEventListener: () => undefined, removeEventListener: () => undefined }),
  });
});

beforeEach(() => {
  coarsePointer = false;
  Object.values(mocks).forEach((fn) => fn.mockReset());
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
});

function controlledStream() {
  const queue: SseFrame[] = [];
  let wake: (() => void) | null = null;
  let closed = false;
  async function* generator(params: { onTaskId?: (id: string) => void }): AsyncGenerator<SseFrame> {
    params.onTaskId?.("t1");
    for (;;) {
      while (queue.length > 0) yield queue.shift() as SseFrame;
      if (closed) return;
      await new Promise<void>((resolve) => { wake = resolve; });
    }
  }
  return {
    generator,
    push: (frame: SseFrame) => { queue.push(frame); wake?.(); },
    close: () => { closed = true; wake?.(); },
  };
}

const rowOf = (id: string) => ({ id, title: "T", archived: false, pinned: false, updated_at: "2026-11-03T00:00:00Z", created_at: "2026-11-03T00:00:00Z" });
const answerOf = (id: string) => ({ id: `a-${id}`, role: "bot" as const, text: "Done.", createdAt: 2 });

/** Buka percakapan dengan giliran hidup, lalu selesaikan giliran itu (jawaban `a-<id>`). */
async function finishTurn(id: string) {
  const stream = controlledStream();
  mocks.streamTaskEvents.mockImplementation((params) => stream.generator(params));
  mocks.getConversation.mockResolvedValue(rowOf(id));
  mocks.findLiveChatTask.mockResolvedValue({ id: `t-${id}`, conversation_id: id });
  mocks.readConversationChat.mockResolvedValue({ messages: [userMessage], tree: null });
  await act(async () => { await loadConversation(id); });
  await act(async () => {
    stream.push({ type: "done", message_id: `a-${id}`, message: "Done." } as SseFrame);
    stream.close();
  });
}

const SUGGESTION = "Run the tests again";
const send = (id: string) => sendChatMessage({ runtimeKey: id, text: "lagi", userName: "A", errorText: "x" });

function backend(ids: string[], extra: Record<string, unknown> = {}) {
  const handlers: Record<string, unknown> = { "GET /api/ui-settings": { suggest_next_message: true } };
  for (const id of ids) {
    handlers[`GET /api/conversations/${id}/mode`] = { mode: "manual", last_mode: "manual", modes: ["manual", "plan", "auto"] };
    handlers[`GET /api/conversations/${id}/model`] = { model: null, available: [] };
    handlers[`POST /api/conversations/${id}/next-prompt`] = { suggestion: SUGGESTION };
  }
  return stubBackend({ ...handlers, ...extra });
}

const composer = (id: string, props: Partial<React.ComponentProps<typeof ChatComposer>> = {}) => (
  <ChatComposer attachments={[]} prefill={null} onSend={onSend} modelConversationId={id} modeConversationId={id} runtimeKey={id} suggestFor={id} {...props} />
);
const onSend = vi.fn(async () => true);
beforeEach(() => onSend.mockClear());

const shellOf = (container: HTMLElement) => container.querySelector<HTMLElement>(".composer-shell")!;
const ghost = (container: HTMLElement) => container.querySelector<HTMLElement>("[data-suggestion-text]");
const asked = (calls: { key: string }[]) => calls.filter((call) => call.key.endsWith("/next-prompt"));
const typeText = (editor: HTMLElement, text: string) => {
  editor.textContent = text;
  fireEvent.input(editor);
};

/** Composer terbuka dengan saran tampil. */
async function openWithSuggestion(id: string) {
  const calls = backend([id]);
  await finishTurn(id);
  const view = renderWithApp(composer(id));
  const editor = await screen.findByRole("textbox");
  fireEvent.click(view.container.querySelector("[data-composer-strip-placeholder]")!);
  await waitFor(() => expect(ghost(view.container)?.textContent).toBe(SUGGESTION));
  return { calls, editor, ...view };
}

describe("saran pesan di composer (38.2r)", () => {
  it("meminta sekali dengan id jawaban terakhir; teks redup, lencana Tab, dan teks pembaca layar", async () => {
    const { calls, editor, container } = await openWithSuggestion("s1");
    expect(asked(calls)).toEqual([{ key: "POST /api/conversations/s1/next-prompt", body: { message_id: "a-s1" } }]);
    expect(screen.getByRole("button", { name: "Use suggestion" }).textContent).toBe("Tab");
    const described = editor.getAttribute("aria-describedby");
    expect(described && document.getElementById(described)?.textContent).toBe(`Suggestion: ${SUGGESTION}. Press Tab to use it.`);
    expect(editor.getAttribute("data-placeholder") ?? "").toBe("");
    expect(container.querySelector("[data-composer-strip-placeholder]")?.textContent).toBe("");
  });

  it("Tab memasukkan saran ke kolom tanpa mengirim", async () => {
    const { editor, container } = await openWithSuggestion("s2");
    expect(fireEvent.keyDown(editor, { key: "Tab" })).toBe(false);
    expect(editor.textContent).toBe(SUGGESTION);
    expect(ghost(container)).toBeNull();
    expect(onSend).not.toHaveBeenCalled();
  });

  it("panah kanan dan klik lencana juga memasukkan saran", async () => {
    const { editor } = await openWithSuggestion("s3");
    fireEvent.keyDown(editor, { key: "ArrowRight" });
    expect(editor.textContent).toBe(SUGGESTION);
    typeText(editor, "");
    fireEvent.click(await screen.findByRole("button", { name: "Use suggestion" }));
    expect(editor.textContent).toBe(SUGGESTION);
    expect(onSend).not.toHaveBeenCalled();
  });

  it("Shift+Tab dan ketikan IME tidak menerima saran", async () => {
    const { editor } = await openWithSuggestion("s4");
    expect(fireEvent.keyDown(editor, { key: "Tab", shiftKey: true })).toBe(true);
    fireEvent.keyDown(editor, { key: "Tab", isComposing: true });
    fireEvent.keyDown(editor, { key: "ArrowRight", keyCode: 229 });
    expect(editor.textContent).toBe("");
  });

  it("mengetik menyembunyikan saran, mengosongkan menampilkannya lagi tanpa permintaan baru", async () => {
    const { calls, editor, container } = await openWithSuggestion("s5");
    typeText(editor, "a");
    expect(ghost(container)).toBeNull();
    typeText(editor, "");
    expect(ghost(container)?.textContent).toBe(SUGGESTION);
    expect(asked(calls)).toHaveLength(1);
  });

  it("Esc membuang saran sampai jawaban berikutnya dan Tab kembali normal, juga setelah dipasang ulang", async () => {
    const { editor, container, unmount } = await openWithSuggestion("s6");
    fireEvent.keyDown(editor, { key: "Escape" });
    await waitFor(() => expect(ghost(container)).toBeNull());
    expect(fireEvent.keyDown(editor, { key: "Tab" })).toBe(true);
    expect(editor.textContent).toBe("");
    unmount();
  });

  it("hasil basi dibuang: pesan baru terkirim sebelum jawaban datang", async () => {
    let answer: (value: unknown) => void = () => undefined;
    backend(["s7"], { "POST /api/conversations/s7/next-prompt": () => new Promise((resolve) => { answer = resolve; }) });
    await finishTurn("s7");
    const { container } = renderWithApp(composer("s7"));
    await screen.findByRole("textbox");
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url).endsWith("/next-prompt"))).toBe(true));
    const stream = controlledStream();
    mocks.streamChat.mockImplementation((params) => stream.generator(params));
    await act(async () => { void send("s7"); });
    await act(async () => { answer({ suggestion: SUGGESTION }); });
    expect(ghost(container)).toBeNull();
    await act(async () => { stream.close(); });
  });

  it("giliran yang dikirim lewat composer juga mendapat saran (jalur kirim)", async () => {
    const calls = backend(["s8"]);
    mocks.getConversation.mockResolvedValue(rowOf("s8"));
    mocks.findLiveChatTask.mockResolvedValue(null);
    mocks.readConversationChat.mockResolvedValue({ messages: [userMessage, answerOf("s8")], tree: null });
    await act(async () => { await loadConversation("s8"); });
    const stream = controlledStream();
    mocks.streamChat.mockImplementation((params) => stream.generator(params));
    const { container } = renderWithApp(composer("s8"));
    await screen.findByRole("textbox");
    await act(async () => { void send("s8"); });
    await act(async () => {
      stream.push({ type: "done", message_id: "b-s8", message: "Done." } as SseFrame);
      stream.close();
    });
    await waitFor(() => expect(ghost(container)?.textContent).toBe(SUGGESTION));
    expect(asked(calls)).toEqual([{ key: "POST /api/conversations/s8/next-prompt", body: { message_id: "b-s8" } }]);
  });

  it("membuka chat lama tidak meminta apa pun", async () => {
    const calls = backend(["s9"]);
    mocks.getConversation.mockResolvedValue(rowOf("s9"));
    mocks.findLiveChatTask.mockResolvedValue(null);
    mocks.readConversationChat.mockResolvedValue({ messages: [userMessage, answerOf("s9")], tree: null });
    await act(async () => { await loadConversation("s9"); });
    renderWithApp(composer("s9"));
    await screen.findByRole("textbox");
    await waitFor(() => expect(calls.some((call) => call.key === "GET /api/conversations/s9/mode")).toBe(true));
    expect(asked(calls)).toHaveLength(0);
  });

  it("sakelar mati: tidak ada permintaan sama sekali", async () => {
    const calls = backend(["s10"], { "GET /api/ui-settings": { suggest_next_message: false } });
    await finishTurn("s10");
    const { container } = renderWithApp(composer("s10"));
    await screen.findByRole("textbox");
    await waitFor(() => expect(calls.some((call) => call.key === "GET /api/ui-settings")).toBe(true));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(asked(calls)).toHaveLength(0);
    expect(ghost(container)).toBeNull();
  });

  it("setelan gagal terbaca (web remote): tetap meminta, jawaban null tidak menampilkan apa pun", async () => {
    const calls = backend(["s18"], {
      "GET /api/ui-settings": () => new Response("{}", { status: 403 }),
      "POST /api/conversations/s18/next-prompt": { suggestion: null },
    });
    await finishTurn("s18");
    const { container } = renderWithApp(composer("s18"));
    await screen.findByRole("textbox");
    await waitFor(() => expect(asked(calls)).toHaveLength(1));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(ghost(container)).toBeNull();
    expect(screen.queryByRole("button", { name: "Use suggestion" })).toBeNull();
  });

  it("chat tidak terlihat: permintaan menunggu sampai dokumen terlihat", async () => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    const calls = backend(["s11"]);
    await finishTurn("s11");
    renderWithApp(composer("s11"));
    await screen.findByRole("textbox");
    await waitFor(() => expect(calls.some((call) => call.key === "GET /api/conversations/s11/mode")).toBe(true));
    expect(asked(calls)).toHaveLength(0);
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    fireEvent(document, new Event("visibilitychange"));
    await waitFor(() => expect(asked(calls)).toHaveLength(1));
  });

  it("tanpa suggestFor (antrean, pertanyaan, incognito, side chat): tidak meminta", async () => {
    const calls = backend(["s12"]);
    await finishTurn("s12");
    renderWithApp(composer("s12", { suggestFor: null }));
    await screen.findByRole("textbox");
    await waitFor(() => expect(calls.some((call) => call.key === "GET /api/conversations/s12/mode")).toBe(true));
    expect(asked(calls)).toHaveLength(0);
  });

  it("agen bekerja atau ada lampiran: saran tidak tampil", async () => {
    backend(["s13"]);
    await finishTurn("s13");
    const { container, unmount } = renderWithApp(composer("s13", { streaming: true }));
    await screen.findByRole("textbox");
    expect(ghost(container)).toBeNull();
    unmount();
    const second = renderWithApp(composer("s13", { attachments: [{ id: "f", name: "a.txt", status: "ready" } as never] }));
    await screen.findByRole("textbox");
    expect(ghost(second.container)).toBeNull();
  });

  it("terlipat: saran satu baris di strip, tombol mode hanya ikon; klik kolom membuka tanpa menerima", async () => {
    backend(["s14"]);
    await finishTurn("s14");
    const { container } = renderWithApp(composer("s14"));
    const editor = await screen.findByRole("textbox");
    const strip = () => container.querySelector<HTMLElement>("[data-composer-strip-placeholder]")!;
    await waitFor(() => expect(ghost(strip())?.textContent).toBe(SUGGESTION));
    expect(shellOf(container).dataset.composerState).toBe("collapsed");
    const mode = await screen.findByRole("button", { name: "Work mode: Manual" });
    expect(mode.textContent).toBe("");
    expect(mode.getAttribute("title")).toBe("Work mode: Manual");
    fireEvent.click(ghost(strip())!);
    expect(shellOf(container).dataset.composerState).toBe("open");
    expect(editor.textContent).toBe("");
    expect(ghost(container)?.textContent).toBe(SUGGESTION);
    expect(screen.getByRole("button", { name: "Work mode: Manual" }).textContent).toBe("Manual");
  });

  it("terlipat tanpa saran: tombol mode tetap hanya ikon", async () => {
    backend(["s15"]);
    const { container } = renderWithApp(composer("s15", { suggestFor: null }));
    await screen.findByRole("textbox");
    expect(shellOf(container).dataset.composerState).toBe("collapsed");
    expect((await screen.findByRole("button", { name: "Work mode: Manual" })).textContent).toBe("");
  });

  it("terlipat: Tab membuka composer dan memasukkan saran utuh", async () => {
    backend(["s16"]);
    await finishTurn("s16");
    const { container } = renderWithApp(composer("s16"));
    const editor = await screen.findByRole("textbox");
    await waitFor(() => expect(ghost(container)).not.toBeNull());
    fireEvent.keyDown(editor, { key: "Tab" });
    expect(shellOf(container).dataset.composerState).toBe("open");
    expect(editor.textContent).toBe(SUGGESTION);
    expect(onSend).not.toHaveBeenCalled();
  });

  it("layar sentuh: lencana menjadi tombol Use", async () => {
    coarsePointer = true;
    const { editor } = await openWithSuggestion("s17");
    const use = screen.getByRole("button", { name: "Use suggestion" });
    expect(use.textContent).toBe("Use");
    fireEvent.click(use);
    expect(editor.textContent).toBe(SUGGESTION);
  });

  it("dua panel: saran per percakapan; Tab di satu panel tidak menyentuh yang lain", async () => {
    backend(["p1", "p2"], { "POST /api/conversations/p2/next-prompt": { suggestion: "Write the summary" } });
    await finishTurn("p1");
    await finishTurn("p2");
    renderWithApp(<><div data-testid="left">{composer("p1")}</div><div data-testid="right">{composer("p2")}</div></>);
    const left = await screen.findByTestId("left");
    const right = screen.getByTestId("right");
    await waitFor(() => expect(ghost(left)?.textContent).toBe(SUGGESTION));
    await waitFor(() => expect(ghost(right)?.textContent).toBe("Write the summary"));
    fireEvent.keyDown(within(left).getByRole("textbox"), { key: "Tab" });
    expect(within(left).getByRole("textbox").textContent).toBe(SUGGESTION);
    expect(within(right).getByRole("textbox").textContent).toBe("");
    expect(ghost(right)?.textContent).toBe("Write the summary");
  });
});
