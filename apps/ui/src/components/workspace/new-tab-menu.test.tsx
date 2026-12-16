// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  CREATE_ROW_STORAGE_KEY,
  applyPreset,
  createDefaultWorkspaceLayout,
  getActiveTab,
  getWorkspaceLayout,
  openTab,
  resetWorkspaceStore,
} from "@/lib/workspace";
import { resetInstalledAgentsCache } from "@/lib/terminal/agents";
import { WorkspaceTabBar } from "./workspace-tab-bar";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => undefined;
});

const INSTALLED = [
  { id: "claude", label: "Claude Code", resume: true },
  { id: "codex", label: "Codex", resume: true },
  { id: "gemini", label: "Gemini CLI", resume: true },
  { id: "antigravity", label: "Antigravity", resume: true },
];
beforeEach(() => {
  resetInstalledAgentsCache();
  window.works = { desktop: { terminal: { shells: async () => ["powershell", "cmd", "git-bash", "wsl"].map((id) => ({ id, label: id })), agents: async () => INSTALLED } as never } } as never;
});

afterEach(() => {
  delete window.works;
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

    // Baris Create tab bawaan berlogo SSOT, berbentuk daftar vertikal terbatas tinggi & scrollable
    const createToggle = menu.querySelector<HTMLElement>("[data-new-tab-create-toggle]")!;
    expect(createToggle.getAttribute("aria-expanded")).toBe("true");
    const createRow = menu.querySelector<HTMLElement>("[data-new-tab-create-row]")!;
    expect(createRow.className).toContain("overflow-y-auto");
    expect(createRow.className).toContain("max-h-36");
    expect(createRow.className).toContain("space-y-0.5");
    expect(within(createRow).getByText("PowerShell")).toBeTruthy();
    expect(createRow.querySelector('[data-provider-logo="powershell"]')).not.toBeNull();
    expect(within(createRow).getAllByText("Shell").length).toBeGreaterThanOrEqual(2);
    expect(within(createRow).getByText("Git Bash")).toBeTruthy();
    expect(createRow.querySelector('[data-provider-logo="git"]')).not.toBeNull();
    expect(within(createRow).getByText("Works browser")).toBeTruthy();
    expect(within(createRow).getByText("Browser")).toBeTruthy();
    expect(within(createRow).getByText("Open file")).toBeTruthy();
    expect(within(createRow).getByText("File")).toBeTruthy();
    expect(within(createRow).getByText("Side chat")).toBeTruthy();
    expect(within(createRow).getByText("Chat")).toBeTruthy();
    expect(within(createRow).getByText("WSL")).toBeTruthy();
    expect(within(createRow).getByText("Command prompt")).toBeTruthy();

    // Customize: matikan WSL dan Side chat -> tersimpan dan dipulihkan setelah unmount/mount ulang
    fireEvent.click(menu.querySelector<HTMLElement>("[data-new-tab-customize-toggle]")!);
    const customizePanel = menu.querySelector<HTMLElement>("[data-new-tab-customize-panel]")!;
    expect(customizePanel.className).toContain("overflow-y-auto");
    expect(customizePanel.className).toContain("max-h-36");
    fireEvent.click(within(customizePanel).getByLabelText("WSL"));
    fireEvent.click(within(customizePanel).getByLabelText("Side chat"));

    await waitFor(() => {
      expect(within(createRow).queryByText("WSL")).toBeNull();
      expect(within(createRow).queryByText("Side chat")).toBeNull();
    });
    const stored = JSON.parse(window.localStorage.getItem(CREATE_ROW_STORAGE_KEY)!);
    expect(stored).not.toContain("terminal:wsl");
    expect(stored).not.toContain("side-chat");

    unmount();
    render(<WorkspaceTabBar />);
    fireEvent.click(screen.getByRole("button", { name: "New tab" }));
    const reopened = await waitFor(() => document.querySelector<HTMLElement>('[data-new-tab-menu="g0"]')!);
    const reopenedRow = reopened.querySelector<HTMLElement>("[data-new-tab-create-row]")!;
    expect(within(reopenedRow).queryByText("WSL")).toBeNull();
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
    const section = await waitFor(() => {
      const el = plainMenu.querySelector<HTMLElement>("[data-new-tab-agents]");
      expect(el).not.toBeNull();
      return el!;
    });
    expect(section.textContent).toContain("Agent (terminal)");
    expect(section.querySelector('[data-provider-logo="antigravity"]')).not.toBeNull();
    expect(within(section).getByText("Claude Code")).toBeTruthy();
    expect(within(section).getByText("Codex")).toBeTruthy();
    expect(within(section).getByText("Gemini CLI")).toBeTruthy();

    fireEvent.click(section.querySelector<HTMLElement>('[data-new-tab-agent="claude"]')!);
    const cliTab = getActiveTab(getWorkspaceLayout());
    expect(cliTab?.kind).toBe("terminal");
    expect(cliTab?.shellId).toBe("agent-cli");
    expect(cliTab?.agentCliId).toBe("claude");
    expect(cliTab?.title).toBe("Claude Code");
    expect(cliTab?.dormant).toBe(false);
  });

  it("menu hanya menampilkan agent yang terpasang; tanpa agent terpasang bagian Agent disembunyikan", async () => {
    resetInstalledAgentsCache();
    window.works = { desktop: { terminal: { shells: async () => ["powershell", "cmd", "git-bash", "wsl"].map((id) => ({ id, label: id })), agents: async () => [{ id: "codex", label: "Codex", resume: true }] } as never } } as never;
    resetWorkspaceStore(createDefaultWorkspaceLayout({ initialTab: { id: "c1", kind: "chat", title: "General" } }));
    const first = render(<WorkspaceTabBar />);
    fireEvent.click(screen.getByRole("button", { name: "New tab" }));
    const section = await waitFor(() => {
      const el = document.querySelector<HTMLElement>("[data-new-tab-agents]");
      expect(el).not.toBeNull();
      return el!;
    });
    expect(section.querySelector('[data-new-tab-agent="codex"]')).not.toBeNull();
    expect(section.querySelector('[data-new-tab-agent="claude"]')).toBeNull();
    expect(section.querySelector('[data-new-tab-agent="gemini"]')).toBeNull();
    first.unmount();

    resetInstalledAgentsCache();
    window.works = { desktop: { terminal: { shells: async () => ["powershell", "cmd", "git-bash", "wsl"].map((id) => ({ id, label: id })), agents: async () => [] } as never } } as never;
    render(<WorkspaceTabBar />);
    fireEvent.click(screen.getByRole("button", { name: "New tab" }));
    await waitFor(() => expect(document.querySelector("[data-new-tab-menu]")).not.toBeNull());
    expect(document.querySelector("[data-new-tab-agents]")).toBeNull();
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

  it("klik [data-new-tab-create-toggle] melipat/membuka [data-new-tab-create-row], bertahan di localStorage, dan Customize tetap tampil", async () => {
    resetWorkspaceStore(
      createDefaultWorkspaceLayout({ initialTab: { id: "t1", kind: "chat", title: "Alpha" } }),
    );
    const { unmount } = render(<WorkspaceTabBar />);

    fireEvent.click(screen.getByRole("button", { name: "New tab" }));
    const menu = await waitFor(() => document.querySelector<HTMLElement>('[data-new-tab-menu="g0"]')!);
    const toggle = menu.querySelector<HTMLElement>("[data-new-tab-create-toggle]")!;

    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(menu.querySelector("[data-new-tab-create-row]")).not.toBeNull();

    // Lipat accordion
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(menu.querySelector("[data-new-tab-create-row]")).toBeNull();
    expect(window.localStorage.getItem("works.workspaceCreateAccordion.v1")).toBe("false");

    // Customize tetap tampil di bawah header walau accordion terlipat
    fireEvent.click(menu.querySelector<HTMLElement>("[data-new-tab-customize-toggle]")!);
    expect(menu.querySelector("[data-new-tab-customize-panel]")).not.toBeNull();

    // Omnibox tetap berfungsi saat accordion terlipat
    const omnibox = menu.querySelector<HTMLInputElement>("[data-new-tab-omnibox]")!;
    fireEvent.change(omnibox, { target: { value: "example.com" } });
    expect(within(menu).getByText("Open URL: https://example.com/")).toBeTruthy();

    // State terlipat bertahan setelah remount
    unmount();
    render(<WorkspaceTabBar />);
    fireEvent.click(screen.getByRole("button", { name: "New tab" }));
    const reopened = await waitFor(() => document.querySelector<HTMLElement>('[data-new-tab-menu="g0"]')!);
    const reopenedToggle = reopened.querySelector<HTMLElement>("[data-new-tab-create-toggle]")!;
    expect(reopenedToggle.getAttribute("aria-expanded")).toBe("false");
    expect(reopened.querySelector("[data-new-tab-create-row]")).toBeNull();

    // Buka kembali accordion
    fireEvent.click(reopenedToggle);
    expect(reopenedToggle.getAttribute("aria-expanded")).toBe("true");
    expect(reopened.querySelector("[data-new-tab-create-row]")).not.toBeNull();
    expect(window.localStorage.getItem("works.workspaceCreateAccordion.v1")).toBe("true");
  });
});
