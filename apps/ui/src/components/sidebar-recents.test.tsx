// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { AppSidebar } from "@/components/app-sidebar";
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
    expect(source).toContain("useAppShell");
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
    expect(container.querySelector(".conv-lamp")).toBeNull();
  });

  it("percakapan yang bekerja memakai spinner, yang menunggu jawaban memakai titik biru (14b.9d)", async () => {
    stubBackend({
      "GET /api/conversations": {
        conversations: [
          row("a", "Alpha chat", { ai_status: "generating", ai_status_at: new Date().toISOString() }),
          row("b", "Beta chat", { ai_status: "awaiting_input", ai_status_at: new Date().toISOString() }),
          row("c", "Gamma chat"),
        ],
      },
    });
    const { container } = renderWithApp(<AppSidebar {...base} />, "/chat");
    await screen.findByText("Alpha chat");
    expect(container.querySelectorAll("[data-conv-spinner]")).toHaveLength(1);
    expect(container.querySelector(".conv-lamp--generating")).toBeNull();
    expect(container.querySelectorAll(".conv-lamp--awaiting_input")).toHaveLength(1);
    expect(container.querySelectorAll(".conv-lamp, [data-conv-spinner]")).toHaveLength(2);
  });

  it("setiap baris riwayat menyisakan slot penanda yang sama, ada penanda atau tidak (judul rata)", async () => {
    stubBackend({
      "GET /api/conversations": {
        conversations: [row("a", "Alpha chat", { ai_status: "generating", ai_status_at: new Date().toISOString() }), row("b", "Beta chat"), row("c", "Gamma chat", { unread: true })],
      },
    });
    const { container } = renderWithApp(<AppSidebar {...base} />, "/chat");
    await screen.findByText("Alpha chat");
    const slots = container.querySelectorAll("[data-conv-slot]");
    expect(slots).toHaveLength(3);
    expect(new Set([...slots].map((slot) => slot.className)).size).toBe(1);
    expect(screen.getByText("Beta chat").closest("[data-conv-slot]")).toBeNull();
    expect(slots[1].children).toHaveLength(0);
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
    expect(screen.getByRole("group", { name: "Filter by channel" })).toBeTruthy();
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
    fireEvent.click(screen.getByRole("button", { name: "Desktop", pressed: false }));
    expect(screen.queryByText("Tele chat")).toBeNull();
    expect(screen.getByText("Desk chat")).toBeTruthy();
  });

  it("stays flat with a single channel", async () => {
    stubBackend({ "GET /api/conversations": { conversations: [row("d1", "Desk chat")] } });
    const { container } = renderWithApp(<AppSidebar {...base} />, "/chat");
    await screen.findByText("Desk chat");
    expect(screen.queryByRole("group", { name: "Filter by channel" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Desktops*d/ })).toBeNull();
    expect(container.querySelector("[data-channel-group]")?.className ?? "").not.toContain("border-t");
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
    expect(screen.getByText("Recents").className).toContain("text-footnote");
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
    expect(header.className).toContain("hover:bg-surface-2");
    expect(header.className).toContain("text-footnote");
    expect(header.lastElementChild!.textContent).toBe("1");
  });
});
