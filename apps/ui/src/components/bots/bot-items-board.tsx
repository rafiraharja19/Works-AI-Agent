import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { ChevronDown, ChevronRight, CircleCheck, CircleDot, CircleHelp, Clock, X, type LucideIcon } from "lucide-react";
import { BotAvatarContent } from "@/components/bots/bot-avatar";
import { IconButton } from "@/components/icon-button";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { UnstyledButton } from "@/components/ui/unstyled";
import { ApiError } from "@/lib/api";
import { botItemsApi, type BotItem, type BotItemStatus } from "@/lib/bot-items-api";
import { useItemsPanelOpen } from "@/lib/bot-items-panel";
import { avatarStyle, formatTeamTime, getTeamInitials, useBotTeams, type BotSummary, type BotTeamSummary } from "@/lib/bot-teams-api";
import { loadConversation } from "@/lib/chat-store";
import { notify } from "@/lib/notify";
import { cn } from "@/lib/utils";
import { openOrFocusWorkspaceTab } from "@/lib/workspace";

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

export function countNeedsYou(items: BotItem[] | undefined): number {
  return items?.filter((item) => item.status === "needs_you").length ?? 0;
}

/** Sidebar Items hanya milik chat Boss: `team` kosong untuk bot anggota dan chat biasa. */
export function useBossItems(botId: string | null | undefined) {
  const { teams } = useBotTeams();
  const team = botId ? teams.find((entry) => entry.bots.some((bot) => bot.id === botId && bot.is_boss)) : undefined;
  const open = useItemsPanelOpen();
  const items = useBotItems(team?.id ?? "", Boolean(team)).data;
  return { team, open, needYou: countNeedsYou(items) };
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

function Avatar({ bot, name, small }: { bot: BotSummary | undefined; name: string; small?: boolean }) {
  const style = avatarStyle(bot?.color_from, bot?.color_to);
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden rounded-full text-caption",
        small ? "size-[18px]" : "size-7",
        style.hasGradient ? (style.isLight ? "text-foreground" : "text-white") : "bg-surface-2 text-foreground",
      )}
      style={{ background: style.background }}
    >
      <BotAvatarContent avatar={bot} fallback={getTeamInitials(name)} />
    </span>
  );
}

const STATUS_ICON: Record<BotItemStatus, { icon: LucideIcon; tone: string }> = {
  needs_you: { icon: CircleHelp, tone: "text-status-warning-text" },
  working: { icon: CircleDot, tone: "text-accent-link" },
  stale: { icon: Clock, tone: "text-muted-foreground" },
  done: { icon: CircleCheck, tone: "text-status-success-text" },
};

function Detail({ item, teamId, onChanged }: { item: BotItem; teamId: string; onChanged: () => Promise<unknown> }) {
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
  const openChat = () => {
    openOrFocusWorkspaceTab({ kind: "chat", conversationId: item.conversation_id, botId: item.bot_id, title: item.bot_name }, { teamId });
    void loadConversation(item.conversation_id);
  };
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
        <Button type="button" variant="plain" size={28} onClick={openChat}>
          Open chat
        </Button>
      </div>
    </div>
  );
}

