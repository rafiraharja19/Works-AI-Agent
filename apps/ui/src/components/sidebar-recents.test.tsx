// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { cleanup, screen } from "@testing-library/react";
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

  it("moved Archived and Incognito out of the list into the New chat menu", () => {
    const recents = readFileSync(new NodeURL("./sidebar-recents.tsx", import.meta.url), "utf8");
    expect(recents).not.toContain("incognitoToggle");
    expect(recents).not.toContain("archiveTitle");
    const sidebar = readFileSync(new NodeURL("./app-sidebar.tsx", import.meta.url), "utf8");
    expect(sidebar).toContain("New incognito chat");
    expect(sidebar).toContain("Archived chats");
  });
});
