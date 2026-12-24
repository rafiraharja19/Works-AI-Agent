import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { Activity, BellOff, ChevronDown, ChevronRight, Square, X } from "lucide-react";
import { ItemDetail } from "@/components/bots/activity-item-detail";
import { BotAvatarContent } from "@/components/bots/bot-avatar";
import { botItemsKey } from "@/components/bots/bot-items-board";
import { IconButton } from "@/components/icon-button";
import { Button } from "@/components/ui/button";
import { OverlayScroll } from "@/components/ui/overlay-scroll";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select } from "@/components/ui/select";
import { StatusIcon } from "@/components/ui/status-icon";
import { UnstyledButton } from "@/components/ui/unstyled";
import { botItemsApi, type BotItem } from "@/lib/bot-items-api";
import { avatarStyle, formatTeamTime, getTeamInitials, teamDisplayName } from "@/lib/bot-teams-api";
import { STATUS_PRIORITY, statusLabel } from "@/lib/conversation-status";
import { loadConversation, markTeamConversationsRead, useChatStore } from "@/lib/chat-store";
import {
  CROSS_TEAM_ACTIVITY_QUERY_KEY,
  pickHigherSignal,
  stopCrossTeamActivityItem,
  useCrossTeamSignals,
  type CrossTeamActivityItem,
  type TeamSignal,
} from "@/lib/cross-team-signals";
import { notify } from "@/lib/notify";
import { activateWorkspaceTab, findGroupIdForTab, getTeamLayout, openOrFocusWorkspaceTab, switchTeam } from "@/lib/workspace";
import { cn } from "@/lib/utils";

type Section = "needs_you" | "working" | "stale" | "done";

type Row = {
  key: string;
  section: Section;
  state: TeamSignal;
  title: string;
  origin: string;
  teamId: string;
  botId: string | null;
  at: string | null;
  item?: BotItem;
  /** Baris sinyal; pada baris Item: run yang bisa dihentikan untuk kerja yang sama. */
  signal?: CrossTeamActivityItem;
};

/** Sisanya lewat "Open full activity". */
const DONE_LIMIT = 5;

const SECTIONS: Array<{ id: Section; title: string }> = [
  { id: "needs_you", title: "Needs you" },
  { id: "working", title: "Working" },
  { id: "stale", title: "Stale" },
  { id: "done", title: "Done" },
];

function sectionOf(signal: CrossTeamActivityItem): Section {
  if (signal.status === "waiting") return "needs_you";
  return signal.status === "running" || signal.status === "paused" ? "working" : "done";
}

/** Item menang atas sinyal percakapan yang sama; kartu izin selalu punya barisnya sendiri. */
function buildRows(items: Array<{ teamId: string; item: BotItem }>, signals: CrossTeamActivityItem[]): Row[] {
  const itemRows: Row[] = items.map(({ teamId, item }) => ({
    key: `item:${item.id}`,
    section: item.status,
    state: item.status === "needs_you" ? "question" : item.status === "working" ? "working" : "idle",
    title: item.title,
    origin: "Item",
    teamId,
    botId: item.bot_id,
    at: item.active_at,
    item,
  }));
  const rows: Row[] = [];
  for (const signal of signals) {
    const section = sectionOf(signal);
    const owner =
      signal.origin === "Permission" || !signal.conversationId
        ? undefined
        : itemRows.find(
            (row) =>
              row.item!.conversation_id === signal.conversationId &&
              (row.section === section || (section === "working" && row.section === "needs_you")),
          );
    if (owner) {
      if (signal.stoppable) owner.signal = signal;
      owner.state = pickHigherSignal(owner.state, signal.state);
      continue;
    }
    rows.push({
      key: signal.key,
      section,
      state: signal.state,
      title: signal.title,
      origin: signal.origin,
      teamId: signal.teamId,
      botId: signal.botId,
      at: signal.updatedAt ?? signal.createdAt,
      signal,
    });
  }
  const merged = new Set<string>();
  return [...itemRows, ...rows]
    .sort((a, b) => (Date.parse(b.at ?? "") || 0) - (Date.parse(a.at ?? "") || 0))
    .filter((row) => {
      // Run selesai dari satu percakapan jadi satu baris: yang terbaru.
      const id = row.section === "done" && !row.item && row.origin !== "Permission" ? row.signal?.conversationId : null;
      if (!id) return true;
      if (merged.has(id)) return false;
      merged.add(id);
      return true;
    });
}

