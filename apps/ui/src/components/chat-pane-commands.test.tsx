// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatPaneContent } from "@/components/chat-pane-content";
import { draftRuntimeKey, getConversationRuntime } from "@/lib/chat-store";
import { renderWithApp, stubBackend } from "@/test/render";

// 38.2b2: tiap langkah kirim di pane (mode, model, tugas, pesan) melaporkan gagal dengan benar.
const notifyError = vi.hoisted(() => vi.fn());
vi.mock("@/lib/notify", async (original) => ({ ...(await original<typeof import("@/lib/notify")>()), notify: { error: notifyError, undo: vi.fn() } }));

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
Element.prototype.scrollIntoView ??= () => undefined;
Element.prototype.scrollTo ??= () => undefined;
Object.defineProperty(window, "matchMedia", { configurable: true, value: (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }) });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  notifyError.mockReset();
});

const models = [{ id: "gemini-flash", provider_id: "gemini", label: "gemini-flash" }];

async function setup(tabId: string, conversationId: string | undefined, routes: Record<string, unknown> = {}) {
  const row = { id: conversationId, title: "T", archived: false, pinned: false, updated_at: "2026-12-20T00:00:00Z", created_at: "2026-12-20T00:00:00Z" };
  const calls = stubBackend({
    "GET /api/conversations": { conversations: conversationId ? [row] : [] },
    "GET /api/models": { selectable: models },
    "GET /api/work-mode/settings": { last_mode: "manual", modes: ["manual", "plan", "auto"] },
    ...(conversationId && {
      [`GET /api/conversations/${conversationId}`]: { conversation: row },
      [`GET /api/conversations/${conversationId}/messages`]: { messages: [] },
      [`GET /api/conversations/${conversationId}/active-path`]: { messages: [] },
      [`GET /api/conversations/${conversationId}/mode`]: { mode: "manual", last_mode: "manual", modes: ["manual", "plan", "auto"] },
      [`GET /api/conversations/${conversationId}/model`]: { model: null, available: models },
    }),
    ...routes,
  });
  renderWithApp(
    <ChatPaneContent
      groupId="g1"
      tab={{ id: tabId, kind: "chat", title: "T", conversationId, isPinned: false, color: null, status: "idle" }}
      isActive
      visiblePanes={1}
      isFilled={false}
      railOpen={false}
      onToggleRail={() => undefined}
      onOpenRail={() => undefined}
    />,
  );
  const editor = () => screen.getByRole("textbox");
  await screen.findByRole("textbox");
  const submit = (text: string) => {
    const box = editor();
    box.focus();
    box.textContent = text;
    window.getSelection()!.selectAllChildren(box);
    window.getSelection()!.collapseToEnd();
    fireEvent.input(box);
    fireEvent.keyDown(box, { key: "Enter" });
  };
  const written = () => calls.filter((call) => !call.key.startsWith("GET ")).map((call) => call.key);
  // Chip menggambar nama saja; `data-composer-chip-name` cukup untuk memastikan isi kembali.
  const shown = () => editor().textContent ?? "";
  return { calls, submit, written, shown, runtime: () => getConversationRuntime(conversationId ?? draftRuntimeKey(tabId)) };
}

const applied = (names: string) => `Already applied: ${names}. Your message was not sent.`;
// Satu toast per kegagalan: sebab (beserta kodenya) dulu, lalu yang sudah diterapkan. Pemuatan awal tiruan bisa memunculkan toast lain.
const failures = () => notifyError.mock.calls.filter(([text]) => /could not|not found|not available|applied|not sent/i.test(String(text)));
const one = (text: string) => [[text, expect.objectContaining({ code: "" })]];

