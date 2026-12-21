import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { listSideQueue, PROPOSAL_LIMITS, removeQueued, sideQueueKey, updateQueued, type SideProposal } from "@/lib/side-chat/api";
import { notify } from "@/lib/notify";

const FIELD = "block w-full rounded-control border-[0.5px] border-emphasis bg-background px-2.5 py-1.5 text-footnote text-foreground focus-visible:border-muted-foreground";

/** Thin bubbles above the main composer for side chat messages waiting for the main chat (D-6, V-6, V-7). They leave once the card is delivered. */
export function SideQueueBubbles({ conversationId, onDelivered }: { conversationId: string | null; onDelivered?: () => void }) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: sideQueueKey(conversationId ?? ""),
    queryFn: () => listSideQueue(conversationId as string),
    enabled: Boolean(conversationId),
    refetchInterval: (state) => ((state.state.data?.length ?? 0) > 0 ? 3000 : false),
  });
  const queued = (query.data ?? []).filter((item) => item.status === "queued");
  const seen = useRef<Set<string>>(new Set());
  const removed = useRef<Set<string>>(new Set()); // removed by the user: not a delivery
  const seenForRef = useRef<string | null>(conversationId);
  if (seenForRef.current !== conversationId) {
    seenForRef.current = conversationId;
    seen.current = new Set();
    removed.current = new Set();
  }
  useEffect(() => {
    if (!query.isSuccess) return;
    const now = new Set(queued.map((item) => item.id));
    const delivered = [...seen.current].some((id) => !now.has(id) && !removed.current.has(id));
    seen.current = now;
    if (delivered) onDelivered?.();
  });
  if (!conversationId || queued.length === 0) return null;
  const refresh = () => client.invalidateQueries({ queryKey: sideQueueKey(conversationId) });
  return (
    <div data-side-queue="" className="mb-1 space-y-1">
      {queued.map((item) => (
        <QueuedBubble key={item.id} item={item} conversationId={conversationId} onChanged={refresh} onRemoved={() => removed.current.add(item.id)} />
      ))}
    </div>
  );
}

function QueuedBubble({ item, conversationId, onChanged, onRemoved }: { item: SideProposal; conversationId: string; onChanged: () => unknown; onRemoved: () => void }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(item.title);
  const [content, setContent] = useState(item.content);
  const valid = title.trim().length > 0 && title.length <= PROPOSAL_LIMITS.title && content.trim().length > 0 && content.length <= PROPOSAL_LIMITS.content;

  const save = async () => {
    try {
      await updateQueued(conversationId, item.id, { title: title.trim(), content });
      setEditing(false);
    } catch (cause) {
      notify.error("Could not update this message.", { cause });
    }
    await onChanged();
  };
  const remove = async () => {
    try {
      await removeQueued(conversationId, item.id);
      onRemoved();
    } catch (cause) {
      notify.error("Could not remove this message.", { cause });
    }
    await onChanged();
  };

  if (editing) {
    return (
      <div data-side-queue-item="" className="space-y-1.5 rounded-xl border-[0.5px] border-border bg-surface px-3 py-2">
        <input aria-label="Title" value={title} maxLength={PROPOSAL_LIMITS.title} onChange={(event) => setTitle(event.target.value)} className={FIELD} />
        <textarea aria-label="Message" value={content} maxLength={PROPOSAL_LIMITS.content} rows={3} onChange={(event) => setContent(event.target.value)} className={`${FIELD} resize-y`} />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => { setEditing(false); setTitle(item.title); setContent(item.content); }}>Cancel</Button>
          <Button variant="primary" disabled={!valid} onClick={() => void save()}>Save</Button>
        </div>
      </div>
    );
  }
  return (
    <div data-side-queue-item="" className="flex items-center gap-2 rounded-xl border-[0.5px] border-border bg-surface px-3 py-1 text-footnote">
      <span className="min-w-0 flex-1 truncate text-muted-foreground">
        Waiting to send from side chat: <span className="text-foreground">{item.title}</span>
      </span>
      <Button variant="plain" onClick={() => setEditing(true)} aria-label={`Edit queued message ${item.title}`}>Edit</Button>
      <Button variant="plain" onClick={() => void remove()} aria-label={`Remove queued message ${item.title}`}>Remove</Button>
    </div>
  );
}