/**
 * Jendela Activity mengambang (works-design.md AC-1 sampai AC-7, mockup-activity-mengambang.html):
 * Item dan sinyal lintas Team dalam satu daftar. `botId`/`conversationId` = chat tempat ia dibuka.
 */
export function CrossTeamActivityPopover({ className, botId, conversationId }: { className?: string; botId?: string | null; conversationId?: string | null }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("all");
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [staleOpen, setStaleOpen] = useState(false);
  const [stoppingKey, setStoppingKey] = useState<string | null>(null);
  const { teams, byTeam, activityItems } = useCrossTeamSignals();
  const { conversations } = useChatStore();
  // shortcut: satu request per Team (belum ada endpoint Item lintas Team); tambah endpoint bila Team sampai puluhan.
  const itemQueries = useQueries({
    queries: teams.map((team) => ({
      queryKey: botItemsKey(team.id),
      queryFn: () => botItemsApi.list(team.id).then((data) => data.items),
      refetchInterval: open ? 3000 : 10_000,
      retry: false,
    })),
  });

  const rows = buildRows(
    teams.flatMap((team, index) => (itemQueries[index]?.data ?? []).map((item) => ({ teamId: team.id, item }))),
    activityItems,
  );
  // Tombol (AC-6): yang menunggu dari semua Team; ikonnya keadaan tertinggi di antara mereka.
  const waiting = rows.flatMap((row) => (row.section === "needs_you" && row.state !== "idle" ? [row.state] : []));
  const top = waiting.reduce<TeamSignal>((best, state) => pickHigherSignal(best, state), "idle");
  const parts = [...new Set(waiting)]
    .sort((a, b) => STATUS_PRIORITY[b] - STATUS_PRIORITY[a])
    .map((state) => {
      const count = waiting.filter((other) => other === state).length;
      return count > 1 ? statusLabel(state, count) : `1 ${statusLabel(state).toLowerCase()}`;
    });
  const label = ["Activity", ...parts].join(", ");
  const shown = rows.filter((row) => filter === "all" || row.teamId === filter);
  const failedQueries = itemQueries.filter((query) => query.isError && !query.data);

  const changeOpen = (next: boolean) => {
    if (next) {
      const scopeBot = botId ?? conversations.find((conversation) => conversation.id === conversationId)?.bot_id;
      setFilter(teams.find((team) => scopeBot && team.bots.some((bot) => bot.id === scopeBot))?.id ?? "all");
      setOpenKey(null);
    }
    setOpen(next);
  };

  const enterTeam = (teamId: string) => {
    setOpen(false);
    switchTeam(teamId);
    markTeamConversationsRead(teamId);
  };

  const openChat = (teamId: string, chat: { conversationId: string; botId: string | null; title: string }) => {
    enterTeam(teamId);
    openOrFocusWorkspaceTab(
      { kind: "chat", conversationId: chat.conversationId, ...(chat.botId ? { botId: chat.botId } : {}), title: chat.title },
      { teamId },
    );
    void navigate({ to: "/chat" });
    void loadConversation(chat.conversationId);
  };

  const openSignal = (signal: CrossTeamActivityItem) => {
    const groupId = signal.tabId ? findGroupIdForTab(getTeamLayout(signal.teamId), signal.tabId) : null;
    if (signal.tabId && groupId) {
      enterTeam(signal.teamId);
      activateWorkspaceTab(groupId, signal.tabId);
      void navigate({ to: "/chat" });
    } else if (signal.conversationId) {
      openChat(signal.teamId, { conversationId: signal.conversationId, botId: signal.botId, title: signal.title });
    } else {
      enterTeam(signal.teamId);
      if (signal.source === "inbox") void navigate({ to: "/inbox" });
      else void navigate({ to: "/tasks", search: { tab: "activity" } });
    }
  };

  const refresh = (teamId: string) =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: botItemsKey(teamId) }),
      queryClient.invalidateQueries({ queryKey: CROSS_TEAM_ACTIVITY_QUERY_KEY }),
      queryClient.invalidateQueries({ queryKey: ["inbox"] }),
    ]);

  const stop = async (signal: CrossTeamActivityItem) => {
    setStoppingKey(signal.key);
    try {
      await stopCrossTeamActivityItem(signal);
      await refresh(signal.teamId);
    } catch (cause) {
      notify.error("Could not stop this task.", { cause });
    } finally {
      setStoppingKey(null);
    }
  };

  const stopButton = (signal: CrossTeamActivityItem | undefined) =>
    signal?.stoppable ? (
      <Button type="button" variant="secondary" size={28} disabled={stoppingKey === signal.key} aria-label={`Stop ${signal.title}`} onClick={() => void stop(signal)}>
        <Square className="icon-sm" strokeWidth={1.75} aria-hidden="true" />
        Stop
      </Button>
    ) : null;

  const renderRow = (row: Row) => {
    const expanded = openKey === row.key;
    const team = teams.find((entry) => entry.id === row.teamId);
    const bot = team?.bots.find((entry) => entry.id === row.botId);
    const avatar = avatarStyle(bot?.color_from, bot?.color_to);
    const snapshot = byTeam.get(row.teamId);
    const silence = snapshot?.silenced ? (snapshot.silenceReason === "quiet_hours" ? "Quiet hours active" : "Muted") : null;
    return (
      <div key={row.key} data-activity-item={row.key} data-activity-team={row.teamId} className={cn("rounded-control border-[0.5px]", expanded ? "border-border-strong bg-surface" : "border-transparent")}>
        <UnstyledButton
          type="button"
          aria-expanded={expanded}
          onClick={() => setOpenKey(expanded ? null : row.key)}
          className="flex min-h-8 w-full items-center gap-2 rounded-control px-1.5 py-1 text-left text-callout text-foreground hover:bg-surface-2"
        >
          {row.state === "idle" ? <span aria-hidden="true" className="size-4 shrink-0" /> : <StatusIcon state={row.state} />}
          <span data-activity-title="" className={cn("min-w-0 flex-1", expanded ? "break-words" : "truncate")}>{row.title}</span>
          <span data-activity-origin="" className="shrink-0 rounded-full border-[0.5px] border-border-strong px-1.5 text-caption text-muted-foreground">{row.origin}</span>
          {bot ? (
            <span
              aria-hidden="true"
              className={cn(
                "flex size-[18px] shrink-0 items-center justify-center overflow-hidden rounded-full text-caption",
                avatar.hasGradient ? (avatar.isLight ? "text-foreground" : "text-white") : "bg-surface-2 text-foreground",
              )}
              style={{ background: avatar.background }}
            >
              <BotAvatarContent avatar={bot} fallback={getTeamInitials(bot.name)} />
            </span>
          ) : null}
          {silence ? (
            <span data-activity-silenced="" title={silence} className="shrink-0 text-muted-foreground">
              <BellOff className="icon-sm" strokeWidth={1.75} aria-hidden="true" />
              <span className="sr-only">{silence}</span>
            </span>
          ) : null}
          <span className="shrink-0 text-footnote tabular-nums text-muted-foreground">{row.at ? formatTeamTime(row.at) : ""}</span>
        </UnstyledButton>
        {expanded && row.item ? (
          <ItemDetail
            item={row.item}
            teamId={row.teamId}
            onChanged={() => refresh(row.teamId)}
            onOpenChat={() => openChat(row.teamId, { conversationId: row.item!.conversation_id, botId: row.item!.bot_id, title: row.item!.bot_name })}
          >
            {stopButton(row.signal)}
          </ItemDetail>
        ) : expanded && row.signal ? (
          <div className="flex flex-col gap-2 px-2 pb-2 pt-1">
            <p className="text-footnote text-muted-foreground">{[row.signal.botName, row.signal.teamName].filter(Boolean).join(" · ")}</p>
            {row.signal.summary ? <p className="whitespace-pre-wrap break-words text-footnote text-foreground">{row.signal.summary}</p> : null}
            <div className="flex flex-wrap gap-2">
              {stopButton(row.signal)}
              <Button type="button" variant="plain" size={28} onClick={() => openSignal(row.signal!)}>
                {row.signal.conversationId ? "Open chat" : "Open"}
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <Popover open={open} onOpenChange={changeOpen}>
      <PopoverTrigger asChild>
        <IconButton label={label} title={label} size={28} data-cross-team-activity-trigger="" data-no-drag="" className={cn(waiting.length > 0 && "w-auto gap-1 px-2", className)}>
          {waiting.length > 0 ? (
            <>
              <StatusIcon state={top} aria-hidden="true" className="pointer-events-none" />
              <span data-cross-team-activity-count="" aria-hidden="true" className={cn("text-caption font-semibold tabular-nums", top === "failed" ? "text-status-danger-text" : "text-status-warning-text")}>
                {waiting.length > 99 ? "99+" : waiting.length}
              </span>
            </>
          ) : (
            <Activity aria-hidden="true" />
          )}
        </IconButton>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={6}
        collisionPadding={12}
        tone="panel"
        aria-label="Activity"
        data-cross-team-activity-popover=""
        className="flex max-h-(--radix-popover-content-available-height) w-95 max-w-[calc(100vw-24px)] flex-col rounded-(--radius-card) border-border-strong shadow-window"
      >
        <div className="flex items-center gap-2 border-b-[0.5px] border-border py-2 pl-3.5 pr-2">
          <h2 className="min-w-0 flex-1 truncate text-callout font-semibold text-foreground">Activity</h2>
          <Select
            aria-label="Team"
            size="sm"
            className="w-auto shrink-0"
            value={filter}
            onValueChange={setFilter}
            options={[{ value: "all", label: "All teams" }, ...teams.map((team) => ({ value: team.id, label: teamDisplayName(team) }))]}
          />
          <IconButton label="Close" size={28} onClick={() => setOpen(false)}>
            <X aria-hidden="true" />
          </IconButton>
        </div>
        <OverlayScroll className="min-h-0 flex-1">
          <div className="flex flex-col gap-2 p-2">
            {failedQueries.length > 0 ? (
              <div role="alert" className="flex flex-col items-start gap-2 px-1.5 text-footnote text-foreground">
                <span>Items could not be loaded. Your bots keep running.</span>
                <Button type="button" variant="secondary" size={28} onClick={() => failedQueries.forEach((query) => void query.refetch())}>
                  Retry
                </Button>
              </div>
            ) : null}
            {shown.length === 0 ? (
              <p className="px-1.5 py-4 text-center text-footnote text-muted-foreground">Nothing is running and nothing needs you.</p>
            ) : null}
            {SECTIONS.map((section) => {
              const list = shown.filter((row) => row.section === section.id).slice(0, section.id === "done" ? DONE_LIMIT : undefined);
              if (list.length === 0) return null;
              const folded = section.id === "stale";
              const Fold = staleOpen ? ChevronDown : ChevronRight;
              return (
                <section key={section.id} aria-label={section.title} data-activity-section={section.id} className="flex flex-col gap-0.5">
                  {folded ? (
                    <UnstyledButton
                      type="button"
                      aria-expanded={staleOpen}
                      onClick={() => setStaleOpen(!staleOpen)}
                      className="flex w-full items-center gap-1 rounded-control px-1.5 text-left text-footnote font-semibold text-muted-foreground hover:bg-surface-2"
                    >
                      {`${section.title} ${list.length}`}
                      <Fold className="icon-sm" aria-hidden="true" />
                    </UnstyledButton>
                  ) : (
                    <h3 className="px-1.5 text-footnote font-semibold text-muted-foreground">{section.title}</h3>
                  )}
                  {!folded || staleOpen ? list.map(renderRow) : null}
                </section>
              );
            })}
          </div>
        </OverlayScroll>
        <div className="flex items-center justify-end border-t-[0.5px] border-border px-2.5 py-1.5">
          <Button
            variant="plain"
            size={24}
            onClick={() => {
              setOpen(false);
              void navigate({ to: "/tasks", search: { tab: "activity" } });
            }}
          >
            Open full activity
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
