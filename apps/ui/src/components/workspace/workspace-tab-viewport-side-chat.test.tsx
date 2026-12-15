// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { WorkspaceTab } from "@/lib/workspace";

vi.mock("@/components/side-chat-content", () => ({
  SideChatContent: ({ conversationId, sideChatId }: { conversationId: string; sideChatId: string }) => <p>content {conversationId}/{sideChatId}</p>,
}));
import { WorkspaceTabViewport } from "./workspace-tab-viewport";

afterEach(cleanup);
const tab = (extra: Partial<WorkspaceTab>): WorkspaceTab => ({ id: "t", kind: "side-chat", title: "Side", isPinned: false, color: null, status: "idle", ...extra }) as WorkspaceTab;

it("renders the shared side chat content for a side-chat tab", () => {
  render(<WorkspaceTabViewport tab={tab({ conversationId: "c1", sideChatId: "s1" })} onNewTab={() => undefined} onWakeTab={() => undefined} />);
  expect(screen.getByText("content c1/s1")).toBeTruthy();
  expect(document.querySelector("[data-side-chat-tab-pane='s1']")).not.toBeNull();
});

it("shows a note instead of content when the tab has no parent conversation", () => {
  render(<WorkspaceTabViewport tab={tab({ sideChatId: "s1" })} onNewTab={() => undefined} onWakeTab={() => undefined} />);
  expect(document.querySelector("[data-side-chat-missing]")).not.toBeNull();
});
