import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, CircleCheck, CircleDot, CircleHelp, Clock, X, type LucideIcon } from "lucide-react";
import { ItemDetail } from "@/components/bots/activity-item-detail";
import { BotAvatarContent } from "@/components/bots/bot-avatar";
import { IconButton } from "@/components/icon-button";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { UnstyledButton } from "@/components/ui/unstyled";
import { botItemsApi, type BotItem, type BotItemStatus } from "@/lib/bot-items-api";
import { useItemsPanelOpen } from "@/lib/bot-items-panel";
import { avatarStyle, formatTeamTime, getTeamInitials, useBotTeams, type BotSummary, type BotTeamSummary } from "@/lib/bot-teams-api";
import { loadConversation } from "@/lib/chat-store";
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
        {open ? (
          <ItemDetail
            item={item}
            teamId={team.id}
            onChanged={refresh}
            onOpenChat={() => {
              openOrFocusWorkspaceTab({ kind: "chat", conversationId: item.conversation_id, botId: item.bot_id, title: item.bot_name }, { teamId: team.id });
              void loadConversation(item.conversation_id);
            }}
          />
        ) : null}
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
