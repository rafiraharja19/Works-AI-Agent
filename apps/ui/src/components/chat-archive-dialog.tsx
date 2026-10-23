import { useEffect, useRef, useState } from "react";
import { Archive, ArchiveRestore, Pin, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { ConversationStatusDot } from "@/components/conversation-status-dot";
import { lampFor } from "@/lib/conversation-status";
import { listArchivedConversations, type ConversationRow } from "@/lib/conversations";
import {
  archiveAllConversations,
  archiveConversation,
  loadConversation,
  removeConversation,
  useChatStore,
} from "@/lib/chat-store";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/icon-button";
import { useI18n } from "@/lib/i18n";

export type ArchiveServices = {
  list: typeof listArchivedConversations;
  change: (row: ConversationRow, archived: boolean) => Promise<ConversationRow | null>;
  bulk: (archived: boolean) => Promise<number | null>;
  remove: (id: string) => Promise<void>;
  open: (id: string) => Promise<void>;
};
const production: ArchiveServices = {
  list: listArchivedConversations,
  change: archiveConversation,
  bulk: archiveAllConversations,
  remove: removeConversation,
  open: loadConversation,
};
const field =
  "min-h-10 rounded-lg border border-border px-3 py-2 text-sm text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed";

export function ChatArchiveDialog({
  open,
  onOpenChange,
  services = production,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  services?: ArchiveServices;
}) {
  const { t } = useI18n();
  const { archiveRevision, conversationId, liveConversationIds } = useChatStore();
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<ConversationRow[]>([]);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [bulkTarget, setBulkTarget] = useState<boolean | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ConversationRow | null>(null);
  const owner = useRef("local");
  useEffect(() => {
    setOffset(0);
    setRows([]);
    setQuery("");
    setDeleteTarget(null);
    setBulkTarget(null);
    setBusy(false);
  }, [open]);
  useEffect(() => {
    setOffset(0);
    setReload((value) => value + 1);
  }, [archiveRevision]);
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    const timer = window.setTimeout(
      () => {
        void services
          .list({ offset, query })
          .then((page) => {
            if (cancelled) return;
            setRows((previous) =>
              offset === 0
                ? page.rows
                : [...new Map([...previous, ...page.rows].map((row) => [row.id, row])).values()],
            );
            setHasMore(page.hasMore);
          })
          .catch(() => {
            if (!cancelled) setFailed(true);
          })
          .finally(() => {
            if (!cancelled) setLoading(false);
          });
      },
      query ? 250 : 0,
    );
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query, offset, reload, services]);
  const refresh = () => {
    setOffset(0);
    setReload((value) => value + 1);
  };
  const mutate = async (operation: () => Promise<unknown>) => {
    if (busy) return;
    const startedOwner = owner.current;
    setBusy(true);
    try {
      await operation();
      if (startedOwner === owner.current) refresh();
    } catch {
      if (startedOwner === owner.current) toast.error(t("bot.archiveFailed"));
    } finally {
      if (startedOwner === owner.current) setBusy(false);
    }
  };
  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!value && (bulkTarget !== null || deleteTarget)) return;
          onOpenChange(value);
        }}
      >
        <DialogContent
          data-chat-archive=""
          onInteractOutside={(event) => {
            if (bulkTarget !== null || deleteTarget) event.preventDefault();
          }}
          className="flex max-h-[85dvh] min-w-0 flex-col gap-3 sm:max-w-2xl"
        >
          <DialogTitle className="pr-10">{t("bot.archiveTitle")}</DialogTitle>
          <input
            type="search"
            value={query}
            aria-label={t("bot.archiveSearch")}
            placeholder={t("bot.archiveSearch")}
            className={`${field} w-full bg-background`}
            onChange={(event) => {
              setQuery(event.target.value);
              setOffset(0);
            }}
          />
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" className="min-h-10" disabled={busy} onClick={() => setBulkTarget(false)}>
              {t("bot.restoreAll")}
            </Button>
            <Button variant="secondary" className="min-h-10" disabled={busy} onClick={() => setBulkTarget(true)}>
              {t("bot.archiveAll")}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">{t("bot.archiveRetention")}</p>
          <div className="min-h-0 overflow-y-auto overscroll-contain" aria-busy={loading || busy}>
            {failed && (
              <div role="alert" className="space-y-2">
                <p>{t("bot.historySearchError")}</p>
                <Button variant="secondary" className="min-h-10" onClick={refresh}>
                  {t("bot.historySearchRetry")}
                </Button>
              </div>
            )}
            {!loading && !failed && !rows.length && (
              <p className="py-6 text-center text-sm text-muted-foreground">
                {t("bot.archiveEmpty")}
              </p>
            )}
            <ul className="space-y-2">
              {rows.map((row) => {
                const lamp = lampFor(row, {
                  viewingId: conversationId,
                  liveIds: liveConversationIds,
                  now: Date.now(),
                });
                const label = t(
                  lamp === "generating"
                    ? "bot.statusGenerating"
                    : lamp === "awaiting_input"
                      ? "bot.statusAwaitingInput"
                      : lamp === "unread"
                        ? "bot.statusUnread"
                        : "bot.statusIdle",
                );
                return (
                  <li
                    key={row.id}
                    className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl border border-border p-2"
                    data-archive-row={row.id}
                  >
                    <ConversationStatusDot lamp={lamp} label={label} />
                    {row.pinned && (
                      <Pin
                        className="size-4 shrink-0 text-muted-foreground"
                        aria-label={t("bot.pinnedSection")}
                      />
                    )}
                    <Button
                      variant="plain"
                      className="min-h-10 min-w-0 flex-1 justify-start px-1 text-left font-normal"
                      disabled={busy}
                      onClick={() =>
                        void mutate(async () => {
                          await services.open(row.id);
                          onOpenChange(false);
                        })
                      }
                    >
                      <span className="truncate">{row.title || t("bot.newChatTitle")}</span>
                    </Button>
                    <IconButton
                      variant="secondary"
                      className="size-10"
                      disabled={busy}
                      label={`${t("bot.restoreChat")}: ${row.title || t("bot.newChatTitle")}`}
                      onClick={() => void mutate(() => services.change(row, false))}
                    >
                      <ArchiveRestore aria-hidden="true" />
                    </IconButton>
                    <IconButton
                      variant="secondary"
                      className="size-10"
                      disabled={busy}
                      label={`${t("common.delete")}: ${row.title || t("bot.newChatTitle")}`}
                      onClick={() => setDeleteTarget(row)}
                    >
                      <Trash2 aria-hidden="true" />
                    </IconButton>
                  </li>
                );
              })}
            </ul>
            {loading && (
              <p role="status" className="py-3 text-sm text-muted-foreground">
                {t("common.loading")}
              </p>
            )}
            {hasMore && (
              <Button
                variant="secondary"
                className="mt-3 min-h-10 w-full"
                disabled={busy || loading}
                onClick={() => setOffset(rows.length)}
              >
                {t("bot.archiveMore")}
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={bulkTarget !== null}
        onOpenChange={(value) => {
          if (!value) setBulkTarget(null);
        }}
        title={t(bulkTarget ? "bot.archiveAll" : "bot.restoreAll")}
        description={t(bulkTarget ? "bot.archiveAllDescription" : "bot.restoreAllDescription")}
        confirmLabel={t(bulkTarget ? "bot.archiveAll" : "bot.restoreAll")}
        cancelLabel={t("common.cancel")}
        onConfirm={() =>
          mutate(async () => {
            if (bulkTarget === null) return;
            const startedOwner = owner.current;
            const count = await services.bulk(bulkTarget);
            if (count !== null && startedOwner === owner.current)
              toast.success(t("bot.archiveBulkSuccess", { count }));
          })
        }
      />
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(value) => {
          if (!value) setDeleteTarget(null);
        }}
        title={t("bot.deleteChatDialogTitle")}
        description={t("bot.deleteChatDialogDescription", {
          title: deleteTarget?.title || t("bot.newChatTitle"),
        })}
        confirmLabel={t("common.delete")}
        cancelLabel={t("common.cancel")}
        destructive
        onConfirm={() =>
          mutate(async () => {
            if (deleteTarget) await services.remove(deleteTarget.id);
          })
        }
      />
    </>
  );
}

export function ChatArchiveBanner({
  conversation,
  onRestore,
}: {
  conversation: ConversationRow | null;
  onRestore?: () => Promise<unknown>;
}) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  if (!conversation?.archived) return null;
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-secondary p-3 text-sm"
      data-archive-banner=""
    >
      <Archive className="size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1">{t("bot.archiveBanner")}</span>
      <Button
        variant="secondary"
        className="min-h-10"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void (onRestore ? onRestore() : archiveConversation(conversation, false))
            .catch(() => toast.error(t("bot.archiveFailed")))
            .finally(() => setBusy(false));
        }}
      >
        {t("bot.restoreChat")}
      </Button>
      <p className="w-full text-xs text-muted-foreground">{t("bot.archiveRetention")}</p>
    </div>
  );
}
