// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SideChatContent } from "@/components/side-chat-content";
import { SideProposalCard } from "@/components/side-proposal-card";
import { WorkspaceTabViewport } from "@/components/workspace/workspace-tab-viewport";
import { ChatBusyError } from "@/lib/chat-sse";
import {
  ensureConversationRuntimeLoaded,
  getConversationRuntime,
  sendChatMessage,
} from "@/lib/chat-store";
import { emptyTab } from "@/lib/side-chat/model";
import { __devSeedSideChats, sendSideChat } from "@/lib/side-chat/store";
import {
  clearWindowHandoff,
  focusPoppedOutChatWindow,
  popOutWorkspaceChat,
  readWindowHandoff,
  resetPoppedOutWorkspaceSideChats,
  restorePoppedOutWorkspaceSideChat,
} from "@/lib/side-chat/window-bridge";
import {
  activateWorkspaceGroup,
  createDefaultWorkspaceLayout,
  getWorkspaceLayout,
  openTab,
  resetWorkspaceStore,
  splitGroup,
  updateWorkspaceTabMeta,
  type WorkspaceTab,
} from "@/lib/workspace";
import { routeTree } from "@/routeTree.gen";
import { stubBackend } from "@/test/render";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
Element.prototype.scrollIntoView ??= () => undefined;
Element.prototype.scrollTo ??= () => undefined;

const sendProposalMock = vi.fn();
const readConversationChatMock = vi.fn();
const streamChatMock = vi.fn();

vi.mock("@/lib/side-chat/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/side-chat/api")>()),
  sendProposal: (...args: unknown[]) => sendProposalMock(...args),
  listProposals: vi.fn(async () => []),
  listSideQueue: vi.fn(async () => []),
  listSideChatTabs: vi.fn(async () => [
    { id: "sc-1", conversation_id: "conv-1", anchor_message_id: null, title: "Side 1", messages: [] },
  ]),
}));

vi.mock("@/lib/chat/tree-api", async (orig) => ({
  ...(await orig<typeof import("@/lib/chat/tree-api")>()),
  readConversationChat: (...args: unknown[]) => readConversationChatMock(...args),
}));

vi.mock("@/lib/chat-sse", async (orig) => ({
  ...(await orig<typeof import("@/lib/chat-sse")>()),
  streamChat: (...args: unknown[]) => streamChatMock(...args),
}));

function makeConv(id: string, title: string) {
  const now = "2026-12-20T00:00:00Z";
  return { id, title, archived: false, pinned: false, updated_at: now, created_at: now };
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  resetPoppedOutWorkspaceSideChats();
  __devSeedSideChats([]);
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (q: string) => ({
      matches: q.includes("900"),
      media: q,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
  });
});

afterEach(() => {
  cleanup();
  delete (window as { works?: unknown }).works;
  clearWindowHandoff("chat-conv-parent");
  vi.unstubAllGlobals();
});

describe("Tahap 5: pop out chat tab dormant & Open in window", () => {
  it("marks origin chat tab dormant, focuses OS window on Open in window, and wakes on close", async () => {
    const openSideChatWindow = vi.fn(async () => true);
    (window as { works?: unknown }).works = { desktop: { openSideChatWindow } };

    const chatTab: WorkspaceTab = {
      id: "t-parent",
      kind: "chat",
      title: "Parent thread",
      conversationId: "conv-parent",
      isPinned: false,
      color: null,
      status: "idle",
    };
    resetWorkspaceStore(createDefaultWorkspaceLayout({ initialTab: chatTab }));

    expect(await popOutWorkspaceChat(chatTab, "g0")).toBe(true);
    expect(openSideChatWindow).toHaveBeenCalledWith("chat-conv-parent");
    expect(readWindowHandoff("chat-conv-parent")).toEqual({
      conversationId: "conv-parent",
      kind: "chat",
      title: "Parent thread",
    });

    const dormantTab = getWorkspaceLayout().groups.g0?.tabs.find((t) => t.id === "t-parent");
    expect(dormantTab?.dormant).toBe(true);

    render(<WorkspaceTabViewport tab={dormantTab!} onNewTab={vi.fn()} onWakeTab={vi.fn()} />);
    expect(document.querySelector('[data-workspace-dormant="chat"]')).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open in window" }));
    await waitFor(() => expect(openSideChatWindow).toHaveBeenCalledTimes(2));

    expect(await focusPoppedOutChatWindow(dormantTab!)).toBe(true);

    readConversationChatMock.mockResolvedValue({ tree: null, messages: [] });
    expect(restorePoppedOutWorkspaceSideChat("chat-conv-parent")).toBe(true);
    expect(getWorkspaceLayout().groups.g0?.tabs.find((t) => t.id === "t-parent")?.dormant).toBe(false);
    expect(readWindowHandoff("chat-conv-parent")).toBeNull();
  });
});

