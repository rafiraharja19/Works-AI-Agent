import { runtimeStatus } from "@/lib/conversation-status";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { PromptDialog } from "@/components/ui/prompt-dialog";
import { useShortcut } from "@/hooks/use-shortcut";
import {
  activateConversationRuntime,
  activateDraftRuntime,
  draftRuntimeKey,
  getConversationRuntime,
  loadConversation,
  startNewConversation,
  useChatStore,
  useRuntimeVersion,
} from "@/lib/chat-store";
import { notify } from "@/lib/notify";
import { deleteSideChat, serverSideChatIds } from "@/lib/side-chat/store";
import { popOutWorkspaceSideChat, restorePoppedOutWorkspaceSideChat } from "@/lib/side-chat/window-bridge";
import {
  MAX_WORKSPACE_PANES,
  activateWorkspaceGroup,
  activateWorkspaceTab,
  applyWorkspacePreset,
  closeOtherWorkspaceTabs,
  closeWorkspaceTab,
  commitWorkspaceTabMru,
  countVisiblePanes,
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
  pruneWorkspaceMissingTargets,
  reloadWorkspaceLayoutFromStorage,
  renameWorkspaceTab,
  reorderWorkspaceTab,
  resetWorkspaceProportions,
  resetWorkspaceStore,
  resizeWorkspaceSplit,
  resizeWorkspaceSplitDivider,
  setWorkspaceTabColor,
  splitWorkspaceGroup,
  swapWorkspaceGroups,
  togglePinWorkspaceTab,
  toggleWorkspaceFillGroup,
  closeWorkspaceGroup,
  updateWorkspaceTabMeta,
  useWorkspaceLayout,
  wakeDormantWorkspaceTab,
  type OpenTabInput,
  type OpenTabOptions,
  type WorkspaceLayoutModel,
} from "@/lib/workspace";
import { WorkspaceActionsContext, type WorkspaceActions } from "./workspace-context";

function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target instanceof HTMLElement && target.isContentEditable) return true;
  if (target.closest("[contenteditable]")) return true;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

