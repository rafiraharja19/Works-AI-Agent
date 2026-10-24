// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { ChatHistorySidebar } from "@/components/chat-history-sidebar";
import { renderWithApp, stubBackend } from "@/test/render";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

afterEach(cleanup);

describe("history column", () => {
  it("has exactly one New conversation button", async () => {
    stubBackend({ "GET /api/conversations": { conversations: [] } });
    renderWithApp(<ChatHistorySidebar modal={false} onClose={() => undefined} />, "/chat");
    await screen.findByRole("complementary", { name: "Chat history" }).catch(() => screen.findByLabelText("Chat history"));
    const buttons = screen.getAllByRole("button", { name: "New conversation" });
    expect(buttons).toHaveLength(1);
  });

  it("keeps the search entry next to it", async () => {
    stubBackend({ "GET /api/conversations": { conversations: [] } });
    renderWithApp(<ChatHistorySidebar modal={false} onClose={() => undefined} />, "/chat");
    expect(await screen.findByRole("button", { name: /search/i })).toBeTruthy();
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
    expect(source).toContain("useAppShell"); // sidebar yang dilipat tidak mengambil ruang chat
    expect(source).not.toMatch(/\(min-width: (1280|768)px\)/);
  });

  it("history sidebar source has no second New conversation control", () => {
    const history = readFileSync(new NodeURL("./chat-history-sidebar.tsx", import.meta.url), "utf8");
    expect(history.match(/startNewConversation\(\)/g)?.length).toBe(1);
  });
});