describe("Tahap 5: 409 busy feedback", () => {
  it("shows clear English busy banner when side chat receives 409 side_chat_busy", async () => {
    const busyMsg = "This side chat is already running a response. Wait for it to finish, or stop it, before sending another message.";
    streamChatMock.mockImplementation(() => ({
      [Symbol.asyncIterator]: () => ({
        next: () => Promise.reject(new ChatBusyError(busyMsg)),
      }),
    }));
    __devSeedSideChats([{ ...emptyTab("sc-1", "conv-1"), loaded: true, title: "Side 1" }]);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <SideChatContent conversationId="conv-1" sideChatId="sc-1" userName="User" />
      </QueryClientProvider>,
    );

    await act(async () => {
      await sendSideChat("sc-1", "Hello", { userName: "User" });
    });

    const banner = await waitFor(() => {
      const el = document.querySelector<HTMLElement>("[data-side-chat-busy]");
      expect(el).not.toBeNull();
      return el!;
    });
    expect(banner.textContent).toContain("already running a response");
  });

  it("sets runtime busyError on 409 conversation_busy", async () => {
    const busyMsg = "The previous answer in this conversation is still running. Wait for it to finish, or stop it, before sending another message.";
    streamChatMock.mockImplementation(() => ({
      [Symbol.asyncIterator]: () => ({
        next: () => Promise.reject(new ChatBusyError(busyMsg)),
      }),
    }));
    readConversationChatMock.mockResolvedValue({ tree: null, messages: [] });
    await ensureConversationRuntimeLoaded("conv-busy-test");
    const ok = await sendChatMessage({
      runtimeKey: "conv-busy-test",
      text: "Second message",
      userName: "User",
      errorText: "Offline",
    });
    expect(ok).toBe(false);
    expect(getConversationRuntime("conv-busy-test").busyError).toBe(busyMsg);
  });
});

