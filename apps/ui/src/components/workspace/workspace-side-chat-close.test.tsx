// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDefaultWorkspaceLayout, getWorkspaceLayout, openTab, resetWorkspaceStore } from "@/lib/workspace";
import { useWorkspaceActions } from "./workspace-context";
import { WorkspaceProvider } from "./workspace-provider";

const store = vi.hoisted(() => ({
  deleteSideChat: vi.fn(async () => undefined),
}));

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  useNavigate: () => vi.fn(),
  useRouterState: ({ select }: { select: (s: { location: { pathname: string; search: Record<string, unknown> } }) => unknown }) =>
    select({ location: { pathname: "/chat", search: {} } }),
}));
vi.mock("@/lib/chat-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/chat-store")>()),
  useChatStore: () => ({ conversationId: null, activeConversation: null, activeQuestion: null, openingConversationId: null, pending: false, incognito: false, messages: [], conversations: [], conversationsLoaded: false, conversationsComplete: false }),
  loadConversation: vi.fn(),
  startNewConversation: vi.fn(),
}));
vi.mock("@/lib/side-chat/store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/side-chat/store")>()),
  deleteSideChat: store.deleteSideChat,
  serverSideChatIds: async () => ["sc-1"],
}));

function CloseButton() {
  const { closeTab, closeOtherTabs } = useWorkspaceActions();
  return (
    <>
      <button onClick={() => closeTab("g0", "t-side")}>close side</button>
      <button onClick={() => closeOtherTabs("g0", "t-main")}>close others</button>
    </>
  );
}

function mount() {
  const model = openTab(createDefaultWorkspaceLayout({ initialTab: { id: "t-main", kind: "chat", title: "Main" } }), {
    id: "t-side",
    kind: "side-chat",
    title: "Side",
    conversationId: "conv-1",
    sideChatId: "sc-1",
  });
  render(
    <WorkspaceProvider initialModel={model}>
      <CloseButton />
    </WorkspaceProvider>,
  );
}
const hasSide = () => getWorkspaceLayout().groups.g0.tabs.some((t) => t.id === "t-side");

beforeEach(() => {
  store.deleteSideChat.mockClear();
});
afterEach(() => {
  cleanup();
  resetWorkspaceStore();
});

describe("closing a side chat tab (D-8, owner decision 2026-12-16: no confirmation)", () => {
  it("closes at once and deletes on the server, with no dialog", async () => {
    mount();
    await waitFor(() => expect(hasSide()).toBe(true));
    fireEvent.click(screen.getByText("close side"));
    await waitFor(() => expect(hasSide()).toBe(false));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(store.deleteSideChat).toHaveBeenCalledWith("sc-1");
  });

  it("G-9: close others deletes the server row of every side chat that goes away", async () => {
    mount();
    fireEvent.click(screen.getByText("close others"));
    await waitFor(() => expect(store.deleteSideChat).toHaveBeenCalledWith("sc-1"));
    expect(hasSide()).toBe(false);
    expect(store.deleteSideChat).toHaveBeenCalledTimes(1);
  });
});
