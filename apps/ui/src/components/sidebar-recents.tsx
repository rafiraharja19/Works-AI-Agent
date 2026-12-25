import { useNavigate } from "@tanstack/react-router";
import { ChevronDown, ChevronRight, Clock, Mail, Monitor, Zap } from "lucide-react";
import { isFullAccessChat, useFullAccessBots } from "@/lib/full-access";
import { TelegramIcon, WhatsAppIcon } from "@/components/icons/channel-icons";
import { useEffect, useRef, useState } from "react";
import { isToday, isYesterday, subDays } from "date-fns";
import {
  Archive,
  Columns2,
  Download,
  MoreVertical,
  Pencil,
  Pin,
  PinOff,
  Star,
  Trash2,
} from "lucide-react";
import {
  loadConversation,
  archiveConversation,
  refreshConversationList,
  removeConversation,
  renameConversationTitle,
  startConversationStatusSync,
  toggleConversationPinned,
  useChatStore,
} from "@/lib/chat-store";
import { RecentsSkeleton } from "@/components/chat-skeletons";
import { listMessages, type ConversationRow } from "@/lib/conversations";
import { StatusIcon } from "@/components/ui/status-icon";
import { conversationState, lampFor, type ConversationLamp } from "@/lib/conversation-status";
import {
  CHANNEL_FILTERS,
  groupByChannel,
  readCollapsedChannels,
  writeCollapsedChannels,
  type ChannelGroup,
} from "@/lib/conversation-channels";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  buildConversationExport,
  downloadExport,
  type ConversationExportFormat,
} from "@/lib/chat-export";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { ChatExportDialog } from "@/components/chat-export-dialog";
import { OverlayScroll } from "@/components/ui/overlay-scroll";
import { IconButton } from "@/components/icon-button";
import { notify } from "@/lib/notify";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { UnstyledButton } from "@/components/ui/unstyled";
import { useBotTeams } from "@/lib/bot-teams-api";
import { useSidebarLayout } from "@/lib/sidebar-layout";
import { DEFAULT_TEAM_ID, openOrFocusWorkspaceTab, useActiveTeamId } from "@/lib/workspace";
import {
  CHAT_DRAG_MIME,
  clearActiveWorkspaceDrag,
  setActiveWorkspaceDrag,
} from "@/components/workspace/workspace-drag";

function groupLabel(dateIso: string | null): string {
  if (!dateIso) return "Older";
  const date = new Date(dateIso);
  if (isToday(date)) return "Today";
  if (isYesterday(date)) return "Yesterday";
  if (date > subDays(new Date(), 7)) return "Previous 7 days";
  return "Older";
}

function groupConversations(
  conversations: ConversationRow[],
): Map<string, ConversationRow[]> {
  const groups = new Map<string, ConversationRow[]>();
  for (const conversation of conversations) {
    const label = groupLabel(
      conversation.last_message_at ?? conversation.updated_at,
    );
    const bucket = groups.get(label) ?? [];
    bucket.push(conversation);
    groups.set(label, bucket);
  }
  return groups;
}

/**
 * Bagian Recents sidebar gabungan (14b.2a): daftar percakapan (Starred, grup tanggal), menu baris, Archived dan Incognito.
 * Menggantikan kolom `ChatHistorySidebar` lama; New chat dan Search ada di `AppSidebar`.
 */
function ChannelIcon({ id }: { id: ChannelGroup }) {
  // Ikon WhatsApp/Telegram buatan sendiri sudah berukuran `icon-sm`; ikon lucide diberi token yang sama.
  if (id === "whatsapp") return <WhatsAppIcon />;
  if (id === "telegram") return <TelegramIcon />;
  const Icon = { desktop: Monitor, email: Mail, automations: Clock }[id];
  return <Icon className="icon-sm shrink-0" aria-hidden="true" />;
}