describe("Tahap 5: send_to_main updates parent conversation runtime in inactive pane", () => {
  it("refreshes parent conversation runtime immediately on delivered send without touching active pane", async () => {
    const deliveredMessage = {
      id: "m-side-card-1",
      role: "user" as const,
      text: "Summary from side chat",
      createdAt: Date.now(),
      sideCard: { title: "Result", content: "Summary from side chat", files: [], side_chat_id: "sc-1", untrusted: false },
    };
    sendProposalMock.mockResolvedValue({
      proposal: {
        id: "p-1",
        side_chat_id: "sc-1",
        conversation_id: "conv-parent",
        title: "Result",
        content: "Summary",
        files: [],
        files_more: 0,
        origin: "manual",
        status: "sent",
      },
      delivered: true,
    });
    readConversationChatMock
      .mockResolvedValueOnce({ tree: null, messages: [] })
      .mockResolvedValueOnce({ tree: null, messages: [{ id: "m-other", role: "user", text: "Other msg", createdAt: Date.now() }] })
      .mockResolvedValueOnce({ tree: null, messages: [deliveredMessage] });

    let model = createDefaultWorkspaceLayout({
      initialTab: { id: "t-parent", kind: "chat", title: "Parent", conversationId: "conv-parent" },
    });
    model = splitGroup(model, "g0", "horizontal", {
      newGroupId: "g1",
      initialTab: { id: "t-other", kind: "chat", title: "Other", conversationId: "conv-other" },
      activateNewGroup: true,
    });
    model = openTab(model, { id: "t-side", kind: "side-chat", title: "Side", conversationId: "conv-parent", sideChatId: "sc-1" }, { groupId: "g1" });
    resetWorkspaceStore(model);

    await ensureConversationRuntimeLoaded("conv-parent");
    await ensureConversationRuntimeLoaded("conv-other");

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <SideProposalCard
          conversationId="conv-parent"
          proposal={{
            id: "p-1",
            side_chat_id: "sc-1",
            conversation_id: "conv-parent",
            title: "Result",
            content: "Summary",
            files: [],
            files_more: 0,
            origin: "manual",
            status: "proposed",
          }}
          onDone={vi.fn()}
        />
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(sendProposalMock).toHaveBeenCalledWith("conv-parent", "sc-1", "p-1", {
      title: "Result",
      content: "Summary",
      files: [],
    }));
    await waitFor(() =>
      expect(getConversationRuntime("conv-parent").messages.some((m) => m.id === "m-side-card-1")).toBe(true),
    );
    expect(getConversationRuntime("conv-other").messages.every((m) => m.id !== "m-side-card-1")).toBe(true);
  });
});

describe("Tahap 5: /chat?c= replace sync & deep link", () => {
  it("syncs active pane with replace, ignores inactive pane changes, and opens deep links in active pane", async () => {
    const convA = makeConv("conv-a", "Alpha");
    const convB = makeConv("conv-b", "Beta");
    const convC = makeConv("conv-c", "Gamma");
    stubBackend({
      "GET /api/conversations": { conversations: [convA, convB, convC] },
      "GET /api/conversations/conv-a": { conversation: convA },
      "GET /api/conversations/conv-b": { conversation: convB },
      "GET /api/conversations/conv-c": { conversation: convC },
    });
    readConversationChatMock.mockResolvedValue({ tree: null, messages: [] });

    let model = createDefaultWorkspaceLayout({
      initialTab: { id: "t-a", kind: "chat", title: "Alpha", conversationId: "conv-a" },
    });
    model = splitGroup(model, "g0", "horizontal", {
      newGroupId: "g1",
      initialTab: { id: "t-b", kind: "chat", title: "Beta", conversationId: "conv-b" },
      activateNewGroup: false,
    });
    resetWorkspaceStore(model);

    const history = createMemoryHistory({ initialEntries: ["/chat?c=conv-a"] });
    const router = createRouter({ routeTree, history });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );

    await waitFor(() => expect(router.state.location.searchStr).toContain("conv-a"), { timeout: 15_000 });
    const initialHistoryLength = history.length;

    // Switching active pane to g1 updates ?c=conv-b via replace (history length unchanged).
    act(() => {
      activateWorkspaceGroup("g1");
    });
    await waitFor(() => expect((router.state.location.search as { c?: string }).c).toBe("conv-b"));
    expect(history.length).toBe(initialHistoryLength);

    // Updating the inactive pane g0 does NOT change ?c=.
    act(() => {
      updateWorkspaceTabMeta("t-a", { title: "Alpha updated", status: "working" });
    });
    await waitFor(() => expect((router.state.location.search as { c?: string }).c).toBe("conv-b"));

    // Deep link /chat?c=conv-c opens conv-c in the active pane (g1) without altering g0.
    await act(async () => {
      await router.navigate({ to: "/chat", search: { c: "conv-c" } });
    });
    await waitFor(() => {
      const layout = getWorkspaceLayout();
      expect(layout.groups.g1?.tabs.some((t) => t.conversationId === "conv-c")).toBe(true);
      expect(layout.groups.g0?.tabs.some((t) => t.conversationId === "conv-a")).toBe(true);
      expect(layout.activeGroupId).toBe("g1");
    });
  }, 30_000);
});
