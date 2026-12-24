// @vitest-environment jsdom
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { WorkspaceProvider, WorkspaceTabBar } from "@/components/workspace";
import { __devSeedSideChats } from "@/lib/side-chat/store";
import {
  clearWindowHandoff,
  readWindowHandoff,
  resetPoppedOutWorkspaceSideChats,
} from "@/lib/side-chat/window-bridge";
import {
  WORKSPACE_LAYOUT_STORAGE_KEY,
  countVisiblePanes,
  createDefaultWorkspaceLayout,
  getActiveTab,
  getWorkspaceLayout,
  openTab,
  resetWorkspaceStore,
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
      matches: query.includes("min-width: 900px"),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  document.body.style.pointerEvents = "";
  resetPoppedOutWorkspaceSideChats();
  __devSeedSideChats([]);
  delete (window as { works?: unknown }).works;
  resetWorkspaceStore(createDefaultWorkspaceLayout());
  window.localStorage.clear();
});

function renderWithChatRouter(ui: ReactNode) {
  const rootRoute = createRootRoute();
  const chatRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/chat",
    component: () => <>{ui}</>,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([chatRoute]),
    history: createMemoryHistory({ initialEntries: ["/chat"] }),
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

async function renderChatAppWithModel(model: ReturnType<typeof createDefaultWorkspaceLayout>) {
  window.localStorage.setItem(WORKSPACE_LAYOUT_STORAGE_KEY, JSON.stringify(model));
  vi.stubEnv("VITE_CONVERSATION_TREE", "false");
  stubBackend({ "GET /api/conversations/latest": { conversation: null } });
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ["/chat"] }) });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const rendered = render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await screen.findByRole("tablist", { name: "Workspace tabs" }, { timeout: 15_000 });
  return rendered;
}

