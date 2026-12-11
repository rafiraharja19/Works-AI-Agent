import { useEffect, useRef, useState } from "react";
import { Archive, ArchiveRestore, Pin, Trash2 } from "lucide-react";
import { notify } from "@/lib/notify";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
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
import { Spinner } from "@/components/ui/spinner";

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
  "min-h-10 rounded-lg border-hairline px-3 py-2 text-body text-foreground hover:bg-surface-2 disabled:cursor-not-allowed";

export function ChatArchiveDialog({
  open,
  onOpenChange,
  services = production,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  services?: ArchiveServices;
}) {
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
      if (startedOwner === owner.current) notify.error("Archive change failed. Try again.");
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
          <DialogTitle className="pr-10">Archived conversations</DialogTitle>
          <DialogDescription className="sr-only">Search, restore, or delete archived conversations.</DialogDescription>
          <input
            type="search"
            value={query}
            aria-label="Search archives"
            placeholder="Search archives"
            className={`${field} w-full bg-background`}
            onChange={(event) => {
              setQuery(event.target.value);
              setOffset(0);
            }}
          />
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" disabled={busy} onClick={() => setBulkTarget(false)}>
              Restore all
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => setBulkTarget(true)}>
              Archive all conversations
            </Button>
          </div>
          <p className="text-footnote text-muted-foreground">Attachments retain their 7-day retention. Upload again if expired.</p>
          <div className="min-h-0 overflow-y-auto overscroll-contain" aria-busy={loading || busy}>
            {failed && (
              <div role="alert" className="space-y-2">
                <p>History search failed. Try again.</p>
                <Button variant="secondary" onClick={refresh}>
                  Try again
                </Button>
              </div>
            )}
            {!loading && !failed && !rows.length && (
              <p className="py-6 text-center text-body text-muted-foreground">
                No archived conversations.
              </p>
            )}
            <ul className="space-y-2">
              {rows.map((row) => {
                const lamp = lampFor(row, {
                  viewingId: conversationId,
                  liveIds: liveConversationIds,
                  now: Date.now(),
                });
                const label = lamp === "generating" ? "Writing an answer" : lamp === "awaiting_input" ? "Waiting for your answer" : lamp === "unread" ? "New answer not read yet" : "Not answering";
                return (
                  <li
                    key={row.id}
                    className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl border-hairline p-2"
                    data-archive-row={row.id}
                  >
                    <ConversationStatusDot lamp={lamp} label={label} />
                    {row.pinned && (
                      <Pin
                        className="size-4 shrink-0 text-muted-foreground"
                        aria-label="Starred"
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
                      <span className="truncate">{row.title || "New chat"}</span>
                    </Button>
                    <IconButton
                      variant="secondary"
                      data-archive-action=""
                      disabled={busy}
                      label={`${"Restore"}: ${row.title || "New chat"}`}
                      onClick={() => void mutate(() => services.change(row, false))}
                    >
                      <ArchiveRestore aria-hidden="true" />
                    </IconButton>
                    <IconButton
                      variant="secondary"
                      data-archive-action=""
                      disabled={busy}
                      label={`${"Delete"}: ${row.title || "New chat"}`}
                      onClick={() => setDeleteTarget(row)}
                    >
                      <Trash2 aria-hidden="true" />
                    </IconButton>
                  </li>
                );
              })}
            </ul>
            {loading && (
              <Spinner className="py-3" />
            )}
            {hasMore && (
              <Button
                variant="secondary"
                className="mt-3 min-h-10 w-full"
                disabled={busy || loading}
                onClick={() => setOffset(rows.length)}
              >
                Load more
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
        title={bulkTarget ? "Archive all conversations" : "Restore all"}
        description={bulkTarget ? "Move all active conversations to archives. Messages and pins are kept." : "Return all archived conversations to history, including their pins."}
        confirmLabel={bulkTarget ? "Archive all conversations" : "Restore all"}
        cancelLabel="Cancel"
        onConfirm={() =>
          mutate(async () => {
            if (bulkTarget === null) return;
            const startedOwner = owner.current;
            await services.bulk(bulkTarget);
          })
        }
      />
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(value) => {
          if (!value) setDeleteTarget(null);
        }}
        title="Delete conversation?"
        description={`Conversation "${deleteTarget?.title || "New chat"}" will be permanently deleted and cannot be undone.`}
        confirmLabel="Delete"
        cancelLabel="Cancel"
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
  const [busy, setBusy] = useState(false);
  if (!conversation?.archived) return null;
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-2 rounded-xl border-hairline bg-surface-2 p-3 text-body"
      data-archive-banner=""
    >
      <Archive className="size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1">This conversation is archived</span>
      <Button
        variant="secondary"
        className="min-h-10"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void (onRestore ? onRestore() : archiveConversation(conversation, false))
            .catch(() => notify.error("Archive change failed. Try again."))
            .finally(() => setBusy(false));
        }}
      >
        Restore
      </Button>
      <p className="w-full text-footnote text-muted-foreground">Attachments retain their 7-day retention. Upload again if expired.</p>
    </div>
  );
}
