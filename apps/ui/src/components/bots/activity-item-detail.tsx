import { useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { botItemsApi, type BotItem } from "@/lib/bot-items-api";
import { notify } from "@/lib/notify";

function ago(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : formatDistanceToNow(date, { addSuffix: true });
}

/** Hanya https yang dirender sebagai tautan (server juga menolak yang lain). */
function linkLabel(link: string): string | null {
  if (!link.startsWith("https://")) return null;
  try {
    const url = new URL(link);
    const pull = url.hostname === "github.com" ? /\/pull\/(\d+)/.exec(url.pathname) : null;
    return pull ? `Pull request #${pull[1]}` : url.hostname;
  } catch {
    return null;
  }
}

/** Rincian satu Item: jawab di tempat, Resume, Mark done. Semua teks dari model dirender sebagai teks biasa. */
export function ItemDetail({
  item,
  teamId,
  onChanged,
  onOpenChat,
  children,
}: {
  item: BotItem;
  teamId: string;
  onChanged: () => Promise<unknown>;
  onOpenChat: () => void;
  children?: React.ReactNode;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const act = async (run: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    try {
      await run();
      setText("");
    } catch (error) {
      const code = error instanceof ApiError ? error.code : undefined;
      notify.error(
        code === "already_answered" ? "This question was already answered."
          : code === "queue_full" ? "The queue is full (10 messages). Try again after the bot catches up."
          : "That did not work. Try again.",
        { cause: error },
      );
    } finally {
      await onChanged();
      setBusy(false);
    }
  };
  const question = item.status === "needs_you" ? item.question : null;
  const answer = (body: { option?: number; text?: string }) =>
    void act(() => botItemsApi.answer(teamId, item.id, { question_id: question!.id, ...body }));
  const when = question ? `asked ${ago(question.asked_at)}` : `updated ${ago(item.active_at)}`;
  return (
    <div className="flex flex-col gap-2 px-2 pb-2 pt-1">
      <p className="text-footnote text-muted-foreground">{`${item.bot_name} · ${when}`}</p>
      {question ? (
        <div className="flex flex-col gap-2">
          <p className="whitespace-pre-wrap break-words text-body text-foreground">{question.text}</p>
          {question.options.map((option, index) => (
            <Button key={option} type="button" variant="secondary" size={28} className="h-auto min-h-7 justify-start whitespace-normal py-1 text-left" disabled={busy} onClick={() => answer({ option: index })}>
              <span className="min-w-0 break-words">{option}</span>
            </Button>
          ))}
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (text.trim()) answer({ text: text.trim() });
            }}
          >
            <input
              aria-label="Your own answer"
              placeholder="Or type your own answer"
              maxLength={2000}
              value={text}
              onChange={(event) => setText(event.target.value)}
              className="h-7 min-w-0 flex-1 rounded-control border-[0.5px] border-emphasis bg-background px-2.5 text-body text-foreground placeholder:text-muted-foreground"
            />
            <Button type="submit" variant="secondary" size={28} disabled={busy || !text.trim()}>
              Send
            </Button>
          </form>
        </div>
      ) : null}
      {item.links.map((link) => {
        const label = linkLabel(link);
        return label ? (
          <a key={link} href={link} target="_blank" rel="noreferrer noopener" title={link} className="w-fit text-footnote text-accent-link underline">
            {label}
          </a>
        ) : null;
      })}
      {item.queued > 0 ? <p className="text-footnote text-muted-foreground">{`${item.queued} follow-up${item.queued === 1 ? "" : "s"} queued`}</p> : null}
      <div className="flex flex-wrap gap-2">
        {children}
        {item.status === "stale" ? (
          <>
            <Button type="button" variant="secondary" size={28} disabled={busy} onClick={() => void act(() => botItemsApi.resume(teamId, item.id))}>
              Resume
            </Button>
            <Button type="button" variant="plain" size={28} disabled={busy} onClick={() => void act(() => botItemsApi.done(teamId, item.id))}>
              Mark done
            </Button>
          </>
        ) : null}
        <Button type="button" variant="plain" size={28} onClick={onOpenChat}>
          Open chat
        </Button>
      </div>
    </div>
  );
}
