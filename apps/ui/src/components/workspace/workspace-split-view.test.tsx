// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useContext } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AppSidebar } from "@/components/app-sidebar";
import { loadConversation, startNewConversation } from "@/lib/chat-store";
import {
  WorkspaceResizer,
  WorkspaceSplitView,
  WorkspaceTabBar,
} from "@/components/workspace";
import { AppShellProvider, SIDEBAR_RAIL_KEY, SIDEBAR_WIDTH_KEY, useAppShell } from "@/lib/app-shell";
import {
  MAX_WORKSPACE_PANES,
  WORKSPACE_BUILT_IN_PRESETS,
  WORKSPACE_LAYOUT_STORAGE_KEY,
  applyPreset,
  collectLeafGroupIds,
  countVisiblePanes,
  createDefaultWorkspaceLayout,
  getActiveTab,
  getWorkspaceLayout,
  openTab,
  resetWorkspaceStore,
} from "@/lib/workspace";
import { SplitPanesContext } from "@/lib/workspace/split-panes";
import { routeTree } from "@/routeTree.gen";
import { renderWithApp, stubBackend } from "@/test/render";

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
      matches: query.includes("900"),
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

function ShellSidebarProbe() {
  const { mode } = useAppShell();
  return <span data-testid="shell-mode">{mode}</span>;
}

function fireDragWithCoords(el: Element, type: "dragover" | "drop", clientX: number, clientY: number) {
  fireEvent(
    el,
    new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX,
      clientY,
    }),
  );
}

async function openTabContextMenu(tabEl: Element) {
  fireEvent.contextMenu(tabEl);
  return waitFor(() => {
    const menu = document.querySelector<HTMLElement>('[role="menu"][data-state="open"]');
    expect(menu).toBeTruthy();
    return menu!;
  });
}

async function openSubMenu(trigger: HTMLElement) {
  fireEvent.keyDown(trigger, { key: "ArrowRight" });
  return waitFor(() => {
    const menus = document.querySelectorAll<HTMLElement>('[role="menu"][data-state="open"]');
    expect(menus.length).toBeGreaterThanOrEqual(2);
    return menus[menus.length - 1]!;
  });
}

