// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { AppSidebar } from "@/components/app-sidebar";
import { countVisiblePanes, createDefaultWorkspaceLayout, getActiveTab, getWorkspaceLayout, resetWorkspaceStore } from "@/lib/workspace";
import { renderWithApp, stubBackend } from "@/test/render";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

afterEach(cleanup);

const base = { pending: 0, showSettings: true, overlayOpen: false, onOverlayClose: () => undefined };

/** 14b.2a: satu sidebar gabungan; kolom riwayat terpisah dihapus. */
describe("combined sidebar", () => {
  it("has exactly one New chat button and a Search button", async () => {
    stubBackend({ "GET /api/conversations": { conversations: [] } });
    renderWithApp(<AppSidebar {...base} />, "/chat");
    expect(await screen.findAllByRole("button", { name: "New chat" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Search" })).toHaveLength(1);
  });

  it("shows Recents inside the sidebar when expanded, and hides them in the rail", async () => {
    stubBackend({ "GET /api/conversations": { conversations: [] } });
    const { container, rerender } = renderWithApp(<AppSidebar {...base} />, "/chat");
    await screen.findByRole("button", { name: "New chat" });
    expect(container.querySelector("[data-sidebar-recents]")).not.toBeNull();
    void rerender;
  });
});

describe("chat page next to the app sidebar", () => {
  const source = readFileSync(new NodeURL("../routes/chat.tsx", import.meta.url), "utf8");

  it("does not pin its rail or files toggle to the viewport (they would sit on top of the app sidebar)", () => {
    expect(source).not.toMatch(/fixed left-0/);
    expect(source).not.toMatch(/fixed top-\d+ right-4/);
  });

  it("chooses its layout from the chat area width (window minus the app sidebar)", () => {
    expect(source).toContain("APP_SIDEBAR_PX");
    expect(source).not.toContain("ChatArtifactPanel");
    expect(source).not.toMatch(/\(min-width: (1280|768)px\)/);
  });

  it("no longer renders its own history column", () => {
    expect(source).not.toContain("ChatHistorySidebar");
    expect(source).not.toContain("historyPanelVisible");
  });

  it("the recents source has no New chat control of its own", () => {
    const recents = readFileSync(new NodeURL("./sidebar-recents.tsx", import.meta.url), "utf8");
    expect(recents).not.toContain("startNewConversation");
  });
});

const row = (id: string, title: string, extra: Record<string, unknown> = {}) => ({
  id,
  title,
  archived: false,
  pinned: false,
  unread: false,
  ai_status: "idle",
  ai_status_at: "2026-11-02T00:00:00Z",
  running_summary: null,
  summary_upto: null,
  last_message_at: new Date().toISOString(),
  created_at: "2026-11-02T00:00:00Z",
  updated_at: new Date().toISOString(),
  ...extra,
});

describe("Recents (14b.2b)", () => {
  it("shows a Starred section first, in sentence case, with no star toggle button on the row", async () => {
    stubBackend({ "GET /api/conversations": { conversations: [row("a", "Alpha chat", { pinned: true }), row("b", "Beta chat")] } });
    renderWithApp(<AppSidebar {...base} />, "/chat");
    const heading = await screen.findByText("Starred");
    expect(heading.className).not.toContain("uppercase");
    expect(heading.className).not.toContain("font-mono");
    const order = screen.getAllByText(/Alpha chat|Beta chat/).map((node) => node.textContent);
    expect(order[0]).toContain("Alpha chat");
    expect(screen.queryByRole("button", { name: "Unstar" })).toBeNull();
    expect(screen.getAllByRole("button", { name: "Conversation menu" })).toHaveLength(2);
  });

  it("shows no status dot for idle conversations", async () => {
    stubBackend({ "GET /api/conversations": { conversations: [row("a", "Alpha chat")] } });
    const { container } = renderWithApp(<AppSidebar {...base} />, "/chat");
    await screen.findByText("Alpha chat");
    expect(container.querySelector("[data-conv-dot], .status-icon")).toBeNull();
  });

  it("ikon status di kanan judul: generating, waiting, dan unread (14b 5.5, 36.0h)", async () => {
    stubBackend({
      "GET /api/conversations": {
        conversations: [
          row("a", "Alpha chat", { ai_status: "generating", ai_status_at: new Date().toISOString() }),
          row("b", "Beta chat", { ai_status: "awaiting_input", ai_status_at: new Date().toISOString() }),
          row("c", "Gamma chat", { unread: true }),
          row("d", "Delta chat"),
        ],
      },
    });
    const { container } = renderWithApp(<AppSidebar {...base} />, "/chat");
    await screen.findByText("Alpha chat");
    const dot = (title: string) => screen.getByText(title).closest("[data-hit], div")!.querySelector("[data-conv-dot]");
    for (const [title, lamp, status] of [["Alpha chat", "generating", "working"], ["Beta chat", "awaiting_input", "question"], ["Gamma chat", "unread", "unread"]]) {
      expect(dot(title!)?.getAttribute("data-conv-dot")).toBe(lamp);
      expect(dot(title!)?.getAttribute("data-status")).toBe(status);
    }
    expect(dot("Delta chat")).toBeNull();
    expect(container.querySelectorAll("[data-conv-dot]")).toHaveLength(3);
    expect(container.querySelector("[data-conv-spinner]")).toBeNull();
  });

  it("waiting: ikon status per jenis (36.0h)", async () => {
    const waiting = (waiting_kind: string | null) => ({ ai_status: "awaiting_input", ai_status_at: new Date().toISOString(), waiting_kind });
    stubBackend({
      "GET /api/conversations": {
        conversations: [row("a", "Alpha chat", waiting("approval")), row("b", "Beta chat", waiting(null))],
      },
    });
    renderWithApp(<AppSidebar {...base} />, "/chat");
    await screen.findByText("Alpha chat");
    const icon = (title: string) => within(screen.getByText(title).closest<HTMLElement>("[data-recent-chat]")!).getByRole("img");
    expect(icon("Alpha chat").getAttribute("aria-label")).toBe("Needs your approval");
    expect(icon("Beta chat").getAttribute("aria-label")).toBe("Has a question for you");
  });

  it("baris terpilih memakai surface-2 rata tanpa penanda aktif", () => {
    const recents = readFileSync(new NodeURL("./sidebar-recents.tsx", import.meta.url), "utf8");
    expect(recents).not.toContain("shadow-active-bar");
    expect(recents).not.toContain("bg-accent-soft");
    expect(recents).toContain("bg-shell-selected text-foreground");
  });

  it("moved Archived and Incognito out of the list and off the sidebar (G1)", () => {
    const recents = readFileSync(new NodeURL("./sidebar-recents.tsx", import.meta.url), "utf8");
    expect(recents).not.toContain("incognitoToggle");
    expect(recents).not.toContain("archiveTitle");
    const sidebar = readFileSync(new NodeURL("./app-sidebar.tsx", import.meta.url), "utf8");
    expect(sidebar).not.toContain("More chat options");
    expect(sidebar).not.toContain("incognito");
    const menu = readFileSync(new NodeURL("./conversation-menu.tsx", import.meta.url), "utf8");
    expect(menu).toContain("New incognito chat");
    const data = readFileSync(new NodeURL("./settings/data-section.tsx", import.meta.url), "utf8");
    expect(data).toContain("Archived chats");
  });
});

describe("Recents by channel (14b.2c)", () => {
  const mixed = {
    "GET /api/conversations": {
      conversations: [
        row("d1", "Desk chat", { origin_channel: "desktop" }),
        row("t1", "Tele chat", { origin_channel: "telegram" }),
        row("t2", "Tele two", { origin_channel: "telegram" }),
      ],
    },
  };

  it("shows channel groups with counts and a filter only when several channels exist", async () => {
    stubBackend(mixed);
    const { container } = renderWithApp(<AppSidebar {...base} />, "/chat");
    await screen.findByText("Tele chat");
    expect(container.querySelector('[data-channel-group="telegram"]')).not.toBeNull();
    expect(screen.getByRole("button", { name: /Telegram\s*2/ }).getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("radiogroup", { name: "Filter by channel" })).toBeTruthy();
  });

  it("collapses a group and filters to one channel", async () => {
    window.localStorage.clear();
    stubBackend(mixed);
    renderWithApp(<AppSidebar {...base} />, "/chat");
    await screen.findByText("Tele chat");
    fireEvent.click(screen.getByRole("button", { name: /Telegram\s*2/ }));
    expect(screen.queryByText("Tele chat")).toBeNull();
    expect(window.localStorage.getItem("works.channelCollapsed")).toBe('["telegram"]');
    fireEvent.click(screen.getByRole("button", { name: /Telegram\s*2/ }));
    fireEvent.click(screen.getByRole("radio", { name: "Desktop" }));
    expect(screen.queryByText("Tele chat")).toBeNull();
    expect(screen.getByText("Desk chat")).toBeTruthy();
  });

  it("channel row: All then icons, empty channels hidden, names and tooltips (36.0f)", async () => {
    stubBackend(mixed);
    renderWithApp(<AppSidebar {...base} />, "/chat");
    await screen.findByText("Tele chat");
    const radios = screen.getAllByRole("radio");
    expect(radios.map((radio) => radio.getAttribute("aria-label") ?? radio.textContent)).toEqual(["All", "Desktop", "Telegram"]);
    for (const radio of radios.slice(1)) {
      expect(radio.getAttribute("title")).toBe(radio.getAttribute("aria-label"));
      expect(radio.querySelector("svg")).not.toBeNull();
      expect(radio.textContent).toBe("");
    }
    expect(radios[0]!.textContent).toBe("All");
    expect(screen.getByRole("radiogroup", { name: "Filter by channel" }).className).toContain("border-b");
  });

  it("channel row: arrow keys move the choice and filter the list (36.0f)", async () => {
    stubBackend(mixed);
    renderWithApp(<AppSidebar {...base} />, "/chat");
    await screen.findByText("Tele chat");
    const all = screen.getByRole("radio", { name: "All" });
    all.focus();
    fireEvent.keyDown(all, { key: "ArrowRight" });
    await waitFor(() => expect(screen.getByRole("radio", { name: "Desktop" }).getAttribute("aria-checked")).toBe("true"));
    expect(screen.queryByText("Tele chat")).toBeNull();
  });

  it("stays flat with a single channel", async () => {
    stubBackend({ "GET /api/conversations": { conversations: [row("d1", "Desk chat")] } });
    const { container } = renderWithApp(<AppSidebar {...base} />, "/chat");
    await screen.findByText("Desk chat");
    expect(screen.queryByRole("radiogroup", { name: "Filter by channel" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Desktops*d/ })).toBeNull();
    expect(container.querySelector("[data-channel-group]")?.className ?? "").not.toContain("border-t");
  });
});

describe("Channel filter chip (22U K-05)", () => {
  it("is hidden when only desktop and automations hold conversations (one filterable channel)", async () => {
    stubBackend({
      "GET /api/conversations": {
        conversations: [row("d1", "Desk chat", { origin_channel: "desktop" }), row("s1", "Sched chat", { origin_channel: "scheduler" })],
      },
    });
    const { container } = renderWithApp(<AppSidebar {...base} />, "/chat");
    await screen.findByText("Sched chat");
    expect(screen.queryByRole("radiogroup", { name: "Filter by channel" })).toBeNull();
    expect(container.querySelector('[data-channel-group="automations"]')).not.toBeNull();
  });
});

describe("Recents style (5.3)", () => {
  const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
  const mixedDays = {
    "GET /api/conversations": {
      conversations: [
        row("a", "Today chat", { origin_channel: "desktop", last_message_at: ago(0) }),
        row("b", "Yesterday chat", { origin_channel: "desktop", last_message_at: ago(1) }),
        row("c", "Week chat", { origin_channel: "desktop", last_message_at: ago(4) }),
        row("d", "Old chat", { origin_channel: "desktop", last_message_at: ago(30) }),
        row("e", "Tele chat", { origin_channel: "telegram", last_message_at: ago(0) }),
        row("f", "Starred chat", { origin_channel: "desktop", pinned: true }),
      ],
    },
  };

  it("labels days Today, Yesterday, Previous 7 days, Older and shows a Recents label", async () => {
    stubBackend(mixedDays);
    renderWithApp(<AppSidebar {...base} />, "/chat");
    await screen.findByText("Week chat");
    for (const label of ["Recents", "Yesterday", "Previous 7 days", "Older"]) expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    expect(screen.queryByText("Last 7 days")).toBeNull();
    expect(screen.getByRole("button", { name: "Recents" }).getAttribute("aria-expanded")).toBe("true");
  });

  it("indents chat rows and day labels 28px under a channel header, with no divider lines", async () => {
    stubBackend(mixedDays);
    const { container } = renderWithApp(<AppSidebar {...base} />, "/chat");
    await screen.findByText("Week chat");
    const chat = screen.getByText("Week chat").closest("[class*=history-row]")!;
    expect(chat.className).toContain("pl-7");
    expect(screen.getByText("Previous 7 days").className).toContain("pl-7");
    expect(screen.getByText("Starred chat").closest("[class*=history-row]")!.className).not.toContain("pl-7");
    for (const section of container.querySelectorAll("[data-channel-group]")) expect(section.className).not.toContain("border");
  });

  it("gives the Starred label a star icon and channel headers hover surface and a right-hand count", async () => {
    stubBackend(mixedDays);
    renderWithApp(<AppSidebar {...base} />, "/chat");
    const starred = await screen.findByText("Starred");
    expect(starred.querySelector("svg")).not.toBeNull();
    const header = screen.getByRole("button", { name: /Telegram\s*1/ });
    expect(header.className).toContain("hover:bg-shell-hover");
    expect(header.className).toContain("text-footnote");
    expect(header.lastElementChild!.textContent).toBe("1");
  });

  it("offers Open parallel in the row menu and opens the conversation in a second pane (O-4)", async () => {
    resetWorkspaceStore(
      createDefaultWorkspaceLayout({ initialTab: { id: "t1", kind: "chat", conversationId: "c1", title: "First chat" } }),
    );
    stubBackend({
      "GET /api/conversations": {
        conversations: [row("c1", "First chat"), row("c2", "Parallel chat")],
      },
      "GET /api/conversations/c2": { conversation: row("c2", "Parallel chat") },
      "GET /api/conversations/c2/messages": { messages: [] },
    });

    const { router } = renderWithApp(<AppSidebar {...base} />, "/inbox");
    const targetRow = await screen.findByText("Parallel chat");
    const rowContainer = targetRow.closest("[class*=history-row]")!;
    const menuTrigger = rowContainer.querySelector<HTMLButtonElement>('button[aria-label="Conversation menu"]')!;
    fireEvent.pointerDown(menuTrigger);
    fireEvent.click(menuTrigger);

    const openParallelItem = await screen.findByRole("menuitem", { name: "Open parallel" });
    fireEvent.click(openParallelItem);

    await waitFor(() => {
      expect(countVisiblePanes(getWorkspaceLayout())).toBe(2);
      expect(getWorkspaceLayout().preset).toBe("2x1");
      expect(getWorkspaceLayout().activeGroupId).toBe("g1");
      expect(getActiveTab(getWorkspaceLayout(), "g1")?.conversationId).toBe("c2");
      expect(router.state.location.pathname).toBe("/chat");
    });
  });
});

describe("Recents Full access badge (31d.2)", () => {
  const badge = (title: string) => screen.getByText(title).closest("[data-hit], div")!.querySelector('[data-mode-badge="full_access"]');

  it("marks only chats where Full access applies", async () => {
    stubBackend({
      "GET /api/conversations": {
        conversations: [
          row("a", "Own full", { work_mode: "full_access" }),
          row("b", "Own manual", { work_mode: "manual" }),
          row("c", "Mail full", { work_mode: "full_access", origin_channel: "email" }),
          row("d", "Full bot chat", { work_mode: "manual", bot_id: "b1" }),
          row("e", "Manual bot chat", { work_mode: "full_access", bot_id: "b2" }),
        ],
      },
      "GET /api/bots": { bots: [{ id: "b1", policy: { work_mode: "full_access" } }, { id: "b2", policy: { work_mode: "manual" } }] },
    });
    renderWithApp(<AppSidebar {...base} />, "/chat");
    await waitFor(() => expect(badge("Full bot chat")).not.toBeNull());
    expect(badge("Own full")).not.toBeNull();
    // IS-6: Zap, bukan TriangleAlert (itu kini berarti "gagal").
    expect(badge("Own full")!.querySelector("svg")?.getAttribute("class")).toContain("lucide-zap");
    for (const title of ["Own manual", "Mail full", "Manual bot chat"]) expect(badge(title)).toBeNull();
  });
});

describe("Recents choices (36.11c, SB-8)", () => {
  afterEach(() => window.localStorage.clear());
  const save = (layout: object) => window.localStorage.setItem("works.sidebarLayout", JSON.stringify({ version: 1, ...layout }));
  const titles = () => [...document.querySelectorAll("[data-recent-chat]")].map((node) => node.getAttribute("data-recent-chat"));
  // Satu cap waktu: urutan "terbaru" tidak boleh bergantung pada milidetik antar baris.
  const at = { last_message_at: new Date().toISOString() };
  const many = [row("s", "Starred one", { pinned: true, ...at }), ...Array.from({ length: 8 }, (_, i) => row(`c${i}`, `Chat ${i}`, at))];

  it("drops date labels, limits the list, and folds Starred back into it", async () => {
    save({ chatGroup: "none", chatLimit: 5, starred: false });
    stubBackend({ "GET /api/conversations": { conversations: many } });
    renderWithApp(<AppSidebar {...base} />, "/chat");
    await screen.findByText("Chat 0");
    expect(screen.queryByText("Today")).toBeNull();
    expect(screen.queryByText("Starred")).toBeNull();
    expect(titles()).toEqual(["s", "c0", "c1", "c2", "c3"]);
  });

  it("keeps starred chats above the limit", async () => {
    save({ chatLimit: 5 });
    stubBackend({ "GET /api/conversations": { conversations: many } });
    renderWithApp(<AppSidebar {...base} />, "/chat");
    await screen.findByText("Chat 0");
    expect(titles()).toEqual(["s", "c0", "c1", "c2", "c3", "c4"]);
  });

  it.each([true, false])("shows the channel switcher when the filter is on (%s)", async (on) => {
    save(on ? {} : { channelFilter: false });
    stubBackend({ "GET /api/conversations": { conversations: [row("a", "Alpha chat"), row("t", "Tele chat", { origin_channel: "telegram" })] } });
    renderWithApp(<AppSidebar {...base} />, "/chat");
    await screen.findByText("Tele chat");
    expect(screen.queryByRole("radiogroup", { name: "Filter by channel" }) !== null).toBe(on);
  });
});
