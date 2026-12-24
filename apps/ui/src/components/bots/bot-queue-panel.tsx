import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, X } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { Button } from "@/components/ui/button";
import { botQueueApi, type QueueEntry } from "@/lib/bot-items-api";
import { useBotTeams } from "@/lib/bot-teams-api";
import { notify } from "@/lib/notify";

export const botQueueKey = (conversationId: string) => ["bot-queue", conversationId] as const;

/** Antrean lanjutan di atas composer chat Bot (35.5b, K4). Isi ditampilkan sebagai teks biasa. */
export function BotQueuePanel({ conversationId, botId, busy }: { conversationId: string; botId: string; busy: boolean }) {
  const client = useQueryClient();
  const { teams } = useBotTeams();
  const botName = teams.flatMap((team) => team.bots).find((bot) => bot.id === botId)?.name ?? "the bot";
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const { data } = useQuery({
    queryKey: botQueueKey(conversationId),
    queryFn: () => botQueueApi.list(conversationId),
    refetchInterval: 1000,
    retry: false,
  });
  const entries: QueueEntry[] = data?.queue ?? [];
  if (entries.length === 0 && !busy) return null;
  const held = entries.some((entry) => entry.status === "held");

  const act = async (run: () => Promise<unknown>) => {
    try {
      await run();
    } catch {
      notify.error("The queue could not be updated. Nothing was lost.");
    }
    await client.invalidateQueries({ queryKey: botQueueKey(conversationId) });
  };
  const save = () => {
    const next = editing;
    if (!next?.text.trim()) return;
    setEditing(null);
    void act(() => botQueueApi.edit(conversationId, next.id, next.text));
  };

  return (
    <div data-bot-queue="" className="mx-auto flex w-full max-w-(--chat-column-width) flex-col gap-1 px-4 pb-2 text-footnote">
      {entries.length === 0 ? (
        <p className="text-muted-foreground">{`No queued follow-ups. Send now and it waits until ${botName} finishes.`}</p>
      ) : (
        <>
          <p className="text-muted-foreground">{`Queued follow-ups · sent one at a time after ${botName} finishes`}</p>
          {held ? (
            <div role="alert" className="flex items-center gap-2">
              <span className="min-w-0 flex-1 text-destructive-text">The queue is paused; nothing was lost.</span>
              <Button type="button" variant="secondary" size={28} onClick={() => void act(() => botQueueApi.release(conversationId))}>
                Send again
              </Button>
            </div>
          ) : null}
          <ul aria-label="Queued follow-ups" className="flex max-h-40 flex-col gap-1 overflow-y-auto">
            {entries.map((entry) => (
              <li key={entry.id} className="flex items-center gap-1 rounded-md border-hairline bg-surface-2 py-0.5 pl-3 pr-1">
                {editing?.id === entry.id ? (
                  <>
                    <input
                      autoFocus
                      aria-label="Edit queued follow-up"
                      maxLength={8000}
                      value={editing.text}
                      onChange={(event) => setEditing({ id: entry.id, text: event.target.value })}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" && !event.nativeEvent.isComposing) save();
                        if (event.key === "Escape") setEditing(null);
                      }}
                      className="min-w-0 flex-1 rounded-control border-hairline bg-background px-2 py-1 text-footnote text-foreground"
                    />
                    <Button type="button" variant="secondary" size={28} onClick={save}>
                      Save
                    </Button>
                  </>
                ) : (
                  <>
                    <span className="min-w-0 flex-1 truncate text-foreground">{entry.content}</span>
                    {entry.status === "sending" ? <span className="text-muted-foreground">Sending</span> : (
                      <IconButton label="Edit queued follow-up" size={28} onClick={() => setEditing({ id: entry.id, text: entry.content })} data-hit>
                        <Pencil className="icon-sm" aria-hidden="true" />
                      </IconButton>
                    )}
                  </>
                )}
                {entry.status === "sending" ? null : (
                  <IconButton label="Delete queued follow-up" size={28} onClick={() => void act(() => botQueueApi.remove(conversationId, entry.id))} data-hit>
                    <X className="icon-sm" aria-hidden="true" />
                  </IconButton>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