describe("New chat: setelan disimpan sebagai pilihan tertunda", () => {
  it("mode dan model tanpa teks tidak membuat percakapan", async () => {
    const view = await setup("n1", undefined);
    view.submit("/plan /model gemini-flash ");
    await waitFor(() => expect(view.runtime()).toMatchObject({ pendingMode: "plan", pendingModel: "gemini-flash" }));
    expect(view.written()).toEqual([]);
    // Pemuatan awal di tiruan bisa memunculkan toast lain; yang dilarang hanya galat setelan.
    expect(notifyError.mock.calls.flat().filter((text) => /mode|model|applied/i.test(String(text)))).toEqual([]);
  });

  it("model tidak dikenal: pesan tidak terkirim, isi kembali", async () => {
    const view = await setup("n2", undefined);
    view.submit("/plan /model nope hello");
    await waitFor(() => expect(failures()).toEqual([[`That model is not available. Type /model to see the list. ${applied("Plan mode")}`]]));
    expect(view.written()).toEqual([]);
    expect(view.shown()).toContain("hello");
  });

  it("pesan gagal: draf, chip, dan pilihan tertunda kembali; yang diterapkan disebut", async () => {
    const view = await setup("n3", undefined, { "PUT /api/work-mode/settings": {} });
    view.submit("/plan /model gemini-flash look around");
    await waitFor(() => expect(notifyError).toHaveBeenCalledWith("Your message was not sent. Already applied: Plan mode, model gemini-flash."));
    await waitFor(() => expect(view.shown()).toContain("look around"));
    expect(view.runtime()).toMatchObject({ pendingMode: "plan", pendingModel: "gemini-flash", messages: [] });
  });

  it("mode gagal disimpan: pesan tidak terkirim dengan mode lain", async () => {
    const view = await setup("n4", undefined);
    view.submit("/plan look around");
    await waitFor(() => expect(notifyError).toHaveBeenCalledWith("Could not change the mode. Your message was not sent."));
    await waitFor(() => expect(view.shown()).toContain("look around"));
    expect(view.written()).toEqual(["PUT /api/work-mode/settings"]);
    expect(view.runtime()).toMatchObject({ pendingMode: "plan", messages: [] });
  });
});

describe("chat tersimpan: langkah gagal menghentikan urutan", () => {
  const sent = (view: { written: () => string[] }) => view.written().filter((key) => key === "POST /api/chat/stream");

  it("mode gagal: model dan pesan tidak jalan", async () => {
    const view = await setup("s1", "c-mode");
    view.submit("/plan /model gemini-flash hello");
    await waitFor(() => expect(notifyError).toHaveBeenCalledWith("Could not change the mode.", expect.anything()));
    await waitFor(() => expect(view.shown()).toContain("hello"));
    expect(view.written()).toEqual(["PUT /api/conversations/c-mode/mode"]);
  });

  it("model gagal: pesan tidak jalan, mode disebut", async () => {
    const view = await setup("s2", "c-model", { "PUT /api/conversations/c-model/mode": { mode: "plan" } });
    view.submit("/plan /model gemini-flash hello");
    await waitFor(() => expect(view.shown()).toContain("hello"));
    expect(failures()).toEqual(one(`Could not change the model (not_found). ${applied("Plan mode")}`));
    expect(sent(view)).toEqual([]);
  });

  it("goal gagal sesudah mode dan model: satu toast menyebut sebab dan keduanya", async () => {
    const view = await setup("s3", "c-both", { "PUT /api/conversations/c-both/mode": { mode: "plan" }, "PUT /api/conversations/c-both/model": { model: "gemini-flash", cache_reset: true } });
    view.submit("/plan /model gemini-flash /goal ship");
    await waitFor(() => expect(view.shown()).toContain("ship"));
    expect(failures()).toEqual(one(`Not found (not_found). ${applied("Plan mode, model gemini-flash")}`));
  });

  it("tidak ada yang diterapkan: toast hanya berisi sebab, seperti sebelumnya", async () => {
    const view = await setup("s4", "c-none");
    view.submit("/model gemini-flash hello");
    await waitFor(() => expect(view.shown()).toContain("hello"));
    expect(failures()).toEqual([["Could not change the model.", { cause: expect.anything() }]]);
  });

  it.each([
    ["learn", "/plan /learn D:/docs", "c-learn"],
    ["compact", "/plan /compact ", "c-compact"],
    ["goal", "/plan /goal ship", "c-goal"],
  ])("%s gagal: isi kembali dan mode disebut", async (_, text, id) => {
    const view = await setup(`s-${id}`, id, { [`PUT /api/conversations/${id}/mode`]: { mode: "plan" } });
    view.submit(text);
    await waitFor(() => expect(failures()).toEqual(one(expect.stringContaining(applied("Plan mode")))));
  });
});
