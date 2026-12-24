// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ShortcutHelpDialog } from "@/components/shortcut-help-dialog";
import { useGlobalShortcuts } from "@/lib/desktop-commands";
import {
  countVisiblePanes,
  createDefaultWorkspaceLayout,
  getWorkspaceLayout,
  resetWorkspaceStore,
  type WorkspaceLayoutModel,
} from "@/lib/workspace";
import { WorkspaceProvider } from "./workspace-provider";

const routerMock = vi.hoisted(() => ({
  pathname: "/chat",
  navigate: vi.fn(),
}));

const chatStoreState = vi.hoisted(() => ({
  conversationId: null as string | null,
  activeConversation: null as { id: string; title: string | null } | null,
  activeQuestion: null,
  openingConversationId: null as string | null,
  pending: false,
  incognito: false,
  messages: [] as unknown[],
  liveConversationIds: [] as string[],
  conversations: [] as Array<{ id: string; title: string | null }>,
  conversationsLoaded: false,
  conversationsComplete: false,
}));

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  useNavigate: () => routerMock.navigate,
  useRouterState: ({ select }: { select: (s: { location: { pathname: string; search: Record<string, unknown> } }) => unknown }) =>
    select({ location: { pathname: routerMock.pathname, search: {} } }),
}));

vi.mock("@/lib/chat-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/chat-store")>()),
  useChatStore: () => chatStoreState,
  loadConversation: vi.fn(),
  startNewConversation: vi.fn(),
}));

function buildRestoreTestModel(): WorkspaceLayoutModel {
  return {
    version: 1,
    activeGroupId: "g0",
    preset: "1",
    filledGroupId: null,
    root: { type: "leaf", groupId: "g0" },
    groups: {
      g0: {
        id: "g0",
        activeTabId: "t-valid",
        recentTabIds: ["t-home", "t-empty", "t-deleted", "t-term", "t-valid"],
        tabs: [
          {
            id: "t-home",
            kind: "chat",
            title: "Home",
            isPinned: true,
            isPinnedHome: true,
            color: null,
            status: "idle",
          },
          {
            id: "t-empty",
            kind: "chat",
            title: "New chat",
            isPinned: false,
            color: null,
            status: "idle",
          },
          {
            id: "t-valid",
            kind: "chat",
            conversationId: "conv-valid",
            title: "Valid chat",
            isPinned: false,
            color: null,
            status: "idle",
          },
          {
            id: "t-deleted",
            kind: "chat",
            conversationId: "conv-deleted",
            title: "Deleted chat",
            isPinned: false,
            color: null,
            status: "idle",
          },
          {
            id: "t-term",
            kind: "terminal",
            shellId: "pwsh",
            title: "PowerShell",
            isPinned: false,
            color: null,
            status: "idle",
            dormant: true,
          },
        ],
      },
    },
  };
}

afterEach(() => {
  cleanup();
  routerMock.pathname = "/chat";
  routerMock.navigate.mockReset();
  chatStoreState.conversationId = null;
  chatStoreState.activeConversation = null;
  chatStoreState.openingConversationId = null;
  chatStoreState.pending = false;
  chatStoreState.incognito = false;
  chatStoreState.messages = [];
  chatStoreState.conversations = [];
  chatStoreState.conversationsLoaded = false;
  chatStoreState.conversationsComplete = false;
  resetWorkspaceStore(createDefaultWorkspaceLayout());
});

describe("WorkspaceProvider — F33-2 pruneMissingTargets saat restore", () => {
  it("tidak memangkas tab sebelum daftar percakapan selesai dimuat atau saat daftar belum lengkap", async () => {
    const model = buildRestoreTestModel();
    const { rerender } = render(
      <WorkspaceProvider initialModel={model}>
        <div />
      </WorkspaceProvider>,
    );

    expect(getWorkspaceLayout().groups.g0.tabs.map((t) => t.id)).toContain("t-deleted");

    // Fetch selesai tetapi terpotong / gagal (`conversationsComplete: false`).
    chatStoreState.conversationsLoaded = true;
    chatStoreState.conversationsComplete = false;
    chatStoreState.conversations = [{ id: "conv-valid", title: "Valid chat" }];
    rerender(
      <WorkspaceProvider initialModel={model}>
        <div />
      </WorkspaceProvider>,
    );

    expect(getWorkspaceLayout().groups.g0.tabs.map((t) => t.id)).toEqual([
      "t-home",
      "t-empty",
      "t-valid",
      "t-deleted",
      "t-term",
    ]);
  });

  it("memangkas tab percakapan terhapus hanya setelah daftar selesai & lengkap, menjaga New chat, PinnedHome, dan non-chat", async () => {
    const model = buildRestoreTestModel();
    const { rerender } = render(
      <WorkspaceProvider initialModel={model}>
        <div />
      </WorkspaceProvider>,
    );

    chatStoreState.conversationsLoaded = true;
    chatStoreState.conversationsComplete = true;
    chatStoreState.conversations = [{ id: "conv-valid", title: "Valid chat" }];
    rerender(
      <WorkspaceProvider initialModel={model}>
        <div />
      </WorkspaceProvider>,
    );

    await waitFor(() => {
      expect(getWorkspaceLayout().groups.g0.tabs.map((t) => t.id)).toEqual([
        "t-home",
        "t-empty",
        "t-valid",
        "t-term",
      ]);
    });
  });
});