/**
 * Mengelola sinkronisasi WorkspaceLayoutModel ↔ percakapan aktif serta pintasan Ctrl+Tab / Ctrl+Shift+Tab / Ctrl+W.
 * Dipasang di Shell utama (__root.tsx) agar tab tetap bertahan saat berpindah ke /inbox, /memory, /tasks, atau /settings.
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
  const runtimeVersion = useRuntimeVersion();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const searchC = useRouterState({
    select: (state) => (state.location.search as { c?: unknown } | undefined)?.c,
  });
  const queryConvId = typeof searchC === "string" && searchC ? searchC : undefined;

  const initialSyncedRef = useRef(false);
  const prunedOnRestoreRef = useRef(false);
  const sawUnloadedConversationsRef = useRef(!chatStore.conversationsLoaded);
  const lastActiveTabIdRef = useRef<string | null>(null);
  const prevStoreConvIdRef = useRef<string | null>(chatStore.conversationId);
  const pendingSwitchRef = useRef<{ tabId: string; targetConversationId: string | null } | null>(null);
  const mruCyclingRef = useRef(false);
  const [renameTarget, setRenameTarget] = useState<{ groupId: string; tabId: string } | null>(null);

  const requestRenameTab = useCallback((groupId: string, tabId: string) => {
    const target = getWorkspaceLayout().groups[groupId]?.tabs.find((item) => item.id === tabId);
    if (!target) return;
    setRenameTarget({ groupId, tabId });
  }, []);


  // Closing a side chat tab deletes it on the server without asking (D-8): the Run stops and a waiting card counts as denied.
  const closeTabAction = useCallback((groupId: string, tabId: string) => {
    const target = getWorkspaceLayout().groups[groupId]?.tabs.find((item) => item.id === tabId);
    const sideChatId = target?.kind === "side-chat" ? target.sideChatId : undefined;
    if (!sideChatId) {
      closeWorkspaceTab(groupId, tabId);
      return;
    }
    closeWorkspaceTab(groupId, tabId);
    void deleteSideChat(sideChatId).catch(() => notify.error("Could not delete the side chat."));
  }, []);

  // G-9: tutup massal menghapus baris server tiap side chat yang hilang, sama dengan tutup satu tab.
  const closeOtherTabsAction = useCallback((groupId: string, keepTabId: string) => {
    const idsIn = () => new Set(Object.values(getWorkspaceLayout().groups).flatMap((g) => g.tabs.flatMap((t) => (t.kind === "side-chat" && t.sideChatId ? [t.sideChatId] : []))));
    const before = idsIn();
    closeOtherWorkspaceTabs(groupId, keepTabId, () => {
      const after = idsIn();
      for (const id of before) if (!after.has(id)) void deleteSideChat(id).catch(() => notify.error("Could not delete the side chat."));
    });
  }, []);

  const popOutSideChatTab = useCallback(async (groupId: string, tabId: string) => {
    const target = getWorkspaceLayout().groups[groupId]?.tabs.find((item) => item.id === tabId);
    if (!target) return false;
    return popOutWorkspaceSideChat(target, groupId);
  }, []);

  // Pulihkan tab `side-chat` yang di-pop out ke jendela OS saat jendelanya ditutup atau dikembalikan ke utama.
  useEffect(() => {
    const desktop = typeof window !== "undefined" ? window.works?.desktop : undefined;
    if (!desktop) return;
    const off = desktop.onSideChatWindowClosed?.((handoffId) => {
      restorePoppedOutWorkspaceSideChat(handoffId);
    });
    return () => off?.();
  }, []);

  // Pulihkan state workspace dari localStorage (atau model uji) saat Shell pertama kali dipasang.
  useEffect(() => {
    prunedOnRestoreRef.current = false;
    if (initialModel) resetWorkspaceStore(initialModel);
    else reloadWorkspaceLayoutFromStorage();
  }, [initialModel]);

  // Bersihkan tab percakapan yang targetnya sudah terhapus hanya setelah daftar percakapan bertransisi selesai dimuat dan lengkap.
  useEffect(() => {
    if (!chatStore.conversationsLoaded) {
      sawUnloadedConversationsRef.current = true;
      return;
    }
    if (prunedOnRestoreRef.current || !sawUnloadedConversationsRef.current || !chatStore.conversationsComplete) return;
    prunedOnRestoreRef.current = true;
    const existingIds = chatStore.conversations.map((conversation) => conversation.id);
    if (chatStore.conversationId && !existingIds.includes(chatStore.conversationId)) {
      existingIds.push(chatStore.conversationId);
    }
    if (queryConvId && !existingIds.includes(queryConvId)) {
      existingIds.push(queryConvId);
    }
    pruneWorkspaceMissingTargets({ conversationIds: existingIds });
    // Side chat tabs survive a restart only while the server still has their row.
    const parents = new Set(Object.values(getWorkspaceLayout().groups).flatMap((group) => group.tabs.filter((tab) => tab.kind === "side-chat" && tab.conversationId).map((tab) => tab.conversationId!)));
    void Promise.all([...parents].map((id) => serverSideChatIds(id)))
      .then((lists) => {
        if (parents.size > 0) pruneWorkspaceMissingTargets({ sideChatIds: lists.flat() });
      })
      .catch(() => undefined);
  }, [chatStore.conversationId, chatStore.conversations, chatStore.conversationsComplete, chatStore.conversationsLoaded, queryConvId]);

  const activeTab = getActiveTab(layout);

  // Sinkronkan deep link `/chat?c=<id>` ke pane aktif tanpa mengubah atau merusak pane lain (O-B, 34.17e).
  useEffect(() => {
    if (pathname !== "/chat" || !queryConvId) return;
    const currentLayout = getWorkspaceLayout();
    const activeGroup = currentLayout.groups[currentLayout.activeGroupId];
    const currentActive = getActiveTab(currentLayout);
    if (currentActive?.kind === "chat" && currentActive.conversationId === queryConvId) return;
    pendingSwitchRef.current = { tabId: "query", targetConversationId: queryConvId };
    const existingInActive = activeGroup?.tabs.find(
      (tab) => tab.kind === "chat" && tab.conversationId === queryConvId,
    );
    if (existingInActive) {
      activateWorkspaceTab(currentLayout.activeGroupId, existingInActive.id);
      return;
    }
    openWorkspaceTab(
      { kind: "chat", conversationId: queryConvId },
      { groupId: currentLayout.activeGroupId, activate: true },
    );
  }, [pathname, queryConvId]);

  // Saat tab `chat` aktif berubah (klik tab, Ctrl+Tab, atau tutup tab fallback MRU), muat percakapan atau kosongkan ke New chat.
  useEffect(() => {
    if (pathname !== "/chat") return;
    if (!initialSyncedRef.current) {
      initialSyncedRef.current = true;
      lastActiveTabIdRef.current = activeTab?.id ?? null;
      if (!queryConvId && activeTab?.kind === "chat") {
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
          startNewConversation(activeTab.id);
        }
      }
      return;
    }

    const nextTabId = activeTab?.id ?? null;
    if (nextTabId === lastActiveTabIdRef.current) return;
    lastActiveTabIdRef.current = nextTabId;

    if (!activeTab || activeTab.kind !== "chat" || activeTab.dormant === true) return;

    if (activeTab.conversationId) {
      pendingSwitchRef.current = { tabId: activeTab.id, targetConversationId: activeTab.conversationId };
      if (chatStore.conversationId !== activeTab.conversationId) {
        const existingRuntime = getConversationRuntime(activeTab.conversationId);
        if (existingRuntime.loaded || existingRuntime.live) {
          activateConversationRuntime(activeTab.conversationId);
        } else if (chatStore.openingConversationId !== activeTab.conversationId) {
          void loadConversation(activeTab.conversationId);
        }
      }
    } else {
      pendingSwitchRef.current = { tabId: activeTab.id, targetConversationId: null };
      activateDraftRuntime(activeTab.id);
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

    const nextStatus = runtimeStatus(
      { pending: chatStore.pending, activeQuestion: chatStore.activeQuestion },
      chatStore.conversations.find((c) => c.id === currentActive.conversationId),
      { viewingId: chatStore.conversationId, liveIds: chatStore.liveConversationIds, now: Date.now() },
    );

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
    chatStore.conversations,
    chatStore.liveConversationIds,
    chatStore.openingConversationId,
    chatStore.pending,
    pathname,
  ]);

  // Sinkronkan status & judul dari SEMUA runtime chat ke semua tab chat (termasuk pane tidak aktif, 34.17e).
  useEffect(() => {
    const snapshot = getWorkspaceLayout();
    const byId = new Map(chatStore.conversations.map((c) => [c.id, c]));
    for (const group of Object.values(snapshot.groups)) {
      for (const tab of group.tabs) {
        if (tab.kind !== "chat" || tab.dormant === true) continue;
        const runtime = getConversationRuntime(tab.conversationId ?? draftRuntimeKey(tab.id));
        const row = tab.conversationId ? byId.get(tab.conversationId) : undefined;
        const nextStatus = runtimeStatus(runtime, row, { viewingId: chatStore.conversationId, liveIds: chatStore.liveConversationIds, now: Date.now() });
        const runtimeTitle =
          runtime.conversation?.title?.trim() ||
          row?.title?.trim();
        updateWorkspaceTabMeta(tab.id, {
          ...(runtimeTitle && runtimeTitle !== tab.title ? { title: runtimeTitle } : {}),
          status: nextStatus,
        });
      }
    }
  }, [chatStore.conversationId, chatStore.conversations, chatStore.liveConversationIds, runtimeVersion]);

  const splitActiveTabRight = useCallback(() => {
    if (pathname !== "/chat") return;
    if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
    if (document.activeElement instanceof Element && document.activeElement.closest("[data-new-tab-menu]")) return;
    const snapshot = getWorkspaceLayout();
    const tab = getActiveTab(snapshot);
    if (tab && !tab.isPinnedHome && countVisiblePanes(snapshot) < MAX_WORKSPACE_PANES) {
      moveWorkspaceTabToSplit(snapshot.activeGroupId, tab.id, "right");
    }
  }, [pathname]);

  // Pintasan khusus `/chat`: `Ctrl+\` membelah tab aktif ke kanan, termasuk saat fokus berada di composer (`allowInInput: true`).
  useShortcut("mod+\\", splitActiveTabRight, {
    scope: "page",
    enabled: pathname === "/chat",
    allowInInput: true,
    description: "Split active tab right",
  });

  // Pintasan keyboard workspace di `/chat`: Ctrl+Tab / Ctrl+Shift+Tab, Ctrl+W, Cmd+\ (cadangan non-Mac), dan F2 (Rename tab).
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
        return;
      }

      if (event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey && (event.key === "\\" || event.code === "Backslash")) {
        if (event.target instanceof Element && event.target.closest("[data-new-tab-menu]")) return;
        const snapshot = getWorkspaceLayout();
        const tab = getActiveTab(snapshot);
        if (tab && !tab.isPinnedHome && countVisiblePanes(snapshot) < MAX_WORKSPACE_PANES) {
          event.preventDefault();
          moveWorkspaceTabToSplit(snapshot.activeGroupId, tab.id, "right");
        }
        return;
      }

      if (isEditableKeyboardTarget(event.target)) return;

      if (!event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && event.key === "F2") {
        const snapshot = getWorkspaceLayout();
        const tab = getActiveTab(snapshot);
        if (!tab) return;
        event.preventDefault();
        requestRenameTab(snapshot.activeGroupId, tab.id);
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
  }, [pathname, requestRenameTab]);

  const openNewChat = useCallback(
    (groupId?: string) => {
      const { tabId } = openNewChatWorkspaceTab(groupId ? { groupId } : undefined);
      startNewConversation(tabId ?? undefined);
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
      closeTab: closeTabAction,
      closeOtherTabs: closeOtherTabsAction,
      renameTab: renameWorkspaceTab,
      requestRenameTab,
      setTabColor: setWorkspaceTabColor,
      togglePinTab: togglePinWorkspaceTab,
      popOutSideChatTab,
      reorderTab: reorderWorkspaceTab,
      moveTabToGroup: moveWorkspaceTabToGroup,
      splitGroup: splitWorkspaceGroup,
      dragTabToSplit: dragWorkspaceTabToSplit,
      moveTabToSplit: moveWorkspaceTabToSplit,
      resizeSplit: resizeWorkspaceSplit,
      resizeSplitDivider: resizeWorkspaceSplitDivider,
      swapGroups: swapWorkspaceGroups,
      toggleFillGroup: toggleWorkspaceFillGroup,
      closeGroup: closeWorkspaceGroup,
      applyPreset: applyWorkspacePreset,
      resetProportions: resetWorkspaceProportions,
      wakeTab,
    }),
    [closeOtherTabsAction, closeTabAction, openNewChat, openOrFocus, openTabAction, popOutSideChatTab, requestRenameTab, wakeTab],
  );

  const renameTabTarget = renameTarget
    ? layout.groups[renameTarget.groupId]?.tabs.find((item) => item.id === renameTarget.tabId) ?? null
    : null;

  return (
    <WorkspaceActionsContext.Provider value={actions}>
      {children}
      <PromptDialog
        open={Boolean(renameTabTarget)}
        title="Change tab title"
        label="Tab title"
        confirmLabel="Save"
        initialValue={renameTabTarget ? renameTabTarget.customTitle || renameTabTarget.title : ""}
        onSubmit={(value) => {
          if (renameTarget && renameTabTarget) {
            const trimmed = value.trim();
            renameWorkspaceTab(
              renameTarget.groupId,
              renameTarget.tabId,
              trimmed === renameTabTarget.title ? undefined : trimmed,
            );
          }
          setRenameTarget(null);
        }}
        onCancel={() => setRenameTarget(null)}
      />
    </WorkspaceActionsContext.Provider>
  );
}
