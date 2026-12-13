// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  CREATE_ROW_STORAGE_KEY,
  applyPreset,
  createDefaultWorkspaceLayout,
  getActiveTab,
  getWorkspaceLayout,
  openTab,
  resetWorkspaceStore,
} from "@/lib/workspace";
import { WorkspaceTabBar } from "./workspace-tab-bar";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => undefined;
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  resetWorkspaceStore(createDefaultWorkspaceLayout());
});

describe("NewTabMenu 3 lapis (Fase 33.4)", () => {
  it("klik tombol + membuka popover 3 lapis, menampilkan baris Create tab berikon SSOT, dan Customize bertahan di localStorage", async () => {
    resetWorkspaceStore(
      createDefaultWorkspaceLayout({ initialTab: { id: "t1", kind: "chat", title: "Alpha thread" } }),
    );
    const { unmount } = render(<WorkspaceTabBar />);

    fireEvent.click(screen.getByRole("button", { name: "New tab" }));
    const menu = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('[data-new-tab-menu="g0"]');
      expect(el).not.toBeNull();
      return el!;
    });

    const omnibox = within(menu).getByRole("textbox", { name: "Search tabs, URL, file, or bot" });
    expect(document.activeElement).toBe(omnibox);

    // Baris Create tab bawaan berlogo SSOT
    const createRow = menu.querySelector<HTMLElement>("[data-new-tab-create-row]")!;
    expect(within(createRow).getByText("PowerShell")).toBeTruthy();
    expect(createRow.querySelector('[data-provider-logo="powershell"]')).not.toBeNull();
    expect(within(createRow).getByText("Git Bash")).toBeTruthy();
    expect(createRow.querySelector('[data-provider-logo="git"]')).not.toBeNull();
    expect(within(createRow).getByText("Works browser")).toBeTruthy();
    expect(within(createRow).getByText("Open file")).toBeTruthy();
    expect(within(createRow).getByText("Side chat")).toBeTruthy();
    expect(within(createRow).queryByText("WSL")).toBeNull();

    // Customize: aktifkan WSL, matikan Side chat -> tersimpan dan dipulihkan setelah unmount/mount ulang
    fireEvent.click(menu.querySelector<HTMLElement>("[data-new-tab-customize-toggle]")!);
    const customizePanel = menu.querySelector<HTMLElement>("[data-new-tab-customize-panel]")!;
    fireEvent.click(within(customizePanel).getByLabelText("WSL"));
    fireEvent.click(within(customizePanel).getByLabelText("Side chat"));

    await waitFor(() => {
      expect(within(createRow).getByText("WSL")).toBeTruthy();
      expect(within(createRow).queryByText("Side chat")).toBeNull();
    });
    const stored = JSON.parse(window.localStorage.getItem(CREATE_ROW_STORAGE_KEY)!);
    expect(stored).toContain("terminal:wsl");
    expect(stored).not.toContain("side-chat");

    unmount();
    render(<WorkspaceTabBar />);
    fireEvent.click(screen.getByRole("button", { name: "New tab" }));
    const reopened = await waitFor(() => document.querySelector<HTMLElement>('[data-new-tab-menu="g0"]')!);
    const reopenedRow = reopened.querySelector<HTMLElement>("[data-new-tab-create-row]")!;
    expect(within(reopenedRow).getByText("WSL")).toBeTruthy();
    expect(within(reopenedRow).queryByText("Side chat")).toBeNull();
  });

  it("Omnibox menyaring tab terbuka antar grup split dan melompat fokus saat diklik", async () => {
    let model = applyPreset(
      createDefaultWorkspaceLayout({ initialTab: { id: "t0", kind: "chat", title: "Pane zero" } }),
      "2x1",
    );
    model = openTab(model, { id: "t1", kind: "file-preview", title: "Architecture notes", filePath: "docs/ARCHITECTURE.md" }, { groupId: "g1" });
    model = openTab(model, { id: "t2", kind: "chat", title: "Later thread" }, { groupId: "g1" });
    resetWorkspaceStore(model);

    render(<WorkspaceTabBar groupId="g0" />);
    fireEvent.click(screen.getByRole("button", { name: "New tab" }));

    const omnibox = await waitFor(() =>
      document.querySelector<HTMLInputElement>("[data-new-tab-omnibox]")!,
    );
    fireEvent.change(omnibox, { target: { value: "Architecture" } });

    const openTabItem = await waitFor(() =>
      document.querySelector<HTMLElement>('[data-new-tab-item="open-tab:g1:t1"]')!,
    );
    expect(openTabItem).not.toBeNull();
    fireEvent.click(openTabItem);

    expect(getWorkspaceLayout().activeGroupId).toBe("g1");
    expect(getActiveTab(getWorkspaceLayout(), "g1")?.id).toBe("t1");
  });

  it("Omnibox mendeteksi URL & path berkas dan meluncurkan tab non-dormant serta file-preview", async () => {
    resetWorkspaceStore(
      createDefaultWorkspaceLayout({ initialTab: { id: "t0", kind: "chat", title: "Start" } }),
    );
    render(<WorkspaceTabBar />);

    // 1. URL -> browser non-dormant
    fireEvent.click(screen.getByRole("button", { name: "New tab" }));
    const omnibox1 = await waitFor(() =>
      document.querySelector<HTMLInputElement>("[data-new-tab-omnibox]")!,
    );
    fireEvent.change(omnibox1, { target: { value: "docs.dev/guide" } });
    fireEvent.keyDown(omnibox1, { key: "Enter" });

    const afterUrl = getActiveTab(getWorkspaceLayout());
    expect(afterUrl?.kind).toBe("browser");
    expect(afterUrl?.url).toBe("https://docs.dev/guide");
    expect(afterUrl?.dormant).toBe(false);

    // 2. Path berkas -> file-preview
    fireEvent.click(screen.getByRole("button", { name: "New tab" }));
    const omnibox2 = await waitFor(() =>
      document.querySelector<HTMLInputElement>("[data-new-tab-omnibox]")!,
    );
    fireEvent.change(omnibox2, { target: { value: "D:/docs/budget.xlsx" } });
    fireEvent.keyDown(omnibox2, { key: "Enter" });

    const afterFile = getActiveTab(getWorkspaceLayout());
    expect(afterFile?.kind).toBe("file-preview");
    expect(afterFile?.filePath).toBe("D:/docs/budget.xlsx");
    expect(afterFile?.title).toBe("budget.xlsx");
  });

  it("Lapis 3 menampilkan konteks Bot (New chat with Bot + Context, Bot settings) vs non-Bot (Agent CLI)", async () => {
    // Konteks Bot
    resetWorkspaceStore(
      createDefaultWorkspaceLayout({
        initialTab: {
          id: "home",
          kind: "bot-chat",
          title: "Works Planner",
          botId: "planner",
          botAvatarUrl: "data:image/png;base64,AAAA",
          isPinnedHome: true,
        },
      }),
    );
    const { unmount } = render(<WorkspaceTabBar />);
    fireEvent.click(screen.getByRole("button", { name: "New tab" }));
    const botMenu = await waitFor(() => document.querySelector<HTMLElement>('[data-new-tab-menu="g0"]')!);
    expect(within(botMenu).getByText("New chat with Planner")).toBeTruthy();
    expect(within(botMenu).getByText("Context")).toBeTruthy();
    expect(within(botMenu).getByText("Bot settings: Planner")).toBeTruthy();

    fireEvent.click(within(botMenu).getByText("Bot settings: Planner"));
    expect(getActiveTab(getWorkspaceLayout())?.kind).toBe("bot-settings");
    expect(getActiveTab(getWorkspaceLayout())?.botId).toBe("planner");
    unmount();

    // Non-Bot -> Agent CLI
    resetWorkspaceStore(
      createDefaultWorkspaceLayout({ initialTab: { id: "c1", kind: "chat", title: "General" } }),
    );
    render(<WorkspaceTabBar />);
    fireEvent.click(screen.getByRole("button", { name: "New tab" }));
    const plainMenu = await waitFor(() => document.querySelector<HTMLElement>('[data-new-tab-menu="g0"]')!);
    expect(within(plainMenu).getByText("Claude Code")).toBeTruthy();
    expect(within(plainMenu).getByText("Codex")).toBeTruthy();
    expect(within(plainMenu).getByText("Gemini CLI")).toBeTruthy();

    fireEvent.click(within(plainMenu).getByText("Claude Code"));
    const cliTab = getActiveTab(getWorkspaceLayout());
    expect(cliTab?.kind).toBe("terminal");
    expect(cliTab?.shellId).toBe("agent-cli");
    expect(cliTab?.agentCliId).toBe("claude");
  });

  it("navigasi keyboard ArrowDown, ArrowUp, Enter, dan Escape bekerja di Omnibox", async () => {
    resetWorkspaceStore(
      createDefaultWorkspaceLayout({ initialTab: { id: "c1", kind: "chat", title: "General" } }),
    );
    render(<WorkspaceTabBar />);
    fireEvent.click(screen.getByRole("button", { name: "New tab" }));

    const omnibox = await waitFor(() =>
      document.querySelector<HTMLInputElement>("[data-new-tab-omnibox]")!,
    );
    expect(
      document.querySelector('[data-new-tab-item="chat"]')?.getAttribute("data-active-result"),
    ).toBe("true");

    fireEvent.keyDown(omnibox, { key: "ArrowDown" });
    expect(
      document.querySelector('[data-new-tab-item="terminal:agent-claude"]')?.getAttribute("data-active-result"),
    ).toBe("true");

    fireEvent.keyDown(omnibox, { key: "ArrowUp" });
    expect(
      document.querySelector('[data-new-tab-item="chat"]')?.getAttribute("data-active-result"),
    ).toBe("true");

    fireEvent.keyDown(omnibox, { key: "Escape" });
    await waitFor(() => {
      expect(document.querySelector('[data-new-tab-menu="g0"]')).toBeNull();
    });

    fireEvent.click(screen.getByRole("button", { name: "New tab" }));
    const omniboxAgain = await waitFor(() =>
      document.querySelector<HTMLInputElement>("[data-new-tab-omnibox]")!,
    );
    fireEvent.keyDown(omniboxAgain, { key: "ArrowDown" });
    fireEvent.keyDown(omniboxAgain, { key: "Enter" });
    expect(getActiveTab(getWorkspaceLayout())?.agentCliId).toBe("claude");
  });
});
