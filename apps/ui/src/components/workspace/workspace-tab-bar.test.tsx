// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AppSidebar } from "@/components/app-sidebar";
import { WorkspaceTabBar, WorkspaceTabViewport } from "@/components/workspace";
import {
  WORKSPACE_LAYOUT_STORAGE_KEY,
  createDefaultWorkspaceLayout,
  getActiveTab,
  getWorkspaceLayout,
  openTab,
  resetWorkspaceStore,
  setTabStatus,
  setWorkspaceTabStatus,
} from "@/lib/workspace";
import { routeTree } from "@/routeTree.gen";
import { stubBackend } from "@/test/render";

beforeAll(() => {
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
      matches: false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  resetWorkspaceStore(createDefaultWorkspaceLayout());
  window.localStorage.clear();
});

async function renderAppAt(url: string, backend: Parameters<typeof stubBackend>[0] = {}) {
  stubBackend(backend);
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [url] }) });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const rendered = render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, ...rendered };
}

describe("WorkspaceTabBar (Fase 33.2)", () => {
  it("merender bilah 36 px, pil 26 px, 7 jenis ikon, titik warna semantik, dan indikator status", () => {
    let model = createDefaultWorkspaceLayout({
      initialTab: { id: "t-chat", kind: "chat", title: "General chat", color: "blue", status: "working" },
    });
    model = openTab(model, { id: "t-bot", kind: "bot-chat", title: "Planner", color: "purple", status: "waiting" });
    model = openTab(model, { id: "t-side", kind: "side-chat", title: "Side check", color: "green", status: "unread" });
    model = openTab(model, { id: "t-term", kind: "terminal", title: "PowerShell", shellId: "pwsh", status: "done" });
    model = openTab(model, { id: "t-web", kind: "browser", title: "Docs", url: "https://example.com" });
    model = openTab(model, { id: "t-file", kind: "file-preview", title: "README.md", filePath: "README.md", color: "yellow" });
    model = openTab(model, { id: "t-cfg", kind: "bot-settings", title: "Bot settings", botId: "b1", color: "red" });
    resetWorkspaceStore(model);

    const { container } = render(<WorkspaceTabBar />);
    const bar = container.querySelector<HTMLElement>("[data-workspace-tab-bar]")!;
    expect(bar.className).toContain("h-12");
    expect(bar.className).toContain("bg-background");
    expect(bar.className).not.toContain("border-b");

    const strip = container.querySelector<HTMLElement>("[data-workspace-tab-strip]")!;
    expect(strip.className).toContain("overflow-x-auto");

    const pills = container.querySelectorAll<HTMLElement>("[data-tab-id]");
    expect(pills).toHaveLength(7);
    for (const pill of pills) {
      expect(pill.className).toContain("h-8");
      expect(pill.className).toContain("max-w-40");
      expect(pill.querySelector("svg")).toBeTruthy();
    }

    expect(container.querySelector('span[data-tab-color="blue"]')?.className).toContain("bg-status-info");
    expect(container.querySelector('span[data-tab-color="red"]')?.className).toContain("bg-destructive");
    expect(container.querySelector('[data-tab-id="t-chat"]')?.getAttribute("data-tab-color")).toBe("blue");
    expect(container.querySelector('[data-tab-id="t-term"]')?.getAttribute("data-tab-color")).toBe("none");
    expect(container.querySelector('[data-tab-id="t-chat"] [role="tab"]')?.hasAttribute("title")).toBe(false);
    const icon = (status: string) => container.querySelector(`[data-tab-status="${status}"]`);
    expect(icon("working")?.className).toContain("status-icon--working");
    expect(icon("waiting")?.getAttribute("aria-label")).toBe("Has a question for you");
    expect(icon("unread")?.getAttribute("aria-label")).toBe("Unread");
    expect(icon("done")?.getAttribute("data-status")).toBe("unread");
    act(() => setWorkspaceTabStatus("g0", "t-web", "approval"));
    expect(icon("approval")?.getAttribute("aria-label")).toBe("Needs your approval");
    expect(screen.getByRole("button", { name: "New tab" }).className).toContain("size-8");
  });

  it("merender PinnedHomeTabSlot di kiri tanpa tombol tutup dan kebal terhadap auxclick tengah", () => {
    let model = createDefaultWorkspaceLayout({
      initialTab: { id: "home", kind: "bot-chat", title: "Home", isPinnedHome: true },
    });
    model = openTab(model, { id: "pinned", kind: "chat", title: "Pinned notes", isPinned: true });
    model = openTab(model, { id: "normal", kind: "chat", title: "Scratch" });
    resetWorkspaceStore(model);

    const { container } = render(<WorkspaceTabBar />);
    const homeSlot = container.querySelector<HTMLElement>("[data-pinned-home-slot]")!;
    expect(homeSlot).toBeTruthy();
    expect(homeSlot.className).toContain("border-r");
    expect(homeSlot.className).toContain("border-border-strong");

    const homePill = homeSlot.querySelector<HTMLElement>('[data-tab-id="home"]')!;
    expect(homePill).toBeTruthy();
    expect(within(homePill).queryByRole("button", { name: "Close tab" })).toBeNull();

    const pinnedPill = container.querySelector<HTMLElement>('[data-tab-id="pinned"]')!;
    expect(within(pinnedPill).queryByRole("button", { name: "Close tab" })).toBeNull();

    fireEvent(homePill, new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 1 }));
    fireEvent(pinnedPill, new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 1 }));
    expect(getWorkspaceLayout().groups.g0!.tabs.map((t) => t.id)).toEqual(["home", "pinned", "normal"]);
  });

  it("membuka tab lewat menu + (dan fallback onNewTab khusus), mengaktifkan tab, dan menutup lewat × atau auxclick dengan fallback MRU", async () => {
    resetWorkspaceStore(
      createDefaultWorkspaceLayout({ initialTab: { id: "t1", kind: "chat", title: "First" } }),
    );
    render(<WorkspaceTabBar />);

    fireEvent.click(screen.getByRole("button", { name: "New tab" }));
    fireEvent.click(await screen.findByRole("option", { name: "New general chat" }));
    fireEvent.click(screen.getByRole("button", { name: "New tab" }));
    fireEvent.click(await screen.findByRole("option", { name: "New general chat" }));

    const afterOpen = getWorkspaceLayout().groups.g0!;
    expect(afterOpen.tabs).toHaveLength(3);
    const [t1, t2, t3] = afterOpen.tabs;
    expect(afterOpen.activeTabId).toBe(t3!.id);

    // Aktifkan t1 lalu t3 agar urutan MRU = [t2, t1, t3].
    fireEvent.click(screen.getByRole("tab", { name: "First" }));
    expect(getActiveTab(getWorkspaceLayout())?.id).toBe(t1!.id);

    const t3Pill = document.querySelector<HTMLElement>(`[data-tab-id="${t3!.id}"]`)!;
    fireEvent.click(within(t3Pill).getByRole("tab"));
    expect(getActiveTab(getWorkspaceLayout())?.id).toBe(t3!.id);

    // Tutup t3 lewat tombol × -> fokus jatuh ke t1 (MRU terbaru), bukan t2.
    fireEvent.click(within(t3Pill).getByRole("button", { name: "Close tab" }));
    expect(getActiveTab(getWorkspaceLayout())?.id).toBe(t1!.id);
    expect(getWorkspaceLayout().groups.g0!.tabs.map((t) => t.id)).toEqual([t1!.id, t2!.id]);

    // Tutup t2 lewat klik tengah (auxclick button 1).
    const t2Pill = document.querySelector<HTMLElement>(`[data-tab-id="${t2!.id}"]`)!;
    fireEvent(t2Pill, new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 1 }));
    expect(getWorkspaceLayout().groups.g0!.tabs.map((t) => t.id)).toEqual([t1!.id]);
  });

  it("tetap mendukung prop onNewTab kustom saat diberikan oleh pemanggil", () => {
    const calls: string[] = [];
    render(<WorkspaceTabBar onNewTab={() => calls.push("clicked")} />);
    fireEvent.click(screen.getByRole("button", { name: "New tab" }));
    expect(calls).toEqual(["clicked"]);
    expect(document.querySelector("[data-new-tab-menu]")).toBeNull();
  });

  it("mengurutkan ulang tab via drag-and-drop sambil menjaga isPinnedHome tetap di slot kiri", () => {
    let model = createDefaultWorkspaceLayout({
      initialTab: { id: "home", kind: "bot-chat", title: "Home", isPinnedHome: true },
    });
    model = openTab(model, { id: "a", kind: "chat", title: "Alpha" });
    model = openTab(model, { id: "b", kind: "chat", title: "Beta" });
    model = openTab(model, { id: "c", kind: "chat", title: "Gamma" });
    resetWorkspaceStore(model);

    const { container } = render(<WorkspaceTabBar />);
    const pillA = container.querySelector<HTMLElement>('[data-tab-id="a"]')!;
    const pillC = container.querySelector<HTMLElement>('[data-tab-id="c"]')!;

    fireEvent.dragStart(pillA);
    fireEvent.dragOver(pillC);
    expect(pillC.getAttribute("data-drop-position")).toBe("after");
    expect(pillC.querySelector('[data-drop-marker="after"]')).toBeTruthy();

    fireEvent.drop(pillC);
    fireEvent.dragEnd(pillA);

    expect(getWorkspaceLayout().groups.g0!.tabs.map((t) => t.id)).toEqual(["home", "b", "c", "a"]);
  });

  it("Ctrl+Tab / Ctrl+Shift+Tab memutar MRU lalu commit saat keyup Control; Ctrl+W menutup tab non-pinned di /chat", async () => {
    let model = createDefaultWorkspaceLayout({
      initialTab: { id: "t1", kind: "chat", title: "Tab one" },
    });
    model = openTab(model, { id: "t2", kind: "terminal", title: "Shell", shellId: "pwsh" });
    model = openTab(model, { id: "t3", kind: "browser", title: "Browser", url: "https://example.com" });
    model = setTabStatus(model, "g0", "t1", "unread");
    window.localStorage.setItem(WORKSPACE_LAYOUT_STORAGE_KEY, JSON.stringify(model));

    vi.stubEnv("VITE_CONVERSATION_TREE", "false");
    await renderAppAt("/chat", {
      "GET /api/conversations/latest": { conversation: null },
    });

    await screen.findByRole("tab", { name: "Tab one" }, { timeout: 15_000 });
    expect(getActiveTab(getWorkspaceLayout())?.id).toBe("t3");

    // Ctrl+Tab -> mundur ke MRU sebelumnya (t2), recentTabIds belum di-commit sebelum keyup Control.
    fireEvent.keyDown(window, { key: "Tab", ctrlKey: true });
    expect(getActiveTab(getWorkspaceLayout())?.id).toBe("t2");
    expect(getWorkspaceLayout().groups.g0!.recentTabIds).toEqual(["t1", "t2", "t3"]);

    // Ctrl+Shift+Tab -> kembali ke t3.
    fireEvent.keyDown(window, { key: "Tab", ctrlKey: true, shiftKey: true });
    expect(getActiveTab(getWorkspaceLayout())?.id).toBe("t3");

    // Ctrl+Tab dua kali -> t1, lalu lepas Control -> commit t1 ke ujung MRU.
    fireEvent.keyDown(window, { key: "Tab", ctrlKey: true });
    fireEvent.keyDown(window, { key: "Tab", ctrlKey: true });
    expect(getActiveTab(getWorkspaceLayout())?.id).toBe("t1");
    fireEvent.keyUp(window, { key: "Control" });
    expect(getWorkspaceLayout().groups.g0!.recentTabIds.at(-1)).toBe("t1");

    // Ctrl+W menutup tab aktif non-pinned (t1) dan memanggil preventDefault.
    const closeEvent = new KeyboardEvent("keydown", { key: "w", ctrlKey: true, cancelable: true, bubbles: true });
    window.dispatchEvent(closeEvent);
    expect(closeEvent.defaultPrevented).toBe(true);
    await waitFor(() => expect(getWorkspaceLayout().groups.g0!.tabs.map((t) => t.id)).toEqual(["t2", "t3"]));
  }, 30_000);

  it("Ctrl+W tidak menutup tab isPinned atau isPinnedHome di /chat", async () => {
    let model = createDefaultWorkspaceLayout({
      initialTab: { id: "home", kind: "bot-chat", title: "Home", isPinnedHome: true },
    });
    model = openTab(model, { id: "pin1", kind: "chat", title: "Pinned", isPinned: true });
    window.localStorage.setItem(WORKSPACE_LAYOUT_STORAGE_KEY, JSON.stringify(model));

    vi.stubEnv("VITE_CONVERSATION_TREE", "false");
    await renderAppAt("/chat", {
      "GET /api/conversations/latest": { conversation: null },
    });
    await screen.findByRole("tab", { name: "Pinned" }, { timeout: 15_000 });

    const closeEvent = new KeyboardEvent("keydown", { key: "w", ctrlKey: true, cancelable: true, bubbles: true });
    window.dispatchEvent(closeEvent);
    expect(closeEvent.defaultPrevented).toBe(true);
    expect(getWorkspaceLayout().groups.g0!.tabs.map((t) => t.id)).toEqual(["home", "pin1"]);
  }, 30_000);

  it("AppSidebar New chat membuka tab baru dan SidebarRecents melakukan dedupe conversationId (O-4)", async () => {
    const now = "2026-12-13T00:00:00Z";
    const convA = {
      id: "conv-a",
      title: "Alpha discussion",
      archived: false,
      pinned: false,
      unread: false,
      ai_status: "idle",
      ai_status_at: now,
      running_summary: null,
      summary_upto: null,
      last_message_at: now,
      created_at: now,
      updated_at: now,
    };
    const convB = { ...convA, id: "conv-b", title: "Beta discussion" };
    stubBackend({
      "GET /api/conversations": { conversations: [convA, convB] },
      "GET /api/conversations/conv-a": { conversation: convA },
      "GET /api/conversations/conv-a/messages": { messages: [] },
      "GET /api/conversations/conv-b": { conversation: convB },
      "GET /api/conversations/conv-b/messages": { messages: [] },
    });

    const router = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: ["/chat"] }),
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );

    const alphaRow = await screen.findByText("Alpha discussion", undefined, { timeout: 15_000 });
    fireEvent.click(alphaRow);
    const betaRow = await screen.findByText("Beta discussion");
    fireEvent.click(betaRow);
    // Klik Alpha lagi -> fokus kembali ke tab conv-a tanpa menduplikasi tab.
    fireEvent.click(alphaRow);

    const tabsAfterClicks = getWorkspaceLayout().groups.g0!.tabs;
    expect(tabsAfterClicks.filter((t) => t.conversationId === "conv-a")).toHaveLength(1);
    expect(tabsAfterClicks.filter((t) => t.conversationId === "conv-b")).toHaveLength(1);
    expect(getActiveTab(getWorkspaceLayout())?.conversationId).toBe("conv-a");

    // Klik New chat di sidebar -> membuka tab baru kosong.
    const countBefore = getWorkspaceLayout().groups.g0!.tabs.length;
    fireEvent.click(screen.getByRole("button", { name: "New chat" }));
    expect(getWorkspaceLayout().groups.g0!.tabs).toHaveLength(countBefore + 1);
    expect(getActiveTab(getWorkspaceLayout())?.conversationId).toBeUndefined();
    void AppSidebar;
  }, 30_000);

  it("rute non-tab (/inbox, /knowledge, /tasks, /settings, /side-chat-window) tidak menampilkan WorkspaceTabBar aktif", async () => {
    for (const path of ["/inbox", "/knowledge?tab=memory", "/tasks?tab=scheduled", "/side-chat-window"]) {
      await renderAppAt(path);
      await waitFor(() => expect(document.querySelector("main, [data-side-chat-window], h1")).toBeTruthy(), {
        timeout: 15_000,
      });
      expect(document.querySelector("[data-workspace-tab-bar]")).toBeNull();
      cleanup();
    }

    await renderAppAt("/settings?section=models");
    const settings = await waitFor(() => {
      const el = document.querySelector("[data-settings-page]");
      expect(el).toBeTruthy();
      return el!;
    }, { timeout: 15_000 });
    expect(settings.querySelector("[data-workspace-tab-bar]")).toBeNull();
    const visibleBars = [...document.querySelectorAll("[data-workspace-tab-bar]")].filter(
      (el) => !el.closest('[inert][aria-hidden="true"]'),
    );
    expect(visibleBars).toEqual([]);
  }, 30_000);

  it("state kosong & restore dormant terminal/browser menampilkan permukaan aman berbahasa Inggris", () => {
    const onNewTab = () => undefined;
    const onWakeTab = () => undefined;
    const { rerender } = render(
      <WorkspaceTabViewport tab={null} onNewTab={onNewTab} onWakeTab={onWakeTab} />,
    );
    expect(screen.getByText("No tabs open")).toBeTruthy();
    expect(screen.getByRole("button", { name: "New tab" })).toBeTruthy();

    rerender(
      <WorkspaceTabViewport
        tab={{
          id: "term-1",
          kind: "terminal",
          title: "PowerShell",
          shellId: "pwsh",
          isPinned: false,
          color: null,
          status: "idle",
          dormant: true,
        }}
        onNewTab={onNewTab}
        onWakeTab={onWakeTab}
      />,
    );
    expect(screen.getByText("Session ended · Click to start PowerShell")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Start PowerShell" })).toBeTruthy();

    rerender(
      <WorkspaceTabViewport
        tab={{
          id: "web-1",
          kind: "browser",
          title: "Docs",
          url: "https://example.com/docs",
          isPinned: false,
          color: null,
          status: "idle",
          dormant: true,
        }}
        onNewTab={onNewTab}
        onWakeTab={onWakeTab}
      />,
    );
    expect(screen.getByText("https://example.com/docs")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Click to load" })).toBeTruthy();
  });

  it("merender slot actions di kanan WorkspaceTabBar di luar [role=tablist]", () => {
    resetWorkspaceStore(
      createDefaultWorkspaceLayout({ initialTab: { id: "t1", kind: "chat", title: "First" } }),
    );
    const { container, rerender } = render(
      <WorkspaceTabBar actions={<button type="button" aria-label="Custom action">⋯</button>} />,
    );
    const tablist = container.querySelector('[role="tablist"]')!;
    const actionsSlot = container.querySelector<HTMLElement>("[data-workspace-tab-actions]")!;
    expect(actionsSlot).toBeTruthy();
    expect(tablist.contains(actionsSlot)).toBe(false);
    expect(within(actionsSlot).getByRole("button", { name: "Custom action" })).toBeTruthy();

    rerender(<WorkspaceTabBar />);
    expect(container.querySelector("[data-workspace-tab-actions]")).toBeNull();
  });

  it("[data-workspace-tab-strip] tanpa flex-1 agar tombol + menempel di kanan tab terakhir diikuti [data-workspace-tab-spacer] flex-1", () => {
    resetWorkspaceStore(
      createDefaultWorkspaceLayout({ initialTab: { id: "t1", kind: "chat", title: "First" } }),
    );
    const { container, rerender } = render(<WorkspaceTabBar />);
    const strip = container.querySelector<HTMLElement>("[data-workspace-tab-strip]")!;
    const newTabBtn = container.querySelector<HTMLElement>('[aria-label="New tab"]')!;
    const spacer = container.querySelector<HTMLElement>("[data-workspace-tab-spacer]")!;

    expect(strip.className.split(/\s+/)).not.toContain("flex-1");
    expect(newTabBtn.nextElementSibling).toBe(spacer);
    expect(spacer.className.split(/\s+/)).toContain("flex-1");
    expect(spacer.className.split(/\s+/)).toContain("h-full");
    expect(spacer.hasAttribute("data-no-drag")).toBe(false);

    rerender(<WorkspaceTabBar onNewTab={() => {}} />);
    const newTabCustom = container.querySelector<HTMLElement>('[aria-label="New tab"]')!;
    const spacerCustom = container.querySelector<HTMLElement>("[data-workspace-tab-spacer]")!;
    expect(newTabCustom.nextElementSibling).toBe(spacerCustom);
    expect(spacerCustom.className.split(/\s+/)).toContain("flex-1");
  });

  it("/chat dengan percakapan aktif merender actions di WorkspaceTabBar tanpa header.app-toolbar", async () => {
    const now = "2026-12-13T00:00:00Z";
    const conv = {
      id: "c-tab",
      title: "Tab bar actions",
      archived: false,
      pinned: false,
      unread: false,
      ai_status: "idle",
      ai_status_at: now,
      running_summary: null,
      summary_upto: null,
      last_message_at: now,
      created_at: now,
      updated_at: now,
    };
    const msg = {
      id: "m1",
      conversation_id: "c-tab",
      role: "user",
      content: "Hello",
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
      created_at: now,
    };
    vi.stubEnv("VITE_CONVERSATION_TREE", "false");
    await renderAppAt("/chat?c=c-tab", {
      "GET /api/conversations/c-tab": { conversation: conv },
      "GET /api/conversations/c-tab/messages": { messages: [msg] },
    });
    await screen.findByText("Hello", undefined, { timeout: 15_000 });
    expect(document.querySelector("header.app-toolbar")).toBeNull();
    const tabBar = document.querySelector<HTMLElement>("[data-workspace-tab-bar]")!;
    expect(tabBar.querySelector("[data-activity-header]")).toBeNull();
    expect(tabBar.querySelector("[data-mode-badge]")).toBeNull();
    expect(tabBar.textContent).not.toContain("Waiting for you");
    const barActions = await waitFor(() => {
      const el = document.querySelector<HTMLElement>("[data-workspace-tab-bar] [data-workspace-tab-actions]");
      expect(el).not.toBeNull();
      return el!;
    });
    expect(within(barActions).getByRole("button", { name: "Chat actions" })).toBeTruthy();
    expect(barActions.querySelector("[data-rail-toggle]")).toBeTruthy();
  }, 30_000);
});