describe("WorkspaceSplitView, WorkspaceResizer & WorkspaceTabContextMenu (Fase 33.3)", () => {
  it("merender split edge-to-edge 48 px bg-background, clearance hanya di kanan atas, resizer 1 px, dan Fill lewat klik kanan tab", async () => {
    let model = applyPreset(
      createDefaultWorkspaceLayout({ initialTab: { id: "t0", kind: "chat", title: "Pane 0" } }),
      "2x2",
    );
    model = openTab(model, { id: "t1", kind: "terminal", shellId: "pwsh", title: "Shell 1" }, { groupId: "g1" });
    model = openTab(model, { id: "t2", kind: "browser", url: "https://example.com", title: "Web 2" }, { groupId: "g2" });
    model = openTab(model, { id: "t3", kind: "file-preview", filePath: "README.md", title: "README.md" }, { groupId: "g3" });
    resetWorkspaceStore(model);

    const { container } = renderWithApp(
      <AppShellProvider>
        <div className="flex h-full flex-col">
          <WorkspaceSplitView
            renderActivePaneBody={({ groupId }) => (
              <div data-testid={`active-body-${groupId}`}>Active {groupId}</div>
            )}
          />
        </div>
      </AppShellProvider>,
      "/chat",
    );

    await waitFor(() => {
      expect(container.querySelectorAll("[data-workspace-pane]")).toHaveLength(4);
    });
    expect(container.querySelector("[data-workspace-preset-bar]")).toBeNull();
    expect(container.querySelector("[data-workspace-layout-trigger]")).toBeNull();

    // Geometri 48 px, bg-background, dan placement edge-to-edge 2x2
    const bar0 = container.querySelector<HTMLElement>('[data-workspace-pane="g0"] [data-workspace-tab-bar]')!;
    const bar1 = container.querySelector<HTMLElement>('[data-workspace-pane="g1"] [data-workspace-tab-bar]')!;
    const bar2 = container.querySelector<HTMLElement>('[data-workspace-pane="g2"] [data-workspace-tab-bar]')!;
    const bar3 = container.querySelector<HTMLElement>('[data-workspace-pane="g3"] [data-workspace-tab-bar]')!;
    for (const bar of [bar0, bar1, bar2, bar3]) {
      expect(bar.className).toContain("h-12");
      expect(bar.className).toContain("bg-background");
    }
    expect(bar0.className).toContain("workspace-top-drag");
    expect(bar0.className).not.toContain("workspace-titlebar-clearance");
    expect(bar1.className).toContain("workspace-top-drag");
    expect(bar1.className).toContain("workspace-titlebar-clearance");
    expect(bar2.className).not.toContain("workspace-top-drag");
    expect(bar3.className).not.toContain("workspace-top-drag");

    // Resizer edge-to-edge 1 px (2 kolom horizontal w-px + 1 baris vertikal h-px)
    const resizers = [...container.querySelectorAll<HTMLElement>("[data-workspace-resizer]")];
    expect(resizers).toHaveLength(3);
    expect(resizers.filter((r) => r.className.includes("w-px"))).toHaveLength(2);
    expect(resizers.filter((r) => r.className.includes("h-px"))).toHaveLength(1);

    // Fill pane g2 via ⤢ -> mewarisi top-drag & titlebar clearance sementara
    fireEvent.keyDown(container.querySelector<HTMLButtonElement>('[data-pane-menu="g2"]')!, { key: "Enter" });
    fireEvent.click(await waitFor(() => {
      const item = document.querySelector<HTMLElement>('[data-pane-fill-toggle="g2"]');
      expect(item).not.toBeNull();
      return item!;
    }));
    expect(getWorkspaceLayout().filledGroupId).toBe("g2");
    expect(container.querySelectorAll("[data-workspace-pane]")).toHaveLength(1);
    const filledBar = container.querySelector<HTMLElement>('[data-workspace-pane="g2"] [data-workspace-tab-bar]')!;
    expect(filledBar.className).toContain("workspace-top-drag");
    expect(filledBar.className).toContain("workspace-titlebar-clearance");

    // Restore split layout lewat klik kanan tab -> Layout Presets -> Restore split layout
    const ctxMenu = await openTabContextMenu(container.querySelector('[data-tab-id="t2"]')!);
    const layoutMenu = await openSubMenu(within(ctxMenu).getByText("Layout presets").closest('[role="menuitem"]')!);
    fireEvent.click(layoutMenu.querySelector<HTMLElement>("[data-workspace-exit-fill]")!);
    await waitFor(() => {
      expect(getWorkspaceLayout().filledGroupId).toBeNull();
      expect(container.querySelectorAll("[data-workspace-pane]")).toHaveLength(4);
    });

    // Uji klik kanan Layout Presets -> 1 menjaga tab tersembunyi g2 & g3
    const ctxMenu2 = await openTabContextMenu(container.querySelector('[data-tab-id="t0"]')!);
    const layoutMenu2 = await openSubMenu(within(ctxMenu2).getByText("Layout presets").closest('[role="menuitem"]')!);
    fireEvent.click(layoutMenu2.querySelector<HTMLElement>('[data-workspace-preset="1"]')!);
    await waitFor(() => {
      expect(countVisiblePanes(getWorkspaceLayout())).toBe(1);
    });
    expect(getWorkspaceLayout().groups.g2?.tabs.map((t) => t.id)).toEqual(["t2"]);
    expect(getWorkspaceLayout().groups.g3?.tabs.map((t) => t.id)).toEqual(["t3"]);
  });

  it("semua pane chat (2/3/4 pane) merender konten penuh tanpa WorkspaceInactiveChatPane dan klik pane mengaktifkannya", async () => {
    let model = applyPreset(
      createDefaultWorkspaceLayout({ initialTab: { id: "t0", kind: "chat", conversationId: "conv-a", title: "Thread A" } }),
      "2x1",
    );
    model = openTab(model, { id: "t1", kind: "chat", title: "Thread B" }, { groupId: "g1" });
    resetWorkspaceStore(model);

    const { container } = renderWithApp(
      <WorkspaceSplitView
        renderPaneBody={({ groupId, isActive }) => (
          <div data-testid={`chat-body-${groupId}`} data-is-active={String(isActive)}>
            Chat {groupId}
          </div>
        )}
      />,
      "/chat",
    );

    expect(await screen.findByTestId("chat-body-g0")).toBeTruthy();
    expect(screen.getByTestId("chat-body-g1")).toBeTruthy();
    expect(container.querySelector("[data-inactive-chat-pane]")).toBeNull();
    expect(screen.queryByText(/Read-only preview/i)).toBeNull();
    expect(screen.queryByText(/Click pane to focus/i)).toBeNull();
    expect(container.querySelector('[data-pane-group="g0"]')).toBeTruthy();
    expect(container.querySelector('[data-pane-group="g1"]')).toBeTruthy();

    fireEvent.click(screen.getByTestId("chat-body-g0"));
    expect(getWorkspaceLayout().activeGroupId).toBe("g0");
    expect(screen.getByTestId("chat-body-g0").getAttribute("data-is-active")).toBe("true");
    expect(screen.getByTestId("chat-body-g1").getAttribute("data-is-active")).toBe("false");
  });

  it("WorkspaceResizer mendukung pointer drag (dengan batas 190 px), keyboard Arrow, dan double-click reset", () => {
    const onResizeSplit = vi.fn();
    const onResizeDivider = vi.fn();

    const { container } = render(
      <div style={{ width: 1000, height: 600 }} data-testid="split-parent">
        <WorkspaceResizer
          direction="horizontal"
          path={[]}
          dividerIndex={0}
          ratios={[0.5, 0.5]}
          onResizeSplit={onResizeSplit}
          onResizeDivider={onResizeDivider}
        />
      </div>,
    );

    const parent = screen.getByTestId("split-parent");
    parent.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 1001, height: 600, right: 1001, bottom: 600, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;

    const resizer = container.querySelector<HTMLElement>("[data-workspace-resizer='vertical']")!;
    expect(resizer.getAttribute("role")).toBe("separator");
    expect(resizer.getAttribute("aria-orientation")).toBe("vertical");

    // Keyboard ArrowRight / ArrowLeft
    fireEvent.keyDown(resizer, { key: "ArrowRight" });
    expect(onResizeDivider).toHaveBeenCalledWith([], 0, 0.05);
    fireEvent.keyDown(resizer, { key: "ArrowLeft" });
    expect(onResizeDivider).toHaveBeenCalledWith([], 0, -0.05);

    // Pointer drag + batas min 190 px dari 1000 px (= 0.19)
    fireEvent.pointerDown(resizer, { pointerId: 1, clientX: 500, clientY: 100 });
    fireEvent.pointerMove(window, { clientX: 100, clientY: 100 });
    fireEvent.pointerUp(window, { clientX: 100, clientY: 100 });

    const lastCall = onResizeSplit.mock.calls.at(-1);
    expect(lastCall?.[0]).toEqual([]);
    expect(lastCall?.[1][0]).toBeGreaterThanOrEqual(0.1899);
    expect(lastCall?.[1][0]).toBeLessThanOrEqual(0.2);

    // Double click menyamakan proporsi
    fireEvent.doubleClick(resizer);
    expect(onResizeSplit.mock.calls.at(-1)).toEqual([[], [0.5, 0.5]]);
  });

  it("mendukung pindah tab antar pane, drag-to-split tepi dengan batas 4 pane (O-4), dan drag-swap ⋮⋮", async () => {
    let model = applyPreset(
      createDefaultWorkspaceLayout({ initialTab: { id: "t0", kind: "chat", title: "Zero" } }),
      "2x1",
    );
    model = openTab(model, { id: "t0b", kind: "terminal", shellId: "pwsh", title: "Term B" }, { groupId: "g0" });
    model = openTab(model, { id: "t1", kind: "browser", url: "https://example.com", title: "Browser 1" }, { groupId: "g1" });
    resetWorkspaceStore(model);

    const { container } = renderWithApp(
      <WorkspaceSplitView
        renderActivePaneBody={({ groupId }) => <div>Active {groupId}</div>}
      />,
      "/chat",
    );

    await waitFor(() => {
      expect(container.querySelector('[data-tab-id="t0b"]')).toBeTruthy();
    });
    // 1. Pindah tab t0b dari g0 ke strip tab g1
    const pill0b = container.querySelector<HTMLElement>('[data-tab-id="t0b"]')!;
    const stripG1 = container.querySelector<HTMLElement>('[data-workspace-pane="g1"] [data-workspace-tab-strip]')!;
    fireEvent.dragStart(pill0b);
    fireEvent.dragOver(stripG1);
    fireEvent.drop(stripG1);
    fireEvent.dragEnd(pill0b);
    expect(getWorkspaceLayout().groups.g1?.tabs.map((t) => t.id)).toEqual(["t1", "t0b"]);
    expect(getWorkspaceLayout().groups.g0?.tabs.map((t) => t.id)).toEqual(["t0"]);

    // 2. Swap pane g0 dan g1 lewat handle ⋮⋮
    const swapHandle = container.querySelector<HTMLElement>('[data-pane-swap-handle="g0"]')!;
    const paneG1 = container.querySelector<HTMLElement>('[data-workspace-pane="g1"]')!;
    fireEvent.dragStart(swapHandle);
    fireEvent.dragOver(paneG1);
    expect(paneG1.getAttribute("data-pane-swap-target")).toBe("true");
    fireEvent.drop(paneG1);
    fireEvent.dragEnd(swapHandle);
    expect(collectLeafGroupIds(getWorkspaceLayout().root)).toEqual(["g1", "g0"]);

    // 3. Drag-to-split tepi kanan pane g1 (menjadi 3 pane) lalu bawah (4 pane) lalu tertahan di 4 pane
    const paneG1After = container.querySelector<HTMLElement>('[data-workspace-pane="g1"]')!;
    paneG1After.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 400, height: 400, right: 400, bottom: 400, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;

    const pillT0b = container.querySelector<HTMLElement>('[data-tab-id="t0b"]')!;
    fireEvent.dragStart(pillT0b);
    fireDragWithCoords(paneG1After, "dragover", 385, 200);
    expect(paneG1After.querySelector('[data-split-drop-zone="right"]')).toBeTruthy();
    fireDragWithCoords(paneG1After, "drop", 385, 200);
    fireEvent.dragEnd(pillT0b);
    expect(countVisiblePanes(getWorkspaceLayout())).toBe(3);

    // Tambah tab ke g1 lalu split ke-4
    resetWorkspaceStore(
      openTab(
        openTab(getWorkspaceLayout(), { id: "t-split-4", kind: "chat", title: "Split 4" }, { groupId: "g1" }),
        { id: "t-split-5", kind: "chat", title: "Split 5" },
        { groupId: "g1" },
      ),
    );
    const pill4 = await waitFor(() => {
      const el = container.querySelector<HTMLElement>('[data-tab-id="t-split-4"]');
      expect(el).toBeTruthy();
      return el!;
    });
    const paneG1Third = container.querySelector<HTMLElement>('[data-workspace-pane="g1"]')!;
    paneG1Third.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 400, height: 400, right: 400, bottom: 400, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    fireEvent.dragStart(pill4);
    fireDragWithCoords(paneG1Third, "dragover", 200, 385);
    expect(paneG1Third.querySelector('[data-split-drop-zone="bottom"]')).toBeTruthy();
    fireDragWithCoords(paneG1Third, "drop", 200, 385);
    fireEvent.dragEnd(pill4);
    expect(countVisiblePanes(getWorkspaceLayout())).toBe(MAX_WORKSPACE_PANES);

    // Percobaan split ke-5: overlay tidak muncul & jumlah pane tertahan di 4
    const paneG1Fourth = await waitFor(() => {
      const el = container.querySelector<HTMLElement>('[data-workspace-pane="g1"]');
      expect(el).toBeTruthy();
      return el!;
    });
    paneG1Fourth.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 400, height: 400, right: 400, bottom: 400, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    const pill5 = container.querySelector<HTMLElement>('[data-tab-id="t-split-5"]')!;
    fireEvent.dragStart(pill5);
    fireDragWithCoords(paneG1Fourth, "dragover", 15, 200);
    expect(paneG1Fourth.querySelector("[data-split-drop-zone]")).toBeNull();
    fireDragWithCoords(paneG1Fourth, "drop", 15, 200);
    fireEvent.dragEnd(pill5);
    expect(countVisiblePanes(getWorkspaceLayout())).toBe(MAX_WORKSPACE_PANES);
  });

  it("klik kanan tab: Move Tab to Split, auto-rail 4x1, expand 2x1 & Reset memulihkan lebar sidebar 245 px", async () => {
    window.localStorage.setItem(SIDEBAR_WIDTH_KEY, "320");
    resetWorkspaceStore(
      createDefaultWorkspaceLayout({ initialTab: { id: "t0", kind: "chat", title: "Main" } }),
    );
    stubBackend({ "GET /api/conversations": { conversations: [] } });

    const { container } = renderWithApp(
      <AppShellProvider>
        <div className="flex h-full">
          <AppSidebar pending={0} showSettings overlayOpen={false} onOverlayClose={() => undefined} />
          <div className="flex flex-1 flex-col">
            <ShellSidebarProbe />
            <WorkspaceSplitView
              renderActivePaneBody={({ groupId }) => <div>Active {groupId}</div>}
            />
          </div>
        </div>
      </AppShellProvider>,
      "/chat",
    );

    const aside = await screen.findByRole("navigation", { name: "Main" }).then((n) => n.closest("aside")!);
    expect(aside.style.width).toBe("320px");

    // 1. Klik kanan tab t0 -> Move Tab to Split -> Right membelah ke 2 pane (meski hanya 1 tab di g0)
    const menu1 = await openTabContextMenu(container.querySelector('[data-tab-id="t0"]')!);
    const splitSub = await openSubMenu(menu1.querySelector<HTMLElement>("[data-tab-ctx-move-split]")!);
    fireEvent.click(splitSub.querySelector<HTMLElement>('[data-tab-ctx-split="right"]')!);
    await waitFor(() => {
      expect(countVisiblePanes(getWorkspaceLayout())).toBe(2);
      expect(getWorkspaceLayout().groups.g1?.tabs.map((t) => t.id)).toEqual(["t0"]);
    });

    // 2. Klik kanan tab t0 -> Layout Presets -> 4x1 => auto-rail aktif
    const menu2 = await openTabContextMenu(container.querySelector('[data-tab-id="t0"]')!);
    const layoutSub2 = await openSubMenu(menu2.querySelector<HTMLElement>("[data-tab-ctx-layout]")!);
    fireEvent.click(layoutSub2.querySelector<HTMLElement>('[data-workspace-preset="4x1"]')!);
    await waitFor(() => {
      expect(getWorkspaceLayout().preset).toBe("4x1");
      expect(screen.getByTestId("shell-mode").textContent).toBe("rail");
    });
    expect(window.localStorage.getItem(SIDEBAR_RAIL_KEY)).toBe("1");

    // 3. Klik kanan strip kosong g0 -> Layout Presets -> 2x1 => sidebar mengembang kembali
    const menu3 = await openTabContextMenu(container.querySelector('[data-workspace-pane="g0"] [data-workspace-tab-strip]')!);
    const layoutSub3 = await openSubMenu(menu3.querySelector<HTMLElement>("[data-tab-ctx-layout]")!);
    fireEvent.click(layoutSub3.querySelector<HTMLElement>('[data-workspace-preset="2x1"]')!);
    await waitFor(() => {
      expect(screen.getByTestId("shell-mode").textContent).toBe("expanded");
    });
    expect(window.localStorage.getItem(SIDEBAR_RAIL_KEY)).toBe("0");
    expect(aside.style.width).toBe("320px");

    // 4. Klik kanan -> Layout Presets -> Reset proportions => lebar sidebar kembali ke 245 px
    const menu4 = await openTabContextMenu(container.querySelector('[data-tab-id="t0"]')!);
    const layoutSub4 = await openSubMenu(menu4.querySelector<HTMLElement>("[data-tab-ctx-layout]")!);
    fireEvent.click(layoutSub4.querySelector<HTMLElement>("[data-workspace-reset]")!);
    await waitFor(() => {
      expect(window.localStorage.getItem(SIDEBAR_WIDTH_KEY)).toBe("245");
      expect(aside.style.width).toBe("245px");
    });
  });

  it("/chat pada mode 1 pane memakai tab bar 48 px bg-background tanpa WorkspacePresetBar maupun WorkspaceLayoutTrigger", async () => {
    vi.stubEnv("VITE_CONVERSATION_TREE", "false");
    stubBackend({ "GET /api/conversations/latest": { conversation: null } });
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

    const bar = await waitFor(
      () => {
        const el = document.querySelector<HTMLElement>("[data-workspace-tab-bar]");
        expect(el).toBeTruthy();
        return el!;
      },
      { timeout: 15_000 },
    );
    expect(bar.className).toContain("h-12");
    expect(bar.className).toContain("bg-background");
    expect(document.querySelector("[data-workspace-preset-bar]")).toBeNull();
    expect(document.querySelector("[data-workspace-layout-trigger]")).toBeNull();
    expect(getActiveTab(getWorkspaceLayout())?.kind).toBe("chat");
  }, 30_000);

  it("WorkspaceProvider menyinkronkan percakapan saat berpindah fokus pane (activateGroup)", async () => {
    const now = "2026-12-13T00:00:00Z";
    const convA = {
      id: "conv-a",
      title: "Conv A",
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
    const convB = { ...convA, id: "conv-b", title: "Conv B" };
    let model = applyPreset(
      createDefaultWorkspaceLayout({ initialTab: { id: "t-a", kind: "chat", conversationId: "conv-a", title: "Conv A" } }),
      "2x1",
    );
    model = openTab(model, { id: "t-b", kind: "chat", conversationId: "conv-b", title: "Conv B" }, { groupId: "g1" });
    window.localStorage.setItem(WORKSPACE_LAYOUT_STORAGE_KEY, JSON.stringify(model));

    vi.stubEnv("VITE_CONVERSATION_TREE", "false");
    const calls = stubBackend({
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

    const paneG0 = await waitFor(
      () => {
        const el = document.querySelector<HTMLElement>('[data-pane-group="g0"] [data-chat-pane="g0"]');
        expect(el).toBeTruthy();
        return el!;
      },
      { timeout: 15_000 },
    );
    expect(paneG0).toBeTruthy();
    expect(document.querySelector("[data-inactive-chat-pane]")).toBeNull();
    expect(document.querySelectorAll("[data-chat-composer]").length).toBeGreaterThanOrEqual(2);

    fireEvent.click(paneG0);
    await waitFor(() => {
      expect(getWorkspaceLayout().activeGroupId).toBe("g0");
      expect(calls.some((c) => c.key === "GET /api/conversations/conv-a")).toBe(true);
    });
  }, 30_000);

  it("menampilkan tombol Open navigation (PanelLeftOpen) saat viewport < 900 px di 1-pane & multi-pane, serta menggulir tab aktif ke strip", async () => {
    const origMatchMedia = window.matchMedia;
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }),
    });

    const scrollIntoViewMock = vi.fn();
    let model = createDefaultWorkspaceLayout({
      initialTab: { id: "t0", kind: "chat", title: "First chat" },
    });
    model = openTab(model, { id: "t1", kind: "terminal", shellId: "pwsh", title: "Shell" });
    resetWorkspaceStore(model);

    try {
      const view1 = renderWithApp(
        <AppShellProvider>
          <WorkspaceTabBar isTopRow isLeftEdge isRightEdge />
        </AppShellProvider>,
        "/chat",
      );

      const trigger1 = await waitFor(() => {
        const el = view1.container.querySelector<HTMLButtonElement>("[data-sidebar-overlay-trigger]");
        expect(el).toBeTruthy();
        return el!;
      });
      expect(trigger1.getAttribute("aria-label")).toBe("Open navigation");

      const strip = view1.container.querySelector<HTMLElement>("[data-workspace-tab-strip]")!;
      expect(strip.className).toContain("workspace-tab-strip");
      expect(strip.className).toContain("overflow-x-auto");
      expect(strip.className.split(/\s+/)).not.toContain("flex-1");
      expect(view1.container.querySelector<HTMLElement>("[data-workspace-tab-spacer]")!.className.split(/\s+/)).toContain("flex-1");

      const t0El = view1.container.querySelector<HTMLElement>('[data-tab-id="t0"]')!;
      t0El.scrollIntoView = scrollIntoViewMock;
      fireEvent.click(within(t0El).getByRole("tab"));
      await waitFor(() => {
        expect(scrollIntoViewMock).toHaveBeenCalledWith({ inline: "nearest", block: "nearest" });
      });

      cleanup();

      function OverlayHarness() {
        const { overlayOpen, closeOverlay } = useAppShell();
        return (
          <>
            <WorkspaceSplitView
              renderActivePaneBody={({ groupId }) => <div>Active {groupId}</div>}
            />
            <AppSidebar pending={0} showSettings={false} overlayOpen={overlayOpen} onOverlayClose={closeOverlay} />
          </>
        );
      }

      resetWorkspaceStore(applyPreset(model, "2x1"));
      const view2 = renderWithApp(
        <AppShellProvider>
          <OverlayHarness />
        </AppShellProvider>,
        "/chat",
      );

      const triggers2 = await waitFor(() => {
        const els = view2.container.querySelectorAll<HTMLButtonElement>("[data-sidebar-overlay-trigger]");
        expect(els).toHaveLength(1);
        return els;
      });
      expect(triggers2[0]!.closest('[data-workspace-pane]')?.getAttribute("data-workspace-pane")).toBe("g0");
      expect(triggers2[0]!.getAttribute("aria-label")).toBe("Open navigation");

      fireEvent.click(triggers2[0]!);
      await waitFor(() => {
        expect(screen.getByRole("dialog", { name: "Main navigation" })).toBeTruthy();
      });
    } finally {
      Object.defineProperty(window, "matchMedia", {
        configurable: true,
        value: origMatchMedia,
      });
    }
  });

  it("aksi kanan WorkspaceTabBar tersembunyi di ChatLandingState lalu muncul + sinkron judul tanpa menimpa customTitle saat percakapan dimuat", async () => {
    const now = "2026-12-14T00:00:00Z";
    const conv = {
      id: "conv-sync",
      title: "Synced server title",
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
    startNewConversation();
    resetWorkspaceStore(
      createDefaultWorkspaceLayout({
        initialTab: { id: "t-land", kind: "chat", title: "New chat" },
      }),
    );

    vi.stubEnv("VITE_CONVERSATION_TREE", "false");
    stubBackend({
      "GET /api/conversations/latest": { conversation: null },
      "GET /api/conversations": { conversations: [conv] },
      "GET /api/conversations/conv-sync": { conversation: conv },
      "GET /api/conversations/conv-sync/messages": {
        messages: [
          {
            id: "m-user",
            conversation_id: "conv-sync",
            role: "user",
            content: "Hello Works",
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
            created_at: now,
          },
        ],
      },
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

    await waitFor(
      () => {
        expect(document.querySelector("[data-chat-landing]")).toBeTruthy();
      },
      { timeout: 15_000 },
    );

    expect(document.querySelector("header.app-toolbar")).toBeNull();
    expect(document.querySelector('[data-workspace-tab-bar] [aria-label="Chat actions"]')).toBeNull();
    expect(document.querySelector('[data-workspace-tab-bar] [data-rail-toggle]')).toBeNull();

    // Muat percakapan dengan pesan -> landing hilang, aksi kanan tampil, judul chip tersinkron.
    await loadConversation("conv-sync");
    await waitFor(() => {
      expect(document.querySelector("[data-chat-landing]")).toBeNull();
      expect(document.querySelector('[data-workspace-tab-bar] [aria-label="Chat actions"]')).toBeTruthy();
      expect(document.querySelector('[data-workspace-tab-bar] [data-rail-toggle]')).toBeTruthy();
      expect(document.querySelector('[data-tab-id="t-land"]')?.textContent).toContain("Synced server title");
    });

    // Jika tab sudah punya customTitle, customTitle tidak tertimpa saat metadata percakapan berubah.
    resetWorkspaceStore(
      createDefaultWorkspaceLayout({
        initialTab: {
          id: "t-custom",
          kind: "chat",
          title: "Synced server title",
          customTitle: "My pinned custom tab",
          conversationId: "conv-sync",
        },
      }),
    );
    await waitFor(() => {
      const tab = getActiveTab(getWorkspaceLayout());
      expect(tab?.customTitle).toBe("My pinned custom tab");
      expect(document.querySelector('[data-tab-id="t-custom"]')?.textContent).toContain("My pinned custom tab");
    });
  }, 30_000);
});

describe("Panel menu, drop seluruh panel & drag Recents (Fase 34.17d)", () => {
  const setup = () => {
    let model = applyPreset(
      createDefaultWorkspaceLayout({ initialTab: { id: "t0", kind: "chat", title: "Pane 0" } }),
      "2x1",
    );
    model = openTab(model, { id: "t1", kind: "terminal", shellId: "pwsh", title: "Shell 1" }, { groupId: "g1" });
    resetWorkspaceStore(model);
    return renderWithApp(
      <AppShellProvider>
        <div className="flex h-full flex-col">
          <WorkspaceSplitView renderActivePaneBody={({ groupId }) => <div>Active {groupId}</div>} />
        </div>
      </AppShellProvider>,
      "/chat",
    );
  };

  it("Close panel memindahkan tab ke panel pertama", async () => {
    const { container } = setup();
    await waitFor(() => expect(container.querySelectorAll("[data-workspace-pane]")).toHaveLength(2));
    fireEvent.keyDown(container.querySelector<HTMLElement>('[data-pane-menu="g1"]')!, { key: "Enter" });
    fireEvent.click(await waitFor(() => {
      const item = document.querySelector<HTMLElement>('[data-pane-close="g1"]');
      expect(item).not.toBeNull();
      return item!;
    }));
    const layout = getWorkspaceLayout();
    expect(container.querySelectorAll("[data-workspace-pane]")).toHaveLength(1);
    expect(layout.groups.g0!.tabs.map((t) => t.id)).toContain("t1");
  });

  it("drag tab di atas badan panel tujuan memburamkan panel sampai drop memindahkan tab", async () => {
    const { container } = setup();
    await waitFor(() => expect(container.querySelectorAll("[data-workspace-pane]")).toHaveLength(2));
    const dt = { getData: (k: string) => ({ "application/x-works-tab-id": "t1", "application/x-works-tab-group-id": "g1" })[k] ?? "", dropEffect: "" };
    const pane = container.querySelector<HTMLElement>('[data-workspace-pane="g0"]')!;
    const over = new Event("dragover", { bubbles: true, cancelable: true });
    Object.assign(over, { dataTransfer: dt, clientX: 100, clientY: 100 });
    fireEvent(pane, over);
    await waitFor(() => expect(pane.querySelector("[data-pane-drop-blur]")).not.toBeNull());
    const drop = new Event("drop", { bubbles: true, cancelable: true });
    Object.assign(drop, { dataTransfer: dt, clientX: 100, clientY: 100 });
    fireEvent(pane, drop);
    expect(pane.querySelector("[data-pane-drop-blur]")).toBeNull();
    expect(getWorkspaceLayout().groups.g0!.tabs.map((t) => t.id)).toContain("t1");
  });

  it("drop baris Recents membuka chat di panel tujuan", async () => {
    const { container } = setup();
    await waitFor(() => expect(container.querySelectorAll("[data-workspace-pane]")).toHaveLength(2));
    const dt = { getData: (k: string) => (k === "application/x-works-chat-id" ? "conv-x" : "Chat X"), dropEffect: "" };
    const pane = container.querySelector<HTMLElement>('[data-workspace-pane="g1"]')!;
    const drop = new Event("drop", { bubbles: true, cancelable: true });
    Object.assign(drop, { dataTransfer: dt, clientX: 100, clientY: 100 });
    fireEvent(pane, drop);
    expect(getWorkspaceLayout().groups.g1!.tabs.some((t) => t.conversationId === "conv-x")).toBe(true);
  });
});

describe("SplitPanesContext (38.2i)", () => {
  const Probe = () => <span data-testid="split">{String(useContext(SplitPanesContext))}</span>;
  const values = (model: ReturnType<typeof createDefaultWorkspaceLayout>) => {
    resetWorkspaceStore(model);
    renderWithApp(<WorkspaceSplitView renderPaneBody={() => <Probe />} />);
    return screen.findAllByTestId("split").then((all) => all.map((el) => el.textContent));
  };

  it("satu panel dengan banyak tab: false", async () => {
    const model = openTab(createDefaultWorkspaceLayout(), { kind: "chat", title: "B" });
    expect(await values(model)).toEqual(["false"]);
  });

  it("dua panel: true; panel yang diisi penuh: false", async () => {
    const two = applyPreset(createDefaultWorkspaceLayout(), "2x1");
    expect(await values(two)).toEqual(["true", "true"]);
    cleanup();
    expect(await values({ ...two, filledGroupId: two.activeGroupId })).toEqual(["false"]);
  });
});
