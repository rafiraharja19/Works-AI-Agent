// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { emptyTab } from "@/lib/side-chat/model";
import { __devSeedSideChats } from "@/lib/side-chat/store";
import { writeWindowHandoff } from "@/lib/side-chat/window-bridge";

vi.mock("@/components/side-chat-content", () => ({
  SideChatContent: ({ conversationId, sideChatId }: { conversationId: string; sideChatId: string }) => <p>content {conversationId}/{sideChatId}</p>,
}));
vi.mock("@/components/chat-pane-content", () => ({
  ChatPaneContent: ({ tab }: { tab: { conversationId?: string } }) => <p>chat-pane {tab.conversationId}</p>,
}));
import { SideChatWindow } from "@/components/side-chat-window";

beforeEach(() => {
  (window as unknown as { works: unknown }).works = { desktop: { setSideChatOnTop: vi.fn().mockResolvedValue(true) } };
  Object.defineProperty(window, "matchMedia", { configurable: true, value: (q: string) => ({ matches: false, media: q, addEventListener: () => undefined, removeEventListener: () => undefined }) });
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  __devSeedSideChats([]);
});

test("renders the shared content for the handed-off conversation with the new header text", () => {
  writeWindowHandoff("tab-1", { conversationId: "c1" });
  __devSeedSideChats([{ ...emptyTab("tab-1", "c1"), title: "Plan check", loaded: true }]);
  render(<SideChatWindow tabId="tab-1" />);
  expect(screen.getByText("content c1/tab-1")).toBeTruthy();
  expect(screen.getByText("Plan check")).toBeTruthy();
  expect(screen.queryByText(/nothing here is added to it/)).toBeNull();
  expect(screen.getByText(/Closing it returns this tab to the workspace/)).toBeTruthy();
});

test("without a handoff the window says the side chat is unavailable", () => {
  render(<SideChatWindow tabId="tab-9" />);
  expect(screen.getByText("This side chat is not available.")).toBeTruthy();
});

test("renders ChatPaneContent when handoff kind is chat", () => {
  writeWindowHandoff("chat-c-main", { conversationId: "c-main", kind: "chat", title: "Alpha chat" });
  render(<SideChatWindow tabId="chat-c-main" />);
  expect(screen.getByText("chat-pane c-main")).toBeTruthy();
  expect(screen.getByText("Alpha chat")).toBeTruthy();
  expect(screen.getByText(/returns this chat to the workspace/)).toBeTruthy();
});
