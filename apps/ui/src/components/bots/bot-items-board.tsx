import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { Inbox } from "lucide-react";
import { BotAvatarContent } from "@/components/bots/bot-avatar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Select } from "@/components/ui/select";
import { ApiError } from "@/lib/api";
import { botItemsApi, type BotItem } from "@/lib/bot-items-api";
import { avatarStyle, getTeamInitials, type BotSummary, type BotTeamSummary } from "@/lib/bot-teams-api";
import { notify } from "@/lib/notify";
import { cn } from "@/lib/utils";

export const botItemsKey = (teamId: string) => ["bot-items", teamId] as const;

export function useBotItems(teamId: string, enabled: boolean) {
  return useQuery({
    queryKey: botItemsKey(teamId),
    queryFn: () => botItemsApi.list(teamId).then((data) => data.items),
    enabled,
    refetchInterval: 3000,
    retry: false,
  });
}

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

function Avatar({ bot, name }: { bot: BotSummary | undefined; name: string }) {
  const style = avatarStyle(bot?.color_from, bot?.color_to);
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-full text-caption",
        style.hasGradient ? (style.isLight ? "text-foreground" : "text-white") : "bg-surface-2 text-foreground",
      )}
      style={{ background: style.background }}
    >
      <BotAvatarContent avatar={bot} fallback={getTeamInitials(name)} />
    </span>
  );
}

function Card({ item, teamId, bot, onChanged }: { item: BotItem; teamId: string; bot: BotSummary | undefined; onChanged: () => Promise<unknown> }) {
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
    <article data-bot-item={item.id} data-status={item.status} className="flex flex-col gap-2 rounded-xl border-[0.5px] border-border bg-surface p-3">
      <div className="flex items-start gap-2">
        <Avatar bot={bot} name={item.bot_name} />
        <div className="min-w-0 flex-1">
          <h4 className="break-words text-body font-semibold text-foreground">{item.title}</h4>
          <p className="text-footnote text-muted-foreground">{`${item.bot_name} · ${when}`}</p>
        </div>
      </div>
      {question ? (
        <div className="flex flex-col gap-2">
          <p className="whitespace-pre-wrap break-words text-body text-foreground">{question.text}</p>
          {question.options.map((option, index) => (
            <Button key={option} type="button" variant="secondary" size={28} disabled={busy} onClick={() => answer({ option: index })}>
              <span className="truncate">{option}</span>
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
      {item.status === "stale" ? (
        <div className="flex gap-2">
          <Button type="button" variant="secondary" size={28} disabled={busy} onClick={() => void act(() => botItemsApi.resume(teamId, item.id))}>
            Resume
          </Button>
          <Button type="button" variant="plain" size={28} disabled={busy} onClick={() => void act(() => botItemsApi.done(teamId, item.id))}>
            Mark done
          </Button>
        </div>
      ) : null}
    </article>
  );
}

function Group({ title, items, render }: { title: string; items: BotItem[]; render: (item: BotItem) => ReactNode }) {
  if (items.length === 0) return null;
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h3 className="text-footnote font-semibold text-muted-foreground">{`${title} · ${items.length}`}</h3>
      {items.map(render)}
    </section>
  );
}

/** Papan item Bot satu Team (35.5b, K1 dan K2). Semua teks dari model dirender sebagai teks biasa. */
export function BotItemsBoard({ team, onOpenChat }: { team: BotTeamSummary; onOpenChat: () => void }) {
  const [botId, setBotId] = useState("all");
  const client = useQueryClient();
  const query = useBotItems(team.id, true);
  const refresh = () => client.invalidateQueries({ queryKey: botItemsKey(team.id) });
  const items = (query.data ?? []).filter((item) => botId === "all" || item.bot_id === botId);
  const of = (status: BotItem["status"]) => items.filter((item) => item.status === status);
  const card = (item: BotItem) => (
    <Card key={item.id} item={item} teamId={team.id} bot={team.bots.find((bot) => bot.id === item.bot_id)} onChanged={refresh} />
  );
  return (
    <div data-bot-items="" className="min-h-0 flex-1 overflow-y-auto bg-background px-4 pb-6">
      {query.isError && !query.data ? (
        <div role="alert" className="mx-auto mt-4 flex max-w-xl items-center gap-3 rounded-xl border-[0.5px] border-border bg-surface p-3 text-callout">
          <span className="min-w-0 flex-1 text-foreground">Items could not be loaded. Your bots keep running.</span>
          <Button type="button" variant="secondary" size={28} onClick={() => void query.refetch()}>
            Retry
          </Button>
        </div>
      ) : !query.data ? null : query.data.length === 0 ? (
        <EmptyState icon={Inbox} title="No items yet" action={<Button type="button" variant="secondary" size={28} onClick={onOpenChat}>Open chat</Button>}>
          When a bot in this team needs an answer or starts longer work, it shows up here.
        </EmptyState>
      ) : (
        <>
          <div className="flex justify-end py-2">
            <div className="w-52">
              <Select
                aria-label="Filter by bot"
                value={botId}
                onValueChange={setBotId}
                options={[{ value: "all", label: "All bots" }, ...team.bots.map((bot) => ({ value: bot.id, label: bot.name }))]}
              />
            </div>
          </div>
          <div className="mx-auto grid max-w-5xl grid-cols-1 items-start gap-4 min-[900px]:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-2">
              {of("needs_you").length > 0 ? <Group title="Needs you" items={of("needs_you")} render={card} /> : <p className="text-footnote text-muted-foreground">Nothing needs you.</p>}
            </div>
            <div className="flex min-w-0 flex-col gap-4">
              <Group title="Working" items={of("working")} render={card} />
              <Group title="Stale" items={of("stale")} render={card} />
              <Group title="Done" items={of("done")} render={card} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