function channelGroupOf(conversation: ConversationRow): ChannelGroup {
  return groupByChannel([conversation])[0]!.id;
}

/** `inline` (36.11c): digulir bersama Teams oleh sidebar, jadi tanpa area gulir sendiri. */
export function SidebarRecents({ inline = false }: { inline?: boolean }) {
  const { chatGroup, chatLimit, starred, channelFilter } = useSidebarLayout();
  const fullBots = useFullAccessBots();
  const navigate = useNavigate();
  const activeTeamId = useActiveTeamId();
  const { conversations, conversationId, liveConversationIds, conversationsLoaded } = useChatStore();
  const { teams, isFallback } = useBotTeams();
  // Team tanpa Bot tidak bisa diaktifkan lagi (35.5b): percakapan lamanya tampil di Works biasa.
  const reachable = new Set(teams.filter((team) => team.bots.length > 0).map((team) => team.id));
  const teamConversations = conversations.filter((conversation) => {
    const teamId = conversation.team_id || DEFAULT_TEAM_ID;
    if (teamId === activeTeamId) return true;
    return activeTeamId === DEFAULT_TEAM_ID && !isFallback && !reachable.has(teamId);
  });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<ConversationRow | null>(
    null,
  );
  const [exportTarget, setExportTarget] = useState<ConversationRow | null>(
    null,
  );
  const exportMenuRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const exportReturnFocusRef = useRef<HTMLButtonElement | null>(null);
  // Item menu yang membuka dialog: jangan biarkan Radix mengembalikan fokus ke pemicu menu setelah dialog terbuka.
  const menuOpensDialogRef = useRef(false);

  useEffect(() => {
    void refreshConversationList();
  }, []);
  // Lampu status berubah real time (Realtime `conversations`); kanal dibagi antar pemanggil.
  useEffect(() => startConversationStatusSync(), []);
  const lampContext = () => ({ viewingId: conversationId, liveIds: liveConversationIds, now: Date.now() });
  // Pembaca layar: umumkan hanya saat percakapan LAIN berubah jadi "jawaban siap" / "menunggu jawaban".
  const [announcement, setAnnouncement] = useState("");
  const previousLamps = useRef<Map<string, ConversationLamp>>(new Map());
  useEffect(() => {
    const next = new Map<string, ConversationLamp>();
    for (const conversation of conversations) {
      const lamp = lampFor(conversation, {
        viewingId: conversationId,
        liveIds: liveConversationIds,
        now: Date.now(),
      });
      next.set(conversation.id, lamp);
      const before = previousLamps.current.get(conversation.id);
      if (
        before === undefined ||
        before === lamp ||
        conversation.id === conversationId
      )
        continue;
      const title = conversation.title || "New chat";
      if (lamp === "unread")
        setAnnouncement(`${title}: new answer ready to read`);
      else if (lamp === "awaiting_input")
        setAnnouncement(`${title}: waiting for your answer`);
    }
    previousLamps.current = next;
  }, [conversations, conversationId, liveConversationIds]);
  const [filter, setFilter] = useState<"all" | ChannelGroup>("all");
  const [collapsed, setCollapsed] = useState<ChannelGroup[]>(
    readCollapsedChannels,
  );
  const channels = groupByChannel(teamConversations);
  // Judul kanal dan filter hanya berguna bila ada lebih dari satu kanal.
  const multiChannel = channels.length > 1;
  // Chip hanya bila lebih dari satu kanal yang punya chip (Automations tidak punya chip).
  const filterOptions = CHANNEL_FILTERS.filter(
    (entry) =>
      entry.id === "all" || channels.some((channel) => channel.id === entry.id),
  );
  const showFilter = channelFilter !== false && filterOptions.length > 2;
  const activeFilter = showFilter ? filter : "all";
  const visible =
    activeFilter === "all"
      ? teamConversations
      : teamConversations.filter(
          (conversation) => channelGroupOf(conversation) === activeFilter,
        );
  // Starred dimatikan: chat berbintang kembali ke daftar biasa.
  const inStarred = (conversation: ConversationRow) => starred !== false && conversation.pinned;
  const pinnedConversations = visible.filter(inStarred);
  const latest = chatLimit
    ? new Set(
        visible
          .filter((conversation) => !inStarred(conversation))
          .sort((a, b) => (b.last_message_at ?? b.updated_at).localeCompare(a.last_message_at ?? a.updated_at))
          .slice(0, chatLimit),
      )
    : null;
  const toggleChannel = (id: ChannelGroup) =>
    setCollapsed((current) => {
      const next = current.includes(id)
        ? current.filter((entry) => entry !== id)
        : [...current, id];
      writeCollapsedChannels(next);
      return next;
    });
  const groupOrder = [
    "Today",
    "Yesterday",
    "Previous 7 days",
    "Older",
  ];
  const startEdit = (conversation: ConversationRow) => {
    setEditingId(conversation.id);
    setEditValue(conversation.title ?? "");
  };
  const commitEdit = async () => {
    if (!editingId) return;
    const title = editValue.trim();
    if (title) await renameConversationTitle(editingId, title);
    setEditingId(null);
  };
  const handleDelete = () => {
    if (!deleteTarget) return;
    // Daftar sudah diperbarui secara optimistic oleh store: dialog tidak perlu menunggu jaringan
    // (jika tidak, tombol Hapus tetap nonaktif dan penghapusan berikutnya tidak bisa dikonfirmasi).
    void removeConversation(deleteTarget.id).catch(() =>
      notify.error("Could not delete the conversation. Try again."),
    );
  };
  const openExport = (conversation: ConversationRow) => {
    menuOpensDialogRef.current = true;
    exportReturnFocusRef.current =
      exportMenuRefs.current[conversation.id] ?? null;
    setExportTarget(conversation);
  };
  // `indent`: baris di bawah judul kanal menjorok 28px (mockup `.chat`).
  const renderConversation = (
    conversation: ConversationRow,
    indent = false,
  ) => {
    const lamp = lampFor(conversation, lampContext());
    return (
      <div
        key={conversation.id}
        draggable={editingId !== conversation.id}
        data-recent-chat={conversation.id}
        onDragStart={(event) => {
          const title = conversation.title || "New chat";
          setActiveWorkspaceDrag({ kind: "chat", conversationId: conversation.id, title });
          event.dataTransfer.effectAllowed = "copyMove";
          event.dataTransfer.setData(CHAT_DRAG_MIME, conversation.id);
          event.dataTransfer.setData("text/plain", title);
        }}
        onDragEnd={clearActiveWorkspaceDrag}
        className={`group/history-row flex min-h-[30px] items-center gap-1.5 rounded-control ${indent ? "pl-7 pr-2.5" : "px-2.5"} py-0 text-callout transition-colors ${conversation.id === conversationId ? "bg-shell-selected text-foreground" : lamp === "unread" ? "text-foreground hover:bg-shell-hover" : "text-muted-foreground hover:bg-shell-hover hover:text-foreground"}`}
      >
        {editingId === conversation.id ? (
          <input
            autoFocus
            aria-label="Rename conversation"
            value={editValue}
            onChange={(event) => setEditValue(event.target.value)}
            onBlur={() => void commitEdit()}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void commitEdit();
              }
              if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                setEditingId(null);
              }
            }}
            className="min-h-8 min-w-0 flex-1 rounded-lg border border-accent bg-background px-2 py-1 text-body text-foreground"
          />
        ) : (
          <UnstyledButton
            type="button"
            onClick={() => {
              openOrFocusWorkspaceTab({
                kind: "chat",
                conversationId: conversation.id,
                title: conversation.title || "New chat",
              });
              void navigate({ to: "/chat" });
              void loadConversation(conversation.id);
            }}
            aria-current={
              conversation.id === conversationId ? "page" : undefined
            }
            className={`min-h-6 min-w-0 flex-1 truncate py-0.5 text-left${lamp === "unread" ? " font-semibold" : ""}`}
          >
            {conversation.title || "New chat"}
            {conversation.forked_from_id ? (
              <span className="ml-2 rounded border-hairline px-1 text-caption text-muted-foreground">
                Branch
              </span>
            ) : null}
          </UnstyledButton>
        )}
        {isFullAccessChat(conversation, fullBots) && (
          <span role="img" aria-label="Full access" title="Full access" data-mode-badge="full_access" className="inline-flex flex-none rounded-full bg-status-warning-bg px-1.5 py-px text-status-warning-text">
            <Zap className="icon-sm" aria-hidden />
          </span>
        )}
        <StatusIcon state={conversationState(conversation, lampContext())} data-conv-dot={lamp} />
        {editingId !== conversation.id && (
          <div className="flex w-8 shrink-0 items-center gap-0.5 overflow-hidden opacity-100 transition-[width,opacity] [@media(hover:hover)]:pointer-events-none [@media(hover:hover)]:w-0 [@media(hover:hover)]:opacity-0 group-hover/history-row:pointer-events-auto group-hover/history-row:w-8 group-hover/history-row:opacity-100 group-focus-within/history-row:pointer-events-auto group-focus-within/history-row:w-8 group-focus-within/history-row:opacity-100">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <IconButton
                  ref={(node) => {
                    exportMenuRefs.current[conversation.id] = node;
                  }}
                  label="Conversation menu"
                  size={28}
                >
                  <MoreVertical className="size-4" />
                </IconButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                data-chat-history-menu=""
                align="end"
                onCloseAutoFocus={(event) => {
                  if (!menuOpensDialogRef.current) return;
                  menuOpensDialogRef.current = false;
                  event.preventDefault();
                }}
              >
                <DropdownMenuItem
                  onClick={() =>
                    void toggleConversationPinned(
                      conversation.id,
                      !conversation.pinned,
                    )
                  }
                >
                  {conversation.pinned ? (
                    <PinOff aria-hidden="true" />
                  ) : (
                    <Pin aria-hidden="true" />
                  )}
                  {conversation.pinned ? "Unstar" : "Star"}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => startEdit(conversation)}
                >
                  <Pencil aria-hidden="true" />
                  Rename conversation
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => openExport(conversation)}
                >
                  <Download aria-hidden="true" />
                  Export conversation
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => {
                    openOrFocusWorkspaceTab(
                      {
                        kind: "chat",
                        conversationId: conversation.id,
                        title: conversation.title || "New chat",
                      },
                      { openParallel: true },
                    );
                    void navigate({ to: "/chat" });
                    void loadConversation(conversation.id);
                  }}
                >
                  <Columns2 aria-hidden="true" />
                  Open parallel
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => void archiveConversation(conversation, true)}
                >
                  <Archive aria-hidden="true" />
                  Archive
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => {
                    menuOpensDialogRef.current = true;
                    setDeleteTarget(conversation);
                  }}
                  className="text-destructive-text focus:bg-status-danger-bg focus:text-destructive-text"
                >
                  <Trash2 aria-hidden="true" />
                  Delete conversation
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </div>
    );
  };

  const list = (
    <>
        {conversations.length === 0 && !conversationsLoaded ? (
          <RecentsSkeleton />
        ) : teamConversations.length === 0 ? (
          <p className="py-6 text-center text-footnote text-muted-foreground">
            {conversations.length === 0 ? "No conversations yet." : "No conversations in this team yet."}
          </p>
        ) : (
          <>
            {pinnedConversations.length > 0 && (
              <div>
                <p className="flex items-center gap-1.5 px-2.5 pb-1 pt-2.5 text-footnote text-muted-foreground">
                  <Star className="icon-sm shrink-0" aria-hidden="true" />
                  Starred
                </p>
                <div className="space-y-0.5">
                  {pinnedConversations.map((conversation) =>
                    renderConversation(conversation),
                  )}
                </div>
              </div>
            )}
            {showFilter && (
              // Lengket saat daftar digulir; latar sidebar menutup baris di bawahnya.
              <div className="sticky top-0 z-(--z-raised) bg-shell">
                <SegmentedControl
                  label="Filter by channel"
                  value={activeFilter}
                  onChange={setFilter}
                  options={filterOptions.map((entry) => ({
                    value: entry.id,
                    label: entry.label,
                    icon: entry.id === "all" ? undefined : <ChannelIcon id={entry.id} />,
                  }))}
                  className="mb-1.5 mt-0.5 flex"
                />
              </div>
            )}
            {(multiChannel && activeFilter === "all"
              ? channels
              : groupByChannel(visible)
            ).map((channel) => {
              const rows = channel.rows.filter(
                (conversation) => !inStarred(conversation) && (!latest || latest.has(conversation)),
              );
              if (rows.length === 0) return null;
              const groups = chatGroup === "none" ? new Map([["", rows]]) : groupConversations(rows);
              const grouped = multiChannel && activeFilter === "all";
              const isCollapsed = grouped && collapsed.includes(channel.id);
              return (
                <section key={channel.id} data-channel-group={channel.id}>
                  {multiChannel && activeFilter === "all" ? (
                    <UnstyledButton
                      type="button"
                      aria-expanded={!isCollapsed}
                      onClick={() => toggleChannel(channel.id)}
                      className="flex w-full items-center gap-2 rounded-control px-2.5 py-1.5 text-left text-footnote text-muted-foreground hover:bg-shell-hover"
                    >
                      {isCollapsed ? (
                        <ChevronRight className="icon-sm" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="icon-sm" aria-hidden="true" />
                      )}
                      <ChannelIcon id={channel.id} />
                      <span className="min-w-0 flex-1 truncate">
                        {channel.label}
                      </span>
                      <span>{rows.length}</span>
                    </UnstyledButton>
                  ) : null}
                  {isCollapsed
                    ? null
                    : [...groupOrder, ""]
                        .filter((label) => groups.has(label))
                        .map((label) => (
                          <div key={label}>
                            {label ? (
                              <p className={`pb-0.5 pr-2.5 pt-1 text-caption text-muted-foreground ${grouped ? "pl-7" : "pl-2.5"}`}>
                                {label}
                              </p>
                            ) : null}
                            <div className="space-y-0.5">
                              {groups
                                .get(label)!
                                .map((conversation) =>
                                  renderConversation(conversation, grouped),
                                )}
                            </div>
                          </div>
                        ))}
                </section>
              );
            })}
          </>
        )}
    </>
  );

  return (
    <div data-sidebar-recents="" className={inline ? "flex shrink-0 flex-col" : "flex min-h-0 flex-1 flex-col"}>
      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>
      {inline ? (
        <div className="space-y-0.5 px-3 pb-4">{list}</div>
      ) : (
        <OverlayScroll className="space-y-0.5 px-3 pb-4" deps={`${activeTeamId}:${teamConversations.length}`}>
          {list}
        </OverlayScroll>
      )}
      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete conversation?"
        description={`Conversation "${deleteTarget?.title || "New chat"}" will be permanently deleted and cannot be undone.`}
        confirmLabel="Delete"
        cancelLabel="Cancel"
        destructive
        onConfirm={handleDelete}
      />
      <ChatExportDialog
        open={exportTarget !== null}
        onOpenChange={(open) => !open && setExportTarget(null)}
        conversationId={exportTarget?.id ?? null}
        title={exportTarget?.title ?? null}
        onReturnFocus={() => exportReturnFocusRef.current?.focus()}
      />
    </div>
  );
}
