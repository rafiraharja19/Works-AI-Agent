// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OVERLAY_SELECTOR } from "@/components/browser-tab-pane";
import { ChatMessageItem } from "@/components/chat-message-item";
import { ChatPaneContent, focusActiveComposer } from "@/components/chat-pane-content";
import { failureText } from "@/lib/activity/label";
import {
  addChatAttachment,
  draftRuntimeKey,
  getConversationRuntime,
  setChatDraft,
  setRuntimePendingMode,
  setRuntimePendingModel,
  type ChatMessage,
} from "@/lib/chat-store";
import { describeCode } from "@/lib/describe-error";
import {
  applyPreset,
  createDefaultWorkspaceLayout,
  getWorkspaceLayout,
  openTab,
  resetWorkspaceStore,
  splitGroup,
} from "@/lib/workspace";
import { routeTree } from "@/routeTree.gen";
import { renderWithApp, stubBackend } from "@/test/render";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
Element.prototype.scrollIntoView ??= () => undefined;
Element.prototype.scrollTo ??= () => undefined;
Object.defineProperty(window, "matchMedia", {
  configurable: true,
  value: (query: string) => ({
    matches: query.includes("900"),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }),
});

function makeConv(id: string, title: string) {
  const now = "2026-12-20T00:00:00Z";
  return { id, title, archived: false, pinned: false, updated_at: now, created_at: now };
}

function makeMessageRow(id: string, conversationId: string, role: "user" | "assistant", content: string, parentId: string | null = null) {
  return {
    id,
    conversation_id: conversationId,
    parent_id: parentId,
    role,
    content,
    artifacts: null,
    attachments: null,
    images: null,
    image_url: null,
    model: null,
    response_protocol_version: 1,
    route: null,
    segments: null,
    sources: null,
    stages: null,
    web_sources: null,
    created_at: "2026-12-20T00:00:00Z",
  };
}

