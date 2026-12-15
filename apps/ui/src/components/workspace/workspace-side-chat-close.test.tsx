// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDefaultWorkspaceLayout, getWorkspaceLayout, openTab, resetWorkspaceStore } from "@/lib/workspace";
import { useWorkspaceActions } from "./workspace-context";
import { WorkspaceProvider } from "./workspace-provider";

const store = vi.hoisted(() => ({
  waiting: false,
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
  isWaitingForAnswer: () => store.waiting,
  deleteSideChat: store.deleteSideChat,
  serverSideChatIds: async () => ["sc-1"],
}));

function CloseButton() {
  const { closeTab } = useWorkspaceActions();
  return <button onClick={() => closeTab("g0", "t-side")}>close side</button>;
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
  store.waiting = false;
  store.deleteSideChat.mockClear();
});
afterEach(() => {
  cleanup();
  resetWorkspaceStore();
});

describe("closing a side chat tab (D-8)", () => {
  it("asks first when a permission or question is waiting, and Cancel keeps the tab", async () => {
    store.waiting = true;
    mount();
    await waitFor(() => expect(hasSide()).toBe(true));
    fireEvent.click(screen.getByText("close side"));
    expect(await screen.findByText("Delete this side chat?")).toBeTruthy();
    expect(screen.getByText(/rolled back from the main chat checkpoint/)).toBeTruthy();
    expect(hasSide()).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByText("Delete this side chat?")).toBeNull());
    expect(hasSide()).toBe(true);
    expect(store.deleteSideChat).not.toHaveBeenCalled();
  });

  it("confirming closes the tab and deletes the side chat on the server", async () => {
    store.waiting = true;
    mount();
    await waitFor(() => expect(hasSide()).toBe(true));
    fireEvent.click(screen.getByText("close side"));
    fireEvent.click(await screen.findByRole("button", { name: "Delete side chat" }));
    await waitFor(() => expect(hasSide()).toBe(false));
    expect(store.deleteSideChat).toHaveBeenCalledWith("sc-1");
  });

  it("closes without a prompt when nothing is waiting", async () => {
    mount();
    await waitFor(() => expect(hasSide()).toBe(true));
    fireEvent.click(screen.getByText("close side"));
    await waitFor(() => expect(hasSide()).toBe(false));
    expect(screen.queryByText("Delete this side chat?")).toBeNull();
    expect(store.deleteSideChat).toHaveBeenCalledWith("sc-1");
  });
});