/** Sidebar Items satu Team di chat Boss (35.5b, K1 dan K2). Semua teks dari model dirender sebagai teks biasa. */
export function BotItemsPanel({ team, onClose }: { team: BotTeamSummary; onClose: () => void }) {
  const [botId, setBotId] = useState("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [staleOpen, setStaleOpen] = useState(false);
  const client = useQueryClient();
  const query = useBotItems(team.id, true);
  const refresh = () => client.invalidateQueries({ queryKey: botItemsKey(team.id) });
  const boss = team.bots.find((bot) => bot.is_boss);
  const failed = query.isError && !query.data;
  const items = (query.data ?? []).filter((item) => botId === "all" || item.bot_id === botId);
  const of = (status: BotItemStatus) => items.filter((item) => item.status === status);
  const needYou = countNeedsYou(query.data);
  const working = query.data?.filter((item) => item.status === "working").length ?? 0;
  const summary = failed
    ? "Items unavailable"
    : !query.data
      ? "Checking items…"
      : [needYou ? `${needYou} need you` : "", working ? `${working} working` : ""].filter(Boolean).join(" · ") || "Nothing running";

  const row = (item: BotItem) => {
    const open = openId === item.id;
    const { icon: Icon, tone } = STATUS_ICON[item.status];
    return (
      <div key={item.id} data-bot-item={item.id} data-status={item.status} className={cn("rounded-control border-[0.5px]", open ? "border-border-strong bg-surface-2" : "border-transparent")}>
        <UnstyledButton
          type="button"
          aria-expanded={open}
          onClick={() => setOpenId(open ? null : item.id)}
          className="flex min-h-8 w-full items-center gap-2 rounded-control px-1.5 py-1 text-left text-callout text-foreground hover:bg-surface-2"
        >
          <Icon className={cn("icon-sm shrink-0", tone)} aria-hidden="true" />
          <span className={cn("min-w-0 flex-1", open ? "break-words" : "truncate")}>{item.title}</span>
          <Avatar bot={team.bots.find((bot) => bot.id === item.bot_id)} name={item.bot_name} small />
          <span className="sr-only">{item.bot_name}</span>
          <span className="shrink-0 text-footnote tabular-nums text-muted-foreground">{formatTeamTime(item.active_at)}</span>
        </UnstyledButton>
        {open ? <Detail item={item} teamId={team.id} onChanged={refresh} /> : null}
      </div>
    );
  };
  const group = (title: string, status: BotItemStatus) => {
    const list = of(status);
    return list.length === 0 ? null : (
      <section aria-label={title} data-item-group={status} className="flex flex-col gap-0.5">
        <h3 className="px-1.5 text-footnote font-semibold text-muted-foreground">{title}</h3>
        {list.map(row)}
      </section>
    );
  };
  const stale = of("stale");
  const Fold = staleOpen ? ChevronDown : ChevronRight;

  return (
    <section aria-label="Items" data-bot-items="" className="flex flex-col gap-2 rounded-xl border-rail bg-surface p-2">
      <div className="flex items-center gap-2 pl-1">
        <Avatar bot={boss} name={boss?.name ?? team.name} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-callout font-semibold text-foreground">{boss?.name ?? team.name}</h2>
          <p data-items-summary="" className="truncate text-footnote text-muted-foreground">{summary}</p>
        </div>
        <IconButton label="Close items" size={28} onClick={onClose}>
          <X aria-hidden="true" />
        </IconButton>
      </div>
      {failed ? (
        <div role="alert" className="flex flex-col items-start gap-2 px-1.5 pb-1 text-footnote text-foreground">
          <span>Items could not be loaded. Your bots keep running.</span>
          <Button type="button" variant="secondary" size={28} onClick={() => void query.refetch()}>
            Retry
          </Button>
        </div>
      ) : !query.data ? null : query.data.length === 0 ? (
        <div className="px-1.5 pb-2 text-footnote text-muted-foreground">
          <p className="font-semibold text-foreground">No items yet</p>
          <p>When a bot in this team needs an answer or starts longer work, it shows up here.</p>
        </div>
      ) : (
        <>
          <Select
            aria-label="Filter by bot"
            value={botId}
            onValueChange={setBotId}
            options={[{ value: "all", label: "All bots" }, ...team.bots.map((bot) => ({ value: bot.id, label: bot.name }))]}
          />
          {group("Needs you", "needs_you")}
          {group("Working", "working")}
          {stale.length > 0 ? (
            <section aria-label="Stale" data-item-group="stale" className="flex flex-col gap-0.5">
              <UnstyledButton
                type="button"
                aria-expanded={staleOpen}
                onClick={() => setStaleOpen(!staleOpen)}
                className="flex w-full items-center gap-1 rounded-control px-1.5 text-left text-footnote font-semibold text-muted-foreground hover:bg-surface-2"
              >
                {`Stale ${stale.length}`}
                <Fold className="icon-sm" aria-hidden="true" />
              </UnstyledButton>
              {staleOpen ? stale.map(row) : null}
            </section>
          ) : null}
          {group("Done", "done")}
          {items.length === 0 ? <p className="px-1.5 text-footnote text-muted-foreground">No items for this bot.</p> : null}
        </>
      )}
    </section>
  );
}
