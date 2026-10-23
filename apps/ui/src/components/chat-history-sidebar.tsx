import { useEffect, useRef, useState } from "react";
import { isToday, isYesterday, subDays } from "date-fns";
import {
  EyeOff,
  Archive,
  Download,
  MoreVertical,
  PanelLeftClose,
  SquarePen,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import {
  loadConversation,
  archiveConversation,
  refreshConversationList,
  removeConversation,
  renameConversationTitle,
  startConversationStatusSync,
  startNewConversation,
  toggleConversationPinned,
  toggleIncognito,
  useChatStore,
} from "@/lib/chat-store";
import { listMessages, type ConversationRow } from "@/lib/conversations";
import { lampFor, type ConversationLamp } from "@/lib/conversation-status";
import { ConversationStatusDot } from "@/components/conversation-status-dot";
import {
  buildConversationExport,
  downloadExport,
  type ConversationExportFormat,
} from "@/lib/chat-export";
import { type Translate, useI18n } from "@/lib/i18n";
import { useModalPanelFocus } from "@/hooks/use-modal-panel-focus";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { ChatArchiveDialog } from "@/components/chat-archive-dialog";
import { ChatExportDialog } from "@/components/chat-export-dialog";
import { OverlayScroll } from "@/components/ui/overlay-scroll";
import { IconButton } from "@/components/icon-button";
import {
  sidebarFooterRow,
  sidebarRowIcon,
  sidebarRowQuiet,
} from "@/components/ui/row-classes";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

function groupLabel(dateIso: string | null, t: Translate): string {
  if (!dateIso) return t("bot.historyOlder");
  const date = new Date(dateIso);
  if (isToday(date)) return t("bot.historyToday");
  if (isYesterday(date)) return t("bot.historyYesterday");
  if (date > subDays(new Date(), 7)) return t("bot.historyThisWeek");
  return t("bot.historyOlder");
}

function groupConversations(
  conversations: ConversationRow[],
  t: Translate,
): Map<string, ConversationRow[]> {
  const groups = new Map<string, ConversationRow[]>();
  for (const conversation of conversations) {
    const label = groupLabel(conversation.last_message_at ?? conversation.updated_at, t);
    const bucket = groups.get(label) ?? [];
    bucket.push(conversation);
    groups.set(label, bucket);
  }
  return groups;
}

export function ChatHistorySidebar({
  onClose,
  onOpenSearch,
  modal,
  pinned = true,
  className = "",
}: {
  onClose: () => void;
  onOpenSearch?: () => void;
  modal: boolean;
  /** false = terbuka otomatis (hover); tombol header mengunci, bukan menutup. */
  pinned?: boolean;
  className?: string;
}) {
  const { lang, t } = useI18n();
  const toggleLabel = pinned ? t("bot.sidebarClose") : t("bot.sidebarKeepOpen");
  const { conversations, conversationId, incognito, liveConversationIds } = useChatStore();
  const sidebarRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<ConversationRow | null>(null);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [exportTarget, setExportTarget] = useState<ConversationRow | null>(null);
  const exportMenuRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const exportReturnFocusRef = useRef<HTMLButtonElement | null>(null);
  // Item menu yang membuka dialog: jangan biarkan Radix mengembalikan fokus ke pemicu menu setelah dialog terbuka.
  const menuOpensDialogRef = useRef(false);

  useEffect(() => {
    void refreshConversationList();
  }, []);
  // Lampu status berubah real time (Realtime `conversations`); kanal dibagi antar pemanggil.
  useEffect(() => startConversationStatusSync(), []);
  const lampLabels: Record<ConversationLamp, string> = {
    idle: t("bot.statusIdle"),
    generating: t("bot.statusGenerating"),
    awaiting_input: t("bot.statusAwaitingInput"),
    unread: t("bot.statusUnread"),
  };
  const lampOf = (conversation: ConversationRow): ConversationLamp =>
    lampFor(conversation, {
      viewingId: conversationId,
      liveIds: liveConversationIds,
      now: Date.now(),
    });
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
      if (before === undefined || before === lamp || conversation.id === conversationId) continue;
      const title = conversation.title || t("bot.newChatTitle");
      if (lamp === "unread") setAnnouncement(t("bot.statusAnnounceUnread", { title }));
      else if (lamp === "awaiting_input")
        setAnnouncement(t("bot.statusAnnounceAwaiting", { title }));
    }
    previousLamps.current = next;
  }, [conversations, conversationId, liveConversationIds, t]);
  useModalPanelFocus({
    active: true,
    modal,
    containerRef: sidebarRef,
    initialFocusRef: closeButtonRef,
    onClose,
  });
  const pinnedConversations = conversations.filter((conversation) => conversation.pinned);
  const unpinnedConversations = conversations.filter((conversation) => !conversation.pinned);
  const groups = groupConversations(unpinnedConversations, t);
  const groupOrder = [
    t("bot.historyToday"),
    t("bot.historyYesterday"),
    t("bot.historyThisWeek"),
    t("bot.historyOlder"),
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
    void removeConversation(deleteTarget.id).catch(() => toast.error(t("bot.deleteChatFailed")));
  };
  const openExport = (conversation: ConversationRow) => {
    menuOpensDialogRef.current = true;
    exportReturnFocusRef.current = exportMenuRefs.current[conversation.id] ?? null;
    setExportTarget(conversation);
  };
  const handleExport = async (format: ConversationExportFormat) => {
    if (!exportTarget) return;
    try {
      const rows = await listMessages(exportTarget.id);
      if (rows.length === 0) {
        toast.info(t("bot.exportConversationEmpty"));
        setExportTarget(null);
        return;
      }
      downloadExport(
        buildConversationExport(exportTarget.title || t("bot.newChatTitle"), rows, lang, format),
      );
      toast.success(t("bot.exportConversationSuccess"));
      setExportTarget(null);
    } catch {
      toast.error(t("bot.exportConversationFailed"));
    }
  };
  const renderConversation = (conversation: ConversationRow) => (
    <div
      key={conversation.id}
      className={`group/history-row flex min-h-10 items-center gap-1.5 rounded-lg px-2.5 py-1 text-sm transition-colors ${conversation.id === conversationId ? "bg-accent/10 text-foreground shadow-[inset_3px_0_0_var(--accent)]" : "text-muted-foreground hover:bg-secondary hover:text-foreground"}`}
    >
      <ConversationStatusDot lamp={lampOf(conversation)} label={lampLabels[lampOf(conversation)]} />
      {editingId === conversation.id ? (
        <input
          autoFocus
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
          className="min-h-8 min-w-0 flex-1 rounded-lg border border-accent bg-background px-2 py-1 text-sm text-foreground"
        />
      ) : (
        <button
          type="button"
          onClick={() => void loadConversation(conversation.id)}
          aria-current={conversation.id === conversationId ? "page" : undefined}
          className="min-w-0 flex-1 truncate py-1 text-left"
        >
          {conversation.title || t("bot.newChatTitle")}
          {conversation.forked_from_id ? (
            <span className="ml-2 rounded border border-border px-1 text-caption uppercase tracking-wide text-muted-foreground">
              {t("bot.treeBranchBadge")}
            </span>
          ) : null}
        </button>
      )}
      {editingId !== conversation.id && (
        <div className="flex w-[4.25rem] shrink-0 items-center gap-0.5 overflow-hidden opacity-100 transition-[width,opacity] [@media(hover:hover)]:pointer-events-none [@media(hover:hover)]:w-0 [@media(hover:hover)]:opacity-0 group-hover/history-row:pointer-events-auto group-hover/history-row:w-[4.25rem] group-hover/history-row:opacity-100 group-focus-within/history-row:pointer-events-auto group-focus-within/history-row:w-[4.25rem] group-focus-within/history-row:opacity-100">
          <IconButton
            onClick={() => void toggleConversationPinned(conversation.id, !conversation.pinned)}
            label={conversation.pinned ? t("bot.unpinChat") : t("bot.pinChat")}
            size="sm"
          >
            {conversation.pinned ? <PinOff className="size-4" /> : <Pin className="size-4" />}
          </IconButton>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <IconButton
                ref={(node) => {
                  exportMenuRefs.current[conversation.id] = node;
                }}
                label={t("bot.historyMenu")}
                size="sm"
              >
                <MoreVertical className="size-4" />
              </IconButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              data-chat-history-menu=""
              align="end"
              className="min-w-[11rem] rounded-xl p-1.5 shadow-lg"
              onCloseAutoFocus={(event) => {
                if (!menuOpensDialogRef.current) return;
                menuOpensDialogRef.current = false;
                event.preventDefault();
              }}
            >
              <DropdownMenuItem
                onClick={() => startEdit(conversation)}
                className="gap-2 rounded-lg"
              >
                <Pencil className="size-4" aria-hidden="true" />
                {t("bot.renameChat")}
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => openExport(conversation)}
                className="gap-2 rounded-lg"
              >
                <Download className="size-4" aria-hidden="true" />
                {t("bot.exportConversation")}
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => void archiveConversation(conversation, true)}
                className="gap-2 rounded-lg"
              >
                <Archive className="size-4" aria-hidden="true" />
                {t("bot.archiveChat")}
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  menuOpensDialogRef.current = true;
                  setDeleteTarget(conversation);
                }}
                className="gap-2 rounded-lg text-destructive-text focus:bg-destructive/10 focus:text-destructive-text"
              >
                <Trash2 className="size-4" aria-hidden="true" />
                {t("bot.deleteChat")}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => void toggleConversationPinned(conversation.id, !conversation.pinned)}
                className="gap-2 rounded-lg"
              >
                {conversation.pinned ? (
                  <PinOff className="size-4" aria-hidden="true" />
                ) : (
                  <Pin className="size-4" aria-hidden="true" />
                )}
                {conversation.pinned ? t("bot.unpinChat") : t("bot.pinChat")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}
    </div>
  );

  return (
    <aside
      data-chat-page=""
      ref={sidebarRef}
      role={modal ? "dialog" : undefined}
      aria-modal={modal ? "true" : undefined}
      aria-label={t("bot.history")}
      tabIndex={-1}
      className={`relative flex flex-col border-r border-border bg-card ${className}`}
    >
      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>
      <div className="flex min-h-14 items-center justify-between gap-2 border-b border-border px-4 py-3">
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <IconButton
                label={t("bot.newConversation")}
                showTooltip
                onClick={() => startNewConversation()}
              >
                <SquarePen className="size-4" aria-hidden="true" />
              </IconButton>
            </TooltipTrigger>
            <TooltipContent className="flex items-center gap-2">
              <span>{t("bot.newConversation")}</span>
              <kbd className="font-mono text-xs text-muted-foreground">
                {t("bot.shortcutNewConversationKeys")}
              </kbd>
            </TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <IconButton
                ref={closeButtonRef}
                onClick={onClose}
                label={toggleLabel}
                className="border border-accent/40 bg-accent/15 text-accent-link duration-300 [transition-timing-function:cubic-bezier(0.34,1.56,0.64,1)] hover:bg-accent/25 active:scale-90"
              >
                <PanelLeftClose className="size-4" />
              </IconButton>
            </TooltipTrigger>
            <TooltipContent>{toggleLabel}</TooltipContent>
          </Tooltip>
        </TooltipProvider>
      </div>
      <div className="px-3 pt-3 pb-2">
        <button
          type="button"
          onClick={() => startNewConversation()}
          className="flex min-h-10 w-full items-center gap-2 rounded-lg border border-dashed border-border px-3 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:border-accent hover:bg-accent/10 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <Plus className="size-4" aria-hidden="true" />
          {t("bot.newConversation")}
        </button>
      </div>
      <div className="px-3 pb-2">
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={onOpenSearch}
                aria-label={t("bot.historySearchPlaceholder")}
                className="relative flex min-h-10 w-full items-center rounded-lg border border-border bg-background py-1.5 pl-8 pr-2.5 text-left text-xs text-muted-foreground transition-colors hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                {t("bot.historySearchPlaceholder")}
              </button>
            </TooltipTrigger>
            <TooltipContent className="flex items-center gap-2">
              <span>{t("bot.shortcutSearch")}</span>
              <kbd className="font-mono text-xs text-muted-foreground">
                {t("bot.shortcutSearchKeys")}
              </kbd>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      </div>
      <OverlayScroll className="space-y-4 px-3 pb-4" deps={conversations.length}>
        {conversations.length === 0 ? (
          <p className="text-xs text-muted-foreground font-mono text-center py-6">
            {t("bot.emptyHistory")}
          </p>
        ) : (
          <>
            {pinnedConversations.length > 0 && (
              <div>
                <p className="px-2 pb-1.5 font-mono text-xs uppercase tracking-wider text-muted-foreground">
                  {t("bot.pinnedSection")}
                </p>
                <div className="space-y-1">{pinnedConversations.map(renderConversation)}</div>
              </div>
            )}
            {groupOrder
              .filter((label) => groups.has(label))
              .map((label) => (
                <div key={label}>
                  <p className="px-2 pb-1.5 font-mono text-xs uppercase tracking-wider text-muted-foreground">
                    {label}
                  </p>
                  <div className="space-y-1">{groups.get(label)!.map(renderConversation)}</div>
                </div>
              ))}
          </>
        )}
      </OverlayScroll>
      <div className="divide-y divide-border border-t border-border px-3 py-1">
        <button
          type="button"
          onClick={() => setArchiveOpen(true)}
          className={`${sidebarFooterRow} ${sidebarRowQuiet}`}
        >
          <Archive className={sidebarRowIcon} aria-hidden="true" />
          {t("bot.archiveTitle")}
        </button>
        <label
          className={`${sidebarFooterRow} ${sidebarRowQuiet} group cursor-pointer justify-between py-1`}
        >
          <span
            className={`flex min-w-0 flex-1 items-center gap-2 text-sm ${
              incognito ? "text-foreground" : "text-muted-foreground group-hover:text-foreground"
            }`}
          >
            <EyeOff className={sidebarRowIcon} aria-hidden="true" />
            {t("bot.incognitoToggle")}
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={incognito}
            onClick={() => toggleIncognito(!incognito)}
            className={`relative h-5 w-9 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 ${
              incognito ? "bg-accent" : "bg-border-strong"
            }`}
          >
            <span
              className={`absolute left-0.5 top-0.5 size-4 rounded-full bg-background shadow transition-transform ${
                incognito ? "translate-x-4" : "translate-x-0"
              }`}
            />
          </button>
        </label>
      </div>
      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={t("bot.deleteChatDialogTitle")}
        description={t("bot.deleteChatDialogDescription", {
          title: deleteTarget?.title || t("bot.newChatTitle"),
        })}
        confirmLabel={t("common.delete")}
        cancelLabel={t("common.cancel")}
        destructive
        onConfirm={handleDelete}
      />
      <ChatExportDialog
        open={exportTarget !== null}
        onOpenChange={(open) => !open && setExportTarget(null)}
        onDownload={handleExport}
        onReturnFocus={() => exportReturnFocusRef.current?.focus()}
      />
      <ChatArchiveDialog open={archiveOpen} onOpenChange={setArchiveOpen} />
    </aside>
  );
}