function ShortcutTestHarness({
  onToggleSidebar,
  helpOpen = false,
}: {
  onToggleSidebar: () => void;
  helpOpen?: boolean;
}) {
  useGlobalShortcuts(onToggleSidebar, {
    "toggle-sidebar": "Cycle sidebar (expanded, rail, hidden)",
  });
  return (
    <div>
      <div data-composer-input="" contentEditable={true} suppressContentEditableWarning>
        hello
      </div>
      <div data-new-tab-menu="g0">
        <input data-new-tab-omnibox="" />
      </div>
      <ShortcutHelpDialog open={helpOpen} onOpenChange={() => undefined} />
    </div>
  );
}

describe("WorkspaceProvider — F33-3 Ctrl+B sidebar & Ctrl+\\ split kanan", () => {
  it("Ctrl+\\ membelah tab kanan baik saat fokus di [data-composer-input] maupun di luar input pada /chat, sedangkan Ctrl+B memutar sidebar", () => {
    const onToggleSidebar = vi.fn();
    const model: WorkspaceLayoutModel = {
      version: 1,
      activeGroupId: "g0",
      preset: "1",
      filledGroupId: null,
      root: { type: "leaf", groupId: "g0" },
      groups: {
        g0: {
          id: "g0",
          activeTabId: "t-a",
          recentTabIds: ["t-a", "t-b"],
          tabs: [
            { id: "t-a", kind: "chat", title: "Tab A", isPinned: false, color: null, status: "idle" },
            { id: "t-b", kind: "chat", title: "Tab B", isPinned: false, color: null, status: "idle" },
          ],
        },
      },
    };

    const { container, rerender } = render(
      <WorkspaceProvider initialModel={model}>
        <ShortcutTestHarness onToggleSidebar={onToggleSidebar} helpOpen={false} />
      </WorkspaceProvider>,
    );

    // Fokus di dalam composer [data-composer-input]: Ctrl+\ membelah tab ke kanan tanpa memutar sidebar.
    const composer = container.querySelector<HTMLElement>("[data-composer-input]")!;
    composer.focus();
    fireEvent.keyDown(composer, { key: "\\", code: "Backslash", ctrlKey: true });

    expect(countVisiblePanes(getWorkspaceLayout())).toBe(2);
    expect(onToggleSidebar).not.toHaveBeenCalled();

    // Ctrl+B memutar sidebar.
    fireEvent.keyDown(composer, { key: "b", code: "KeyB", ctrlKey: true });
    expect(onToggleSidebar).toHaveBeenCalledTimes(1);

    // Di luar input (fokus di omnibox [data-new-tab-menu] tidak memicu split; di luar menu memicu split ke-3).
    const omnibox = container.querySelector<HTMLInputElement>("[data-new-tab-omnibox]")!;
    omnibox.focus();
    fireEvent.keyDown(omnibox, { key: "\\", code: "Backslash", ctrlKey: true });
    expect(countVisiblePanes(getWorkspaceLayout())).toBe(2);

    omnibox.blur();
    fireEvent.keyDown(window, { key: "\\", code: "Backslash", ctrlKey: true });
    expect(countVisiblePanes(getWorkspaceLayout())).toBe(3);

    // Buka ShortcutHelpDialog setelah efek registrasi berjalan: menampilkan Ctrl+B dan satu entri Ctrl+\.
    rerender(
      <WorkspaceProvider initialModel={model}>
        <ShortcutTestHarness onToggleSidebar={onToggleSidebar} helpOpen={true} />
      </WorkspaceProvider>,
    );
    expect(screen.getByText("Cycle sidebar (expanded, rail, hidden)")).toBeTruthy();
    expect(screen.getByText("Split active tab right")).toBeTruthy();
    const kbdTexts = [...document.querySelectorAll("kbd")].map((el) => el.textContent);
    expect(kbdTexts).toContain("Ctrl+B");
    expect(kbdTexts.filter((text) => text === "Ctrl+\\")).toHaveLength(1);
  });

  it("Ctrl+B memutar sidebar di rute non-chat (/inbox) dan Ctrl+\\ tidak membelah tab", () => {
    routerMock.pathname = "/inbox";
    const onToggleSidebar = vi.fn();
    const model: WorkspaceLayoutModel = {
      version: 1,
      activeGroupId: "g0",
      preset: "1",
      filledGroupId: null,
      root: { type: "leaf", groupId: "g0" },
      groups: {
        g0: {
          id: "g0",
          activeTabId: "t-a",
          recentTabIds: ["t-a", "t-b"],
          tabs: [
            { id: "t-a", kind: "chat", title: "Tab A", isPinned: false, color: null, status: "idle" },
            { id: "t-b", kind: "chat", title: "Tab B", isPinned: false, color: null, status: "idle" },
          ],
        },
      },
    };

    render(
      <WorkspaceProvider initialModel={model}>
        <ShortcutTestHarness onToggleSidebar={onToggleSidebar} />
      </WorkspaceProvider>,
    );

    fireEvent.keyDown(window, { key: "\\", code: "Backslash", ctrlKey: true });
    expect(countVisiblePanes(getWorkspaceLayout())).toBe(1);

    fireEvent.keyDown(window, { key: "b", code: "KeyB", ctrlKey: true });
    expect(onToggleSidebar).toHaveBeenCalledTimes(1);
  });
});