function renderChatRoute() {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ["/chat"] }),
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("34.17e tahap 3–4: chat penuh per pane, O-B cermin, O-A pesan UI, fokus & OVERLAY_SELECTOR", () => {
  it("WorkspaceSplitView 2, 3, dan 4 pane merender ChatComposer di tiap pane tanpa WorkspaceInactiveChatPane", async () => {
    stubBackend({
      "GET /api/conversations": { conversations: [] },
      "GET /api/work-mode/settings": { last_mode: "manual", modes: ["manual", "plan", "auto"] },
      "GET /api/models": { selectable: [] },
    });

    // 2 pane (2x1)
    let model = applyPreset(
      createDefaultWorkspaceLayout({ initialTab: { id: "t0", kind: "chat", title: "Pane 0" } }),
      "2x1",
    );
    model = openTab(model, { id: "t1", kind: "chat", title: "Pane 1" }, { groupId: "g1" });
    resetWorkspaceStore(model);
    const view2 = renderChatRoute();
    await waitFor(() => expect(document.querySelectorAll("[data-pane-group]")).toHaveLength(2), { timeout: 15_000 });
    await waitFor(() => expect(document.querySelectorAll("[data-chat-composer]")).toHaveLength(2));
    expect(document.querySelector("[data-inactive-chat-pane]")).toBeNull();
    expect(screen.queryByText(/Read-only preview/i)).toBeNull();
    expect(screen.queryByText(/Click pane to focus/i)).toBeNull();
    view2.unmount();

    // 3 pane (2x1 + split vertical g1)
    model = applyPreset(
      createDefaultWorkspaceLayout({ initialTab: { id: "t0", kind: "chat", title: "Pane 0" } }),
      "2x1",
    );
    model = openTab(model, { id: "t1", kind: "chat", title: "Pane 1" }, { groupId: "g1" });
    model = splitGroup(model, "g1", "vertical", { initialTab: { id: "t2", kind: "chat", title: "Pane 2" } });
    resetWorkspaceStore(model);
    const view3 = renderChatRoute();
    await waitFor(() => expect(document.querySelectorAll("[data-pane-group]")).toHaveLength(3), { timeout: 15_000 });
    await waitFor(() => expect(document.querySelectorAll("[data-chat-composer]")).toHaveLength(3));
    expect(document.querySelector("[data-inactive-chat-pane]")).toBeNull();
    view3.unmount();

    // 4 pane (2x2)
    model = applyPreset(
      createDefaultWorkspaceLayout({ initialTab: { id: "t0", kind: "chat", title: "Pane 0" } }),
      "2x2",
    );
    model = openTab(model, { id: "t1", kind: "chat", title: "Pane 1" }, { groupId: "g1" });
    model = openTab(model, { id: "t2", kind: "chat", title: "Pane 2" }, { groupId: "g2" });
    model = openTab(model, { id: "t3", kind: "chat", title: "Pane 3" }, { groupId: "g3" });
    resetWorkspaceStore(model);
    const view4 = renderChatRoute();
    await waitFor(() => expect(document.querySelectorAll("[data-pane-group]")).toHaveLength(4), { timeout: 15_000 });
    await waitFor(() => expect(document.querySelectorAll("[data-chat-composer]")).toHaveLength(4));
    expect(document.querySelector("[data-inactive-chat-pane]")).toBeNull();
    view4.unmount();
  }, 30_000);

  it("fokus dan hotkey `/` selalu menuju [data-composer-input] di pane aktif (data-pane-group)", async () => {
    stubBackend({
      "GET /api/conversations": { conversations: [] },
      "GET /api/work-mode/settings": { last_mode: "manual", modes: ["manual", "plan", "auto"] },
      "GET /api/models": { selectable: [] },
    });
    let model = applyPreset(
      createDefaultWorkspaceLayout({ initialTab: { id: "t0", kind: "chat", title: "Pane 0" } }),
      "2x1",
    );
    model = openTab(model, { id: "t1", kind: "chat", title: "Pane 1" }, { groupId: "g1" });
    resetWorkspaceStore(model);
    renderChatRoute();

    await waitFor(() => expect(document.querySelectorAll("[data-pane-group] [data-composer-input]")).toHaveLength(2), { timeout: 15_000 });

    const pane0 = document.querySelector<HTMLElement>('[data-pane-group="g0"]')!;
    const pane1 = document.querySelector<HTMLElement>('[data-pane-group="g1"]')!;
    const input0 = pane0.querySelector<HTMLElement>("[data-composer-input]")!;
    const input1 = pane1.querySelector<HTMLElement>("[data-composer-input]")!;

    // Aktifkan g1 lalu tekan `/`: fokus harus masuk ke composer g1.
    fireEvent.click(pane1);
    await waitFor(() => expect(getWorkspaceLayout().activeGroupId).toBe("g1"));
    (document.activeElement as HTMLElement | null)?.blur?.();
    fireEvent.keyDown(window, { key: "/" });
    expect(document.activeElement).toBe(input1);

    // Aktifkan g0 lalu panggil focusActiveComposer("g0"): fokus masuk ke composer g0.
    fireEvent.click(pane0);
    await waitFor(() => expect(getWorkspaceLayout().activeGroupId).toBe("g0"));
    (document.activeElement as HTMLElement | null)?.blur?.();
    focusActiveComposer("g0");
    expect(document.activeElement).toBe(input0);
  }, 30_000);

  it("O-B: percakapan sama di dua pane merender transkrip yang sama dan berbagi draft/lampiran runtime", async () => {
    const conv = makeConv("conv-ob", "Shared Thread");
    stubBackend({
      "GET /api/conversations": { conversations: [conv] },
      "GET /api/conversations/conv-ob": { conversation: conv },
      "GET /api/conversations/conv-ob/active-path": {
        messages: [{ id: "m1" }, { id: "m2" }],
      },
      "GET /api/conversations/conv-ob/messages": {
        messages: [
          makeMessageRow("m1", "conv-ob", "user", "Hello shared world", null),
          makeMessageRow("m2", "conv-ob", "assistant", "Shared assistant answer", "m1"),
        ],
      },
      "GET /api/conversations/conv-ob/mode": { mode: "manual", last_mode: "manual", modes: ["manual", "plan", "auto"] },
      "GET /api/conversations/conv-ob/model": { model: null, available: [] },
    });

    let model = applyPreset(
      createDefaultWorkspaceLayout({ initialTab: { id: "t0", kind: "chat", conversationId: "conv-ob", title: "Shared Thread" } }),
      "2x1",
    );
    model = openTab(model, { id: "t1", kind: "chat", conversationId: "conv-ob", title: "Shared Thread" }, { groupId: "g1" });
    resetWorkspaceStore(model);
    renderChatRoute();

    await waitFor(() => {
      const matches = screen.getAllByText("Shared assistant answer");
      expect(matches).toHaveLength(2);
    }, { timeout: 15_000 });

    const pane0 = document.querySelector<HTMLElement>('[data-pane-group="g0"]')!;
    const pane1 = document.querySelector<HTMLElement>('[data-pane-group="g1"]')!;
    expect(within(pane0).getByText("Hello shared world")).toBeTruthy();
    expect(within(pane1).getByText("Hello shared world")).toBeTruthy();

    act(() => {
      setChatDraft("Mirrored draft", "conv-ob");
      addChatAttachment({ file: new File(["x"], "shared.txt", { type: "text/plain" }), url: null, name: "shared.txt" }, "conv-ob");
    });
    expect(getConversationRuntime("conv-ob").draft).toBe("Mirrored draft");
    await waitFor(() => {
      expect(within(pane0).getByText("shared.txt")).toBeTruthy();
      expect(within(pane1).getByText("shared.txt")).toBeTruthy();
    });
  }, 30_000);

  it("state composer antar pane berbeda (draft, model, mode) tidak bocor dan popover slash cocok OVERLAY_SELECTOR", async () => {
    stubBackend({
      "GET /api/conversations": { conversations: [] },
      "GET /api/work-mode/settings": { last_mode: "manual", modes: ["manual", "plan", "auto"] },
      "GET /api/models": {
        selectable: [
          { id: "gemini-2.5-flash", provider_id: "gemini", label: "gemini-2.5-flash" },
          { id: "gemini-2.5-pro", provider_id: "gemini", label: "gemini-2.5-pro" },
        ],
      },
    });
    let model = applyPreset(
      createDefaultWorkspaceLayout({ initialTab: { id: "t-a", kind: "chat", title: "New chat" } }),
      "2x1",
    );
    model = openTab(model, { id: "t-b", kind: "chat", title: "New chat" }, { groupId: "g1" });
    resetWorkspaceStore(model);
    renderChatRoute();

    await waitFor(() => expect(document.querySelectorAll("[data-pane-group] [data-composer-input]")).toHaveLength(2), { timeout: 15_000 });

    act(() => {
      setRuntimePendingModel(draftRuntimeKey("t-a"), "gemini-2.5-flash");
      setRuntimePendingMode(draftRuntimeKey("t-a"), "plan");
      setRuntimePendingModel(draftRuntimeKey("t-b"), "gemini-2.5-pro");
      setRuntimePendingMode(draftRuntimeKey("t-b"), "manual");
    });

    const pane0 = document.querySelector<HTMLElement>('[data-pane-group="g0"]')!;
    const pane1 = document.querySelector<HTMLElement>('[data-pane-group="g1"]')!;
    await waitFor(() => {
      expect(within(pane0).getByLabelText("Model: gemini-2.5-flash")).toBeTruthy();
      expect(within(pane0).getByLabelText("Work mode: Plan")).toBeTruthy();
      expect(within(pane1).getByLabelText("Model: gemini-2.5-pro")).toBeTruthy();
      expect(within(pane1).getByLabelText("Work mode: Manual")).toBeTruthy();
    });

    // Buka menu slash (`/`) di composer pane 0 -> harus terdeteksi OVERLAY_SELECTOR agar WebContentsView tersembunyi.
    const editor0 = pane0.querySelector<HTMLElement>("[data-composer-input]")!;
    fireEvent.input(editor0, { target: { textContent: "/" } });
    await waitFor(() => {
      expect(document.querySelector(OVERLAY_SELECTOR)).not.toBeNull();
    });
  }, 30_000);

  it("O-A: menampilkan pesan bahasa Inggris yang jelas saat backend menolak tulis dengan main_chat_busy_folder", () => {
    expect(failureText({ error_code: "main_chat_busy_folder" })).toBe("Folder is in use by another chat");
    expect(describeCode("main_chat_busy_folder").title).toBe("Folder is in use");
    expect(describeCode("main_chat_busy_folder").hint).toContain("Another chat is working in this folder");

    const botMessage: ChatMessage = {
      id: "m-busy",
      role: "bot",
      text: "I could not write the file right now.",
      createdAt: Date.now(),
      streamStatus: "final",
      toolActivity: [
        {
          id: "call-1",
          name: "write_file",
          kind: "write",
          summary: "Write notes.txt",
          target: "notes.txt",
          status: "error",
          error_code: "main_chat_busy_folder",
        },
      ],
    };

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <ChatMessageItem
          message={botMessage}
          pending={false}
          onRetry={async () => true}
          onSend={() => undefined}
          onOpenPanel={() => undefined}
          onRespondToAction={async () => ({ ok: true })}
        />
      </QueryClientProvider>,
    );

    const notice = document.querySelector("[data-chat-busy-folder]");
    expect(notice).not.toBeNull();
    expect(notice?.textContent).toContain("Another chat is currently working in this folder");
    expect(screen.getByText("Folder is in use by another chat")).toBeTruthy();
  });

  it("export ChatPaneContent terpasang tanpa error", () => {
    expect(typeof ChatPaneContent).toBe("function");
  });
});

