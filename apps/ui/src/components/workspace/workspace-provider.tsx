import { useCallback, useEffect, useMemo, useRef, type ReactNode } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { loadConversation, startNewConversation, useChatStore } from "@/lib/chat-store";
import {
  activateWorkspaceGroup,
  activateWorkspaceTab,
  applyWorkspacePreset,
  closeOtherWorkspaceTabs,
  closeWorkspaceTab,
  commitWorkspaceTabMru,
  cycleWorkspaceTabMru,
  dragWorkspaceTabToSplit,
  getActiveTab,
  getWorkspaceLayout,
  hadSavedWorkspaceLayout,
  moveWorkspaceTabToGroup,
  moveWorkspaceTabToSplit,
  openNewChatWorkspaceTab,
  openOrFocusWorkspaceTab,
  openWorkspaceTab,
  reloadWorkspaceLayoutFromStorage,
  reorderWorkspaceTab,
  resetWorkspaceProportions,
  resetWorkspaceStore,
  resizeWorkspaceSplit,
  resizeWorkspaceSplitDivider,
  splitWorkspaceGroup,
  swapWorkspaceGroups,
  toggleWorkspaceFillGroup,
  updateWorkspaceTabMeta,
  useWorkspaceLayout,
  wakeDormantWorkspaceTab,
  type OpenTabInput,
  type OpenTabOptions,
  type WorkspaceLayoutModel,
} from "@/lib/workspace";
import { WorkspaceActionsContext, type WorkspaceActions } from "./workspace-context";

/**
 * Mengelola sinkronisasi WorkspaceLayoutModel ↔ percakapan aktif serta pintasan Ctrl+Tab / Ctrl+Shift+Tab / Ctrl+W.
 * Dipasang di Shell utama (__root.tsx) agar tab tetap bertahan saat berpindah ke /inbox, /knowledge, /tasks, atau /settings.
 */
