import { createFileRoute, useNavigate, useSearch } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChatArchiveDialog } from "@/components/chat-archive-dialog";
import { CrossTeamActivityPopover } from "@/components/bots/cross-team-activity-popover";
import { ChatPaneContent, ChatPaneToolbarActions, focusActiveComposer, paneRuntimeKey } from "@/components/chat-pane-content";
import { readRailOpen, writeRailOpen } from "@/components/inspector/session-rail";
import { BotItemsBoard, useBotItems } from "@/components/bots/bot-items-board";
import { RouteError } from "@/components/route-pages";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { WorkspaceSplitView, WorkspaceTabViewport, useWorkspaceActions } from "@/components/workspace";
import { useShortcut } from "@/hooks/use-shortcut";
import { teamDisplayName, useBotTeams } from "@/lib/bot-teams-api";
import {
  abortDetachedRuns,
  getConversationRuntime,
  loadConversation,
  sendChatMessage,
  startConversationStatusSync,
  useChatStore,
} from "@/lib/chat-store";
import { getConversation, listMessages } from "@/lib/conversations";
import { useAppCommandEvent } from "@/lib/desktop-commands";
import { notify } from "@/lib/notify";
import { pluginCommandsApi } from "@/lib/plugin-commands-api";
import { openSideChatMessage, openSideChatTab } from "@/lib/side-chat/open";
import { getActiveTab, useActiveTeamId, useWorkspaceLayout } from "@/lib/workspace";

type ViewportMode = "mobile" | "medium" | "wide";

/**
 * Sidebar aplikasi (w-70 = 280 px, menempel mulai 900 px) mengambil ruang dari halaman chat, jadi breakpoint dihitung dari lebar
 * AREA chat (jendela dikurangi sidebar), bukan lebar jendela. Di bawah 900 px sidebar berupa overlay dan chat memakai seluruh lebar.
 */
const APP_SIDEBAR_PX = 280;
const wideQuery = (sidebarPx: number) => `(min-width: ${1280 + sidebarPx}px)`;
const mediumQuery = (sidebarPx: number) => `(min-width: ${768 + sidebarPx}px)`;

export function getViewportMode(sidebarPx: number = APP_SIDEBAR_PX): ViewportMode {
  if (typeof window === "undefined") return "mobile";
  if (window.matchMedia(wideQuery(sidebarPx)).matches) return "wide";
  if (window.matchMedia(mediumQuery(sidebarPx)).matches) return "medium";
  return "mobile";
}

export const Route = createFileRoute("/chat")({
  errorComponent: RouteError,
  // q = pesan awal; c = buka percakapan itu (tautan dari Inbox, notifikasi, dan riwayat tugas)
  validateSearch: (search: Record<string, unknown>): { q?: string; c?: string } => ({
    q: typeof search.q === "string" ? search.q : undefined,
    c: typeof search.c === "string" && search.c ? search.c : undefined,
  }),
  component: BotPage,
});