describe("37.3: dialog percaya folder sebelum giliran pertama", () => {
  it("percakapan mesin CLI tanpa pesan sudah menampilkan dialog dan baris pemberitahuan", async () => {
    stubBackend({
      "GET /api/conversations/c1": { conversation: makeConv("c1", "Toko") },
      "GET /api/conversations/c1/messages": { messages: [] },
      "GET /api/conversations/c1/active-path": { messages: [] },
      "GET /api/conversations/c1/engine": { engine: "claude", model: null },
      "GET /api/conversations/c1/work-folder": { work_folder: "D:\\Projects\\toko" },
      "GET /api/conversations/c1/project-trust": {
        folder: "D:\\Projects\\toko", status: "untrusted", trustable: true, sha256: "aaa",
        findings: [".claude/settings.json: hook SessionStart"], items: [], env: [], files: [], instructions: [],
      },
      "GET /api/models": { selectable: [] },
    });
    renderWithApp(
      <ChatPaneContent
        groupId="g1"
        tab={{ id: "t1", kind: "chat", title: "Toko", conversationId: "c1", isPinned: false, color: null, status: "idle" }}
        isActive
        visiblePanes={1}
        isFilled={false}
        railOpen={false}
        onToggleRail={() => undefined}
        onOpenRail={() => undefined}
      />,
    );
    const dialog = await screen.findByRole("dialog", { name: "Trust this folder?" });
    expect(document.querySelector("[data-chat-landing]")).not.toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Not now" }));
    expect(await screen.findByRole("button", { name: "Review folder" })).not.toBeNull();
  });
});