export function WorkspaceProvider({
  children,
  initialModel,
}: {
  children: ReactNode;
  initialModel?: WorkspaceLayoutModel;
}) {
  const layout = useWorkspaceLayout();
  const chatStore = useChatStore();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const searchC = useRouterState({
    select: (state) => (state.location.search as { c?: unknown } | undefined)?.c,
  });
  const queryConvId = typeof searchC === "string" && searchC ? searchC : undefined;

  const mountedRef = useRef(false);
  const lastActiveTabIdRef = useRef<string | null>(null);
  const prevStoreConvIdRef = useRef<string | null>(chatStore.conversationId);
  const pendingSwitchRef = useRef<{ tabId: string; targetConversationId: string | null } | null>(null);
  const mruCyclingRef = useRef(false);

  // Pulihkan state workspace dari localStorage (atau model uji) saat Shell pertama kali dipasang.
  useEffect(() => {
    if (initialModel) resetWorkspaceStore(initialModel);
    else reloadWorkspaceLayoutFromStorage();
  }, [initialModel]);

  const activeTab = getActiveTab(layout);

  // Sinkronkan deep link `/chat?c=<id>` ke tab aktif pada grup aktif.
  useEffect(() => {
    if (pathname !== "/chat" || !queryConvId) return;
    const currentActive = getActiveTab(getWorkspaceLayout());
    if (currentActive?.kind === "chat" && currentActive.conversationId === queryConvId) return;
    pendingSwitchRef.current = { tabId: "query", targetConversationId: queryConvId };
    openOrFocusWorkspaceTab({ kind: "chat", conversationId: queryConvId });
  }, [pathname, queryConvId]);

  // Saat tab `chat` aktif berubah (klik tab, Ctrl+Tab, atau tutup tab fallback MRU), muat percakapan atau kosongkan ke New chat.
  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      lastActiveTabIdRef.current = activeTab?.id ?? null;
      if (pathname === "/chat" && !queryConvId && activeTab?.kind === "chat") {
        if (activeTab.conversationId) {
          if (chatStore.conversationId !== activeTab.conversationId) {
            pendingSwitchRef.current = { tabId: activeTab.id, targetConversationId: activeTab.conversationId };
            if (chatStore.openingConversationId !== activeTab.conversationId) {
              void loadConversation(activeTab.conversationId);
            }
          }
        } else if (hadSavedWorkspaceLayout()) {
          // Layout tersimpan sengaja meninggalkan tab kosong aktif: batalkan initChat agar tidak menimpa tab baru.
          pendingSwitchRef.current = { tabId: activeTab.id, targetConversationId: null };
          startNewConversation();
        }
      }
      return;
    }

    const nextTabId = activeTab?.id ?? null;
    if (nextTabId === lastActiveTabIdRef.current) return;
    lastActiveTabIdRef.current = nextTabId;

    if (!activeTab || activeTab.kind !== "chat") return;

    if (activeTab.conversationId) {
      if (chatStore.conversationId !== activeTab.conversationId) {
        pendingSwitchRef.current = { tabId: activeTab.id, targetConversationId: activeTab.conversationId };
        if (chatStore.openingConversationId !== activeTab.conversationId) {
          void loadConversation(activeTab.conversationId);
        }
      }
    } else if (chatStore.conversationId !== null || chatStore.messages.length > 0 || chatStore.incognito) {
      pendingSwitchRef.current = { tabId: activeTab.id, targetConversationId: null };
      startNewConversation();
    }
  }, [
    activeTab,
    chatStore.conversationId,
    chatStore.incognito,
    chatStore.messages.length,
    chatStore.openingConversationId,
    pathname,
    queryConvId,
  ]);

  // Sinkronkan state `useChatStore` (id percakapan baru, judul, status working/waiting) ke tab `chat` aktif.
  useEffect(() => {
    const pending = pendingSwitchRef.current;
    if (pending) {
      if (chatStore.conversationId === pending.targetConversationId) {
        pendingSwitchRef.current = null;
      } else if (
        chatStore.openingConversationId === null &&
        chatStore.conversationId !== prevStoreConvIdRef.current
      ) {
        pendingSwitchRef.current = null;
      } else {
        prevStoreConvIdRef.current = chatStore.conversationId;
        return;
      }
    }

    const convChanged = chatStore.conversationId !== prevStoreConvIdRef.current;
    prevStoreConvIdRef.current = chatStore.conversationId;

    const currentActive = getActiveTab(getWorkspaceLayout());
    if (!currentActive || currentActive.kind !== "chat") return;

    const nextStatus = chatStore.pending ? "working" : chatStore.activeQuestion ? "waiting" : "idle";

    if (!currentActive.conversationId && chatStore.conversationId !== null) {
      updateWorkspaceTabMeta(currentActive.id, {
        conversationId: chatStore.conversationId,
        title: chatStore.activeConversation?.title?.trim() || "New chat",
        status: nextStatus,
      });
      return;
    }

    if (
      convChanged &&
      currentActive.conversationId &&
      chatStore.conversationId &&
      currentActive.conversationId !== chatStore.conversationId &&
      pathname === "/chat"
    ) {
      openOrFocusWorkspaceTab({
        kind: "chat",
        conversationId: chatStore.conversationId,
        title: chatStore.activeConversation?.title?.trim() || "New chat",
        status: nextStatus,
      });
      return;
    }

    if (currentActive.conversationId === chatStore.conversationId && chatStore.conversationId !== null) {
      const nextTitle =
        chatStore.activeConversation?.id === chatStore.conversationId
          ? chatStore.activeConversation.title?.trim() || "New chat"
          : undefined;
      updateWorkspaceTabMeta(currentActive.id, {
        ...(nextTitle ? { title: nextTitle } : {}),
        status: nextStatus,
      });
      return;
    }

    if (!currentActive.conversationId && chatStore.conversationId === null) {
      updateWorkspaceTabMeta(currentActive.id, { status: nextStatus });
    }
  }, [
    chatStore.activeConversation,
    chatStore.activeQuestion,
    chatStore.conversationId,
    chatStore.openingConversationId,
    chatStore.pending,
    pathname,
  ]);

  // Sinkronkan perubahan judul dari daftar `conversations` (mis. Rename di SidebarRecents) ke tab `chat` terkait.
  useEffect(() => {
    if (chatStore.conversations.length === 0) return;
    const byId = new Map(chatStore.conversations.map((c) => [c.id, c]));
    const snapshot = getWorkspaceLayout();
    for (const group of Object.values(snapshot.groups)) {
      for (const tab of group.tabs) {
        if (tab.kind !== "chat" || !tab.conversationId) continue;
        const row = byId.get(tab.conversationId);
        const title = row?.title?.trim();
        if (title && title !== tab.title) {
          updateWorkspaceTabMeta(tab.id, { title });
        }
      }
    }
  }, [chatStore.conversations]);

  // Pintasan keyboard workspace di `/chat`: Ctrl+Tab / Ctrl+Shift+Tab (MRU + commit saat keyup Control) dan Ctrl+W.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (pathname !== "/chat") return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;

      if (event.ctrlKey && !event.altKey && !event.metaKey && event.key === "Tab") {
        event.preventDefault();
        mruCyclingRef.current = true;
        cycleWorkspaceTabMru(event.shiftKey ? "prev" : "next");
        return;
      }

      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "w") {
        if (event.defaultPrevented) return;
        if (event.target instanceof Element && event.target.closest("[data-side-chat]")) return;
        const snapshot = getWorkspaceLayout();
        const tab = getActiveTab(snapshot);
        if (!tab) return;
        // Cegah akselerator Close Window Electron saat fokus berada di workspace /chat.
        event.preventDefault();
        if (!tab.isPinned && !tab.isPinnedHome) {
          closeWorkspaceTab(snapshot.activeGroupId, tab.id);
        }
      }
    };

    const commitMru = () => {
      if (!mruCyclingRef.current) return;
      mruCyclingRef.current = false;
      commitWorkspaceTabMru();
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === "Control") commitMru();
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", commitMru);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", commitMru);
    };
  }, [pathname]);

  const openNewChat = useCallback(
    (groupId?: string) => {
      openNewChatWorkspaceTab(groupId ? { groupId } : undefined);
      startNewConversation();
      if (pathname !== "/chat") void navigate({ to: "/chat" });
    },
    [navigate, pathname],
  );

  const openTabAction = useCallback(
    (input: OpenTabInput, options?: OpenTabOptions) => {
      openWorkspaceTab(input, options);
      if (pathname !== "/chat") void navigate({ to: "/chat" });
    },
    [navigate, pathname],
  );

  const openOrFocus = useCallback(
    (input: OpenTabInput, options?: Omit<OpenTabOptions, "dedupe">) => {
      openOrFocusWorkspaceTab(input, options);
      if (pathname !== "/chat") void navigate({ to: "/chat" });
    },
    [navigate, pathname],
  );

  const wakeTab = useCallback((groupId: string, tabId: string) => {
    wakeDormantWorkspaceTab(groupId, tabId, { activate: true });
  }, []);

  const actions = useMemo<WorkspaceActions>(
    () => ({
      openNewChat,
      openTab: openTabAction,
      openOrFocus,
      activateTab: activateWorkspaceTab,
      activateGroup: activateWorkspaceGroup,
      closeTab: closeWorkspaceTab,
      closeOtherTabs: closeOtherWorkspaceTabs,
      reorderTab: reorderWorkspaceTab,
      moveTabToGroup: moveWorkspaceTabToGroup,
      splitGroup: splitWorkspaceGroup,
      dragTabToSplit: dragWorkspaceTabToSplit,
      moveTabToSplit: moveWorkspaceTabToSplit,
      resizeSplit: resizeWorkspaceSplit,
      resizeSplitDivider: resizeWorkspaceSplitDivider,
      swapGroups: swapWorkspaceGroups,
      toggleFillGroup: toggleWorkspaceFillGroup,
      applyPreset: applyWorkspacePreset,
      resetProportions: resetWorkspaceProportions,
      wakeTab,
    }),
    [openNewChat, openOrFocus, openTabAction, wakeTab],
  );

  return <WorkspaceActionsContext.Provider value={actions}>{children}</WorkspaceActionsContext.Provider>;
}