describe("WorkspaceTabContextMenu & pintasan Fase 33.5", () => {
  it("menampilkan semua butir menu tab, pin/unpin, warna 6 swatch + reset, rename PromptDialog, dan sembunyikan Pop out di web-remote/non-side-chat", async () => {
    let model = createDefaultWorkspaceLayout({
      initialTab: { id: "home", kind: "bot-chat", title: "Home", isPinnedHome: true },
    });
    model = openTab(model, { id: "t-chat", kind: "chat", title: "Thread alpha" });
    model = openTab(model, { id: "t-side", kind: "side-chat", title: "Side note" });

    // Tanpa openSideChatWindow (web-remote): Pop out to window tidak muncul pada side-chat
    renderWithChatRouter(
      <WorkspaceProvider initialModel={model}>
        <WorkspaceTabBar />
      </WorkspaceProvider>,
    );

    const sidePill = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('[data-tab-id="t-side"]');
      expect(el).not.toBeNull();
      return el!;
    });
    fireEvent.contextMenu(sidePill);
    await waitFor(() => expect(document.querySelector("[data-tab-ctx-rename]")).not.toBeNull());
    expect(document.querySelector("[data-tab-ctx-pop-out]")).toBeNull();
    fireEvent.keyDown(document.activeElement || document.body, { key: "Escape" });

    // Klik kanan tab chat biasa: sembunyikan Pop out meskipun desktop API ada
    (window as { works?: unknown }).works = {
      desktop: { openSideChatWindow: vi.fn(async () => true) },
    };
    const chatPill = document.querySelector<HTMLElement>('[data-tab-id="t-chat"]')!;
    fireEvent.contextMenu(chatPill);

    const renameItem = await waitFor(() => {
      const el = document.querySelector<HTMLElement>("[data-tab-ctx-rename]");
      expect(el).not.toBeNull();
      return el!;
    });
    expect(document.querySelector("[data-tab-ctx-pop-out]")).toBeNull();
    expect(document.querySelector("[data-tab-ctx-pin]")?.textContent).toContain("Pin tab");
    expect(renameItem.textContent).toContain("Change title…");
    expect(renameItem.textContent).toContain("F2");
    expect(document.querySelector("[data-tab-ctx-close]")?.textContent).toContain("Ctrl+W");
    const closeOthers = document.querySelector<HTMLElement>("[data-tab-ctx-close-others]")!;
    expect(closeOthers.className).toContain("text-destructive-text");

    // 6 warna swatch
    const colorSection = document.querySelector("[data-tab-ctx-color-section]")!;
    expect(colorSection.querySelectorAll("[data-tab-color-option]")).toHaveLength(6);
    expect(colorSection.querySelector('[data-tab-color-option="none"]')?.getAttribute("aria-checked")).toBe("true");

    // Pilih warna biru
    fireEvent.click(colorSection.querySelector('[data-tab-color-option="blue"]')!);
    await waitFor(() => expect(getWorkspaceLayout().groups.g0?.tabs.find((t) => t.id === "t-chat")?.color).toBe("blue"));
    expect(document.querySelector('[data-tab-id="t-chat"]')?.getAttribute("data-tab-color")).toBe("blue");

    // Buka ulang context menu dan reset ke No color
    fireEvent.contextMenu(chatPill);
    await waitFor(() => expect(document.querySelector('[data-tab-color-option="blue"]')?.getAttribute("aria-checked")).toBe("true"));
    fireEvent.click(document.querySelector('[data-tab-color-option="none"]')!);
    await waitFor(() => expect(getWorkspaceLayout().groups.g0?.tabs.find((t) => t.id === "t-chat")?.color).toBeNull());

    // Pin tab lalu pastikan tombol close hilang & Unpin muncul
    fireEvent.contextMenu(chatPill);
    fireEvent.click(await waitFor(() => document.querySelector('[data-tab-ctx-pin]')!));
    expect(getWorkspaceLayout().groups.g0?.tabs.find((t) => t.id === "t-chat")?.isPinned).toBe(true);
    fireEvent.contextMenu(chatPill);
    await waitFor(() => expect(document.querySelector('[data-tab-ctx-pin]')?.textContent).toContain("Unpin tab"));
    expect(document.querySelector('[data-tab-ctx-close]')?.getAttribute("aria-disabled")).toBe("true");

    // PinnedHome: Pin & Close nonaktif
    fireEvent.keyDown(document.activeElement || document.body, { key: "Escape" });
    fireEvent.contextMenu(document.querySelector('[data-tab-id="home"]')!);
    await waitFor(() => expect(document.querySelector('[data-tab-ctx-pin]')?.getAttribute("aria-disabled")).toBe("true"));
    expect(document.querySelector('[data-tab-ctx-close]')?.getAttribute("aria-disabled")).toBe("true");

    // Change title… membuka PromptDialog & menyimpan customTitle; menyamakan dengan judul asli membersihkan customTitle
    fireEvent.keyDown(document.activeElement || document.body, { key: "Escape" });
    fireEvent.contextMenu(chatPill);
    fireEvent.click(await waitFor(() => document.querySelector('[data-tab-ctx-rename]')!));
    const dialog = await screen.findByRole("dialog", { name: "Change tab title" });
    const input = dialog.querySelector("input")!;
    expect(input.value).toBe("Thread alpha");
    fireEvent.change(input, { target: { value: "Custom sprint" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(getWorkspaceLayout().groups.g0?.tabs.find((t) => t.id === "t-chat")?.customTitle).toBe("Custom sprint"));

    // Kembalikan ke judul asli "Thread alpha" -> customTitle menjadi undefined
    fireEvent.contextMenu(chatPill);
    fireEvent.click(await waitFor(() => document.querySelector('[data-tab-ctx-rename]')!));
    const dialog2 = await screen.findByRole("dialog", { name: "Change tab title" });
    fireEvent.change(dialog2.querySelector("input")!, { target: { value: "Thread alpha" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(getWorkspaceLayout().groups.g0?.tabs.find((t) => t.id === "t-chat")?.customTitle).toBeUndefined());
  });

  it("Pop out to window muncul pada tab side-chat desktop dan mendukung round-trip handoff & return", async () => {
    let onClosedCb: ((tabId: string) => void) | undefined;
    const openSideChatWindow = vi.fn(async () => true);

    (window as { works?: unknown }).works = {
      desktop: {
        openSideChatWindow,
        onSideChatWindowClosed: (cb: (tabId: string) => void) => {
          onClosedCb = cb;
          return () => {
            onClosedCb = undefined;
          };
        },
      },
    };

    let model = createDefaultWorkspaceLayout({
      initialTab: { id: "t-main", kind: "chat", title: "Main chat" },
    });
    model = openTab(model, {
      id: "t-side",
      kind: "side-chat",
      title: "Side exploration",
      conversationId: "conv-123",
      sideChatId: "sc_abc_1",
      color: "green",
    });

    renderWithChatRouter(
      <WorkspaceProvider initialModel={model}>
        <WorkspaceTabBar />
      </WorkspaceProvider>,
    );

    const sidePill = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('[data-tab-id="t-side"]');
      expect(el).not.toBeNull();
      return el!;
    });
    fireEvent.contextMenu(sidePill);
    const popOutItem = await waitFor(() => {
      const el = document.querySelector<HTMLElement>("[data-tab-ctx-pop-out]");
      expect(el).not.toBeNull();
      return el!;
    });
    expect(popOutItem.textContent).toContain("Pop out to window");

    fireEvent.click(popOutItem);
    await waitFor(() => expect(openSideChatWindow).toHaveBeenCalledWith("sc_abc_1"));

    // Handoff ditulis & tab dikeluarkan dari strip workspace
    const handoff = readWindowHandoff("sc_abc_1");
    expect(handoff).not.toBeNull();
    expect(handoff?.conversationId).toBe("conv-123");
    expect(getWorkspaceLayout().groups.g0?.tabs.some((t) => t.id === "t-side")).toBe(false);

    // Simulasi jendela OS side-chat ditutup -> tab kembali ke strip workspace & handoff dibersihkan
    onClosedCb?.("sc_abc_1");
    await waitFor(() => expect(getWorkspaceLayout().groups.g0?.tabs.some((t) => t.id === "t-side")).toBe(true));
    expect(readWindowHandoff("sc_abc_1")).toBeNull();
    expect(getWorkspaceLayout().groups.g0?.tabs.find((t) => t.id === "t-side")?.color).toBe("green");

    // Jika openSideChatWindow mengembalikan false: tab tidak dihapus, handoff dibersihkan
    openSideChatWindow.mockResolvedValueOnce(false);
    fireEvent.contextMenu(document.querySelector('[data-tab-id="t-side"]')!);
    fireEvent.click(await waitFor(() => document.querySelector("[data-tab-ctx-pop-out]")!));
    await waitFor(() => expect(openSideChatWindow).toHaveBeenCalledTimes(2));
    expect(getWorkspaceLayout().groups.g0?.tabs.some((t) => t.id === "t-side")).toBe(true);
    expect(readWindowHandoff("sc_abc_1")).toBeNull();
    clearWindowHandoff("sc_abc_1");
  });

  it("pintasan F2 diabaikan di input, sedangkan Ctrl+\\ tetap membelah tab di /chat", async () => {
    let model = createDefaultWorkspaceLayout({
      initialTab: { id: "t-a", kind: "chat", title: "Alpha" },
    });
    model = openTab(model, { id: "t-b", kind: "chat", title: "Beta" });
    await renderChatAppWithModel(model);
    await screen.findByRole("tab", { name: "Beta" }, { timeout: 15_000 });

    // Fokus di input -> F2 diabaikan, namun Ctrl+\ membelah tab (F33-3)
    const inputProbe = document.createElement("input");
    document.body.appendChild(inputProbe);
    inputProbe.focus();
    fireEvent.keyDown(inputProbe, { key: "F2", bubbles: true });
    expect(screen.queryByRole("dialog", { name: "Change tab title" })).toBeNull();
    inputProbe.remove();

    // F2 di luar input membuka PromptDialog untuk tab aktif (t-b)
    expect(document.querySelector('[role="dialog"][aria-modal="true"]')).toBeNull();
    const f2Event = new KeyboardEvent("keydown", { key: "F2", cancelable: true, bubbles: true });
    window.dispatchEvent(f2Event);
    expect(f2Event.defaultPrevented).toBe(true);
    const dialog = await screen.findByRole("dialog", { name: "Change tab title" });
    fireEvent.change(dialog.querySelector("input")!, { target: { value: "Beta renamed" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(getActiveTab(getWorkspaceLayout())?.customTitle).toBe("Beta renamed"));

    // Ctrl+\ membelah tab aktif (t-b) ke pane kanan tanpa memicu toggle-sidebar global
    const sidebarModeBefore = document.querySelector("#app-sidebar")?.getAttribute("data-sidebar-mode");
    const splitEvent = new KeyboardEvent("keydown", {
      key: "\\",
      code: "Backslash",
      ctrlKey: true,
      cancelable: true,
      bubbles: true,
    });
    window.dispatchEvent(splitEvent);
    expect(splitEvent.defaultPrevented).toBe(true);
    await waitFor(() => expect(countVisiblePanes(getWorkspaceLayout())).toBe(2));
    expect(getWorkspaceLayout().groups.g1?.tabs.some((t) => t.id === "t-b")).toBe(true);
    expect(document.querySelector("#app-sidebar")?.getAttribute("data-sidebar-mode")).toBe(sidebarModeBefore);
  }, 30_000);
});

describe("tab sementara (34.18c)", () => {
  const preview = () =>
    openTab(createDefaultWorkspaceLayout(), { id: "t-file", kind: "file-preview", filePath: "C:\\a.ts", isPreview: true }, { activate: false });
  const pill = () =>
    waitFor(() => {
      const el = document.querySelector<HTMLElement>('[data-tab-id="t-file"]');
      expect(el).not.toBeNull();
      return el!;
    });
  const stored = () => Object.values(getWorkspaceLayout().groups).flatMap((g) => g.tabs).find((t) => t.id === "t-file")!;
  const mount = () =>
    renderWithChatRouter(
      <WorkspaceProvider initialModel={preview()}>
        <WorkspaceTabBar />
      </WorkspaceProvider>,
    );

  it("namanya miring; klik dua kali menahannya", async () => {
    mount();
    const el = await pill();
    const name = () => el.querySelector('[role="tab"] span.truncate')!;
    expect(name().className).toContain("italic");
    fireEvent.doubleClick(el);
    await waitFor(() => expect(name().className).not.toContain("italic"));
    expect(stored().isPreview).toBeUndefined();
  });

  it("menu konteks Keep open menahannya, dan hanya ada untuk tab sementara", async () => {
    mount();
    fireEvent.contextMenu(await pill());
    fireEvent.click(await screen.findByRole("menuitem", { name: "Keep open" }));
    await waitFor(() => expect(stored().isPreview).toBeUndefined());
    fireEvent.contextMenu(await pill());
    await screen.findByRole("menuitem", { name: /Pin tab/ });
    expect(screen.queryByRole("menuitem", { name: "Keep open" })).toBeNull();
  });
});