function BotPage() {
  const workspaceLayout = useWorkspaceLayout();
  const workspaceActions = useWorkspaceActions();
  const activeWorkspaceTab = getActiveTab(workspaceLayout);
  const isChatTab = activeWorkspaceTab?.kind === "chat" && activeWorkspaceTab.dormant !== true;
  const activeConvId =
    activeWorkspaceTab?.kind === "chat" && activeWorkspaceTab.conversationId
      ? activeWorkspaceTab.conversationId
      : undefined;
  const activePaneKey = `${workspaceLayout.activeGroupId}:${activeWorkspaceTab?.id ?? ""}:${activeWorkspaceTab?.kind ?? ""}:${activeConvId ?? ""}`;
  const { conversationId } = useChatStore();
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [railOpenByGroup, setRailOpenByGroup] = useState<Record<string, boolean>>(() => ({
    [workspaceLayout.activeGroupId]: readRailOpen(),
  }));
  const [tocSignalByGroup, setTocSignalByGroup] = useState<Record<string, number>>({});
  const [hasChaptersByGroup, setHasChaptersByGroup] = useState<Record<string, boolean>>({});
  const teamId = useActiveTeamId();
  const { teams } = useBotTeams();
  const team = teams.find((entry) => entry.id === teamId);
  const items = useBotItems(teamId, Boolean(team?.bots.length)).data;
  const hasTeamView = Boolean(team && (team.non_boss_count > 0 || items?.length));
  const [view, setView] = useState<{ teamId: string; value: "chat" | "items" }>({ teamId, value: "chat" });
  const showItems = hasTeamView && view.teamId === teamId && view.value === "items";
  const needsYou = items?.filter((item) => item.status === "needs_you").length ?? 0;
  const search = useSearch({ from: "/chat" });
  const navigate = useNavigate({ from: "/chat" });

  // Banner arsip & lampu status sidebar berbagi satu kanal polling lewat refcount.
  useEffect(() => startConversationStatusSync(), []);
  // Stream percakapan yang ditinggalkan hanya dilanjutkan selama pengguna masih di /chat.
  useEffect(() => abortDetachedRuns, []);

  // Kueri ?q= dikirim sekali ke pane aktif saat halaman dipasang.
  useEffect(() => {
    const q = search.q?.trim();
    if (!q) return;
    const active = getActiveTab(workspaceLayout);
    const runtimeKey = active?.kind === "chat" ? paneRuntimeKey(active) : undefined;
    void (async () => {
      const expanded = await pluginCommandsApi.expand(q);
      await sendChatMessage({
        runtimeKey,
        text: expanded ?? q,
        userName: "User",
        errorText: "Sorry, the local AI server is offline.",
      });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hanya saat dipasang
  }, []);

  // Sinkronisasi /chat?c= dengan percakapan pada pane aktif memakai replace (bukan push).
  // Aktivitas atau perubahan pada pane tidak aktif tidak mengubah activePaneKey sehingga URL tidak berubah.
  const prevSearchCRef = useRef<string | undefined>(search.c);
  const prevActivePaneKeyRef = useRef<string>(activePaneKey);
  useEffect(() => {
    const activeChanged = prevActivePaneKeyRef.current !== activePaneKey;
    prevSearchCRef.current = search.c;
    prevActivePaneKeyRef.current = activePaneKey;
    // Hanya sinkronkan URL saat pane/percakapan aktif benar-benar berubah;
    // saat mount awal, deep link eksternal, atau pembersihan ?c= tak dikenal, biarkan URL menang.
    if (!activeChanged) return;
    if (activeConvId === search.c) return;
    prevSearchCRef.current = activeConvId;
    void navigate({ to: "/chat", search: (prev) => ({ ...prev, c: activeConvId }), replace: true });
  }, [activeConvId, activePaneKey, navigate, search.c]);

  // Deep link ?c=<id>: muat ke pane aktif; bila tak dikenal bersihkan parameter c (replace).
  useEffect(() => {
    const c = search.c;
    if (!c || (c === conversationId && getConversationRuntime(c).loaded)) return;
    const unknown = async () => !(await getConversation(c)) && (await listMessages(c).then((m) => m.length === 0, () => true));
    void unknown().then(
      (gone) => {
        if (!gone) return loadConversation(c);
        prevSearchCRef.current = undefined;
        return navigate({ to: "/chat", search: (prev) => ({ ...prev, c: undefined }), replace: true });
      },
      () => loadConversation(c),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hanya saat parameter ?c= berubah
  }, [search.c]);

  const isRailOpenFor = useCallback(
    (groupId: string, isActive: boolean) => {
      const stored = railOpenByGroup[groupId];
      if (stored !== undefined) return stored;
      return isActive ? readRailOpen() : false;
    },
    [railOpenByGroup],
  );

  const toggleRailFor = useCallback(
    (groupId: string, isActive: boolean) => {
      setRailOpenByGroup((current) => {
        const prev = current[groupId] ?? (isActive ? readRailOpen() : false);
        const next = !prev;
        if (isActive) writeRailOpen(next);
        return { ...current, [groupId]: next };
      });
    },
    [],
  );

  const openRailFor = useCallback((groupId: string, isActive: boolean) => {
    if (isActive) writeRailOpen(true);
    setRailOpenByGroup((current) => (current[groupId] ? current : { ...current, [groupId]: true }));
  }, []);

  const openChaptersFor = useCallback((groupId: string) => {
    setTocSignalByGroup((current) => ({ ...current, [groupId]: (current[groupId] ?? 0) + 1 }));
  }, []);

  const openActiveSideChat = useCallback(async () => {
    const active = getActiveTab(workspaceLayout);
    if (!active || active.kind !== "chat") return;
    const runtime = getConversationRuntime(paneRuntimeKey(active));
    if (!runtime.conversationId || runtime.incognito) return;
    const anchor = [...runtime.messages]
      .reverse()
      .find((message) => message.role === "bot" && !message.streaming && !message.error && message.text.trim())?.id;
    if (!anchor) {
      notify.error("Send a message first so there is an answer to discuss.");
      return;
    }
    const message = openSideChatMessage(await openSideChatTab(runtime.conversationId, workspaceActions.openTab, { anchorMessageId: anchor }));
    if (message) notify.error(message);
  }, [workspaceActions.openTab, workspaceLayout]);

  useShortcut("mod+shift+a", () => setArchiveOpen(true), { allowInInput: true, description: "Archived conversations" });
  useAppCommandEvent("side-chat", () => isChatTab && void openActiveSideChat());
  useShortcut("mod+;", () => isChatTab && void openActiveSideChat(), { allowInInput: true, description: "Side chat" });
  useShortcut("/", () => focusActiveComposer(workspaceLayout.activeGroupId), {
    enabled: isChatTab,
    description: "Focus the message field",
  });

  return (
    <>
      <ChatArchiveDialog open={archiveOpen} onOpenChange={setArchiveOpen} />
      <div className="flex h-full min-h-0 w-full flex-col">
        {hasTeamView && team ? (
          <div className="flex shrink-0 items-center gap-3 border-b-[0.5px] border-border bg-background px-4 py-1">
            <h2 className="min-w-0 truncate text-callout font-semibold text-foreground">{teamDisplayName(team)}</h2>
            <SegmentedControl
              label="Team view"
              value={showItems ? "items" : "chat"}
              onChange={(value) => setView({ teamId, value })}
              options={[
                { value: "chat", label: "Chat" },
                { value: "items", label: needsYou ? `Items · ${needsYou} need you` : "Items" },
              ]}
            />
          </div>
        ) : null}
        {showItems && team ? <BotItemsBoard key={team.id} team={team} onOpenChat={() => setView({ teamId, value: "chat" })} /> : null}
        {/* Disembunyikan, bukan dilepas, supaya pane chat dan streamnya tetap hidup. */}
        <div className={showItems ? "hidden" : "flex min-h-0 flex-1 flex-col"}>
        <WorkspaceSplitView
          renderPaneActions={({ groupId, isActive, activeTab, isTopRow, isRightEdge }) => {
            const showActivity = isTopRow && isRightEdge;
            const showChatActions = Boolean(activeTab && activeTab.kind === "chat" && activeTab.dormant !== true);
            if (!showActivity && !showChatActions) return undefined;
            return (
              <>
                {showChatActions && activeTab ? (
                  <ChatPaneToolbarActions
                    tab={activeTab}
                    railOpen={isRailOpenFor(groupId, isActive)}
                    hasChapters={Boolean(hasChaptersByGroup[groupId])}
                    onToggleRail={() => toggleRailFor(groupId, isActive)}
                    onOpenRail={() => openRailFor(groupId, isActive)}
                    onOpenChapters={() => openChaptersFor(groupId)}
                  />
                ) : null}
                {showActivity ? <CrossTeamActivityPopover /> : null}
              </>
            );
          }}
          renderPaneBody={({ groupId, activeTab, isActive, visiblePanes, isFilled }) => {
            if (!activeTab || activeTab.kind !== "chat" || activeTab.dormant === true) {
              return (
                <WorkspaceTabViewport
                  tab={activeTab}
                  isActive={isActive}
                  onNewTab={() => workspaceActions.openNewChat(groupId)}
                  onWakeTab={(tabId) => workspaceActions.wakeTab(groupId, tabId)}
                />
              );
            }
            return (
              <ChatPaneContent
                key={`${groupId}:${activeTab.id}`}
                groupId={groupId}
                tab={activeTab}
                isActive={isActive}
                visiblePanes={visiblePanes}
                isFilled={isFilled}
                railOpen={isRailOpenFor(groupId, isActive)}
                onToggleRail={() => toggleRailFor(groupId, isActive)}
                onOpenRail={() => openRailFor(groupId, isActive)}
                tocOpenSignal={tocSignalByGroup[groupId] ?? 0}
                onHasChaptersChange={(has) =>
                  setHasChaptersByGroup((current) => (current[groupId] === has ? current : { ...current, [groupId]: has }))
                }
              />
            );
          }}
        />
        </div>
      </div>
    </>
  );
}
