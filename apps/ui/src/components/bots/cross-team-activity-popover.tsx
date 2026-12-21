import { useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  BellOff,
  CheckCircle2,
  Circle,
  Square,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { OverlayScroll } from "@/components/ui/overlay-scroll";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { UnstyledButton } from "@/components/ui/unstyled";
import { avatarStyle, getTeamInitials } from "@/lib/bot-teams-api";
import { loadConversation, markTeamConversationsRead } from "@/lib/chat-store";
import {
  CROSS_TEAM_ACTIVITY_QUERY_KEY,
  stopCrossTeamActivityItem,
  useCrossTeamSignals,
  type CrossTeamActivityItem,
} from "@/lib/cross-team-signals";
import { notify } from "@/lib/notify";
import {
  activateWorkspaceTab,
  findGroupIdForTab,
  getTeamLayout,
  openOrFocusWorkspaceTab,
  switchTeam,
} from "@/lib/workspace";
import { cn } from "@/lib/utils";

type GroupedTeamActivity = {
  teamId: string;
  teamName: string;
  colorFrom: string;
  colorTo: string;
  silenced: boolean;
  silenceReason: "muted" | "quiet_hours" | null;
  items: CrossTeamActivityItem[];
};

function StatusIcon({ status }: { status: CrossTeamActivityItem["status"] }) {
  if (status === "waiting") {
    return <AlertTriangle className="icon-sm shrink-0 text-status-warning-text" strokeWidth={1.75} aria-hidden="true" />;
  }
  if (status === "running") {
    return <span aria-hidden="true" className="cross-team-dot--working size-2 shrink-0 rounded-full bg-status-success" />;
  }
  if (status === "failed") {
    return <XCircle className="icon-sm shrink-0 text-destructive-text" strokeWidth={1.75} aria-hidden="true" />;
  }
  if (status === "done") {
    return <CheckCircle2 className="icon-sm shrink-0 text-status-success-text" strokeWidth={1.75} aria-hidden="true" />;
  }
  return <Circle className="icon-sm shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden="true" />;
}

/**
 * Popover Activity lintas Team (Fase 35.5d, ADR §18.9, mockup-tim-bot.html §1).
 * Menampilkan item berjalan, menunggu perhatian, dan selesai terbaru lintas semua Team.
 */
export function CrossTeamActivityPopover({ className }: { className?: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [stoppingKey, setStoppingKey] = useState<string | null>(null);
  const { teams, byTeam, activityItems, waitingCount, runningCount, unreadCount } = useCrossTeamSignals();

  const grouped = useMemo<GroupedTeamActivity[]>(() => {
    const teamLookup = new Map(teams.map((t) => [t.id, t]));
    const buckets = new Map<string, GroupedTeamActivity>();
    for (const item of activityItems) {
      let bucket = buckets.get(item.teamId);
      if (!bucket) {
        const team = teamLookup.get(item.teamId);
        const snap = byTeam.get(item.teamId);
        bucket = {
          teamId: item.teamId,
          teamName: item.teamName,
          colorFrom: team?.color_from ?? "",
          colorTo: team?.color_to ?? "",
          silenced: snap?.silenced ?? false,
          silenceReason: snap?.silenceReason ?? null,
          items: [],
        };
        buckets.set(item.teamId, bucket);
      }
      bucket.items.push(item);
    }
    return [...buckets.values()].sort((a, b) => {
      const aWait = a.items.some((i) => i.status === "waiting") ? 0 : 1;
      const bWait = b.items.some((i) => i.status === "waiting") ? 0 : 1;
      if (aWait !== bWait) return aWait - bWait;
      const aRun = a.items.some((i) => i.status === "running") ? 0 : 1;
      const bRun = b.items.some((i) => i.status === "running") ? 0 : 1;
      if (aRun !== bRun) return aRun - bRun;
      return a.teamName.localeCompare(b.teamName);
    });
  }, [activityItems, byTeam, teams]);

  const activeBadgeCount = waitingCount + runningCount;
  const triggerTone = waitingCount > 0 ? "waiting" : runningCount > 0 ? "running" : unreadCount > 0 ? "unread" : "idle";
  const triggerLabel =
    waitingCount > 0
      ? `Activity, ${waitingCount} waiting`
      : runningCount > 0
        ? `Activity, ${runningCount} running`
        : "Activity across teams";

  const handleOpenItem = (item: CrossTeamActivityItem) => {
    setOpen(false);
    switchTeam(item.teamId);
    markTeamConversationsRead(item.teamId);

    if (item.tabId) {
      const groupId = findGroupIdForTab(getTeamLayout(item.teamId), item.tabId);
      if (groupId) {
        activateWorkspaceTab(groupId, item.tabId);
        void navigate({ to: "/chat" });
        return;
      }
    }
    if (item.conversationId) {
      openOrFocusWorkspaceTab(
        {
          kind: "chat",
          conversationId: item.conversationId,
          ...(item.botId ? { botId: item.botId } : {}),
          title: item.title,
        },
        { teamId: item.teamId },
      );
      void navigate({ to: "/chat" });
      void loadConversation(item.conversationId);
      return;
    }
    if (item.source === "inbox") {
      void navigate({ to: "/inbox" });
      return;
    }
    void navigate({ to: "/tasks", search: { tab: "activity" } });
  };

  const handleStopItem = async (item: CrossTeamActivityItem) => {
    setStoppingKey(item.key);
    try {
      await stopCrossTeamActivityItem(item);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: CROSS_TEAM_ACTIVITY_QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: ["inbox"] }),
      ]);
    } catch (cause) {
      notify.error("Could not stop this task.", { cause });
    } finally {
      setStoppingKey(null);
    }
  };

  const pillText =
    waitingCount > 0
      ? `${waitingCount} waiting`
      : runningCount > 0
        ? `${runningCount} running`
        : "";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <UnstyledButton
          type="button"
          data-cross-team-activity-trigger=""
          data-activity-tone={triggerTone}
          data-no-drag=""
          aria-label={triggerLabel}
          title={triggerLabel}
          className={cn(
            "flex h-7 shrink-0 items-center gap-1.5 rounded-control border-[0.5px] border-border-strong bg-surface px-2 text-caption font-medium text-foreground transition-colors duration-(--duration-fast) ease-(--ease-standard) hover:bg-surface-2",
            waitingCount > 0 && "border-status-warning bg-status-warning-bg text-status-warning-text",
            className,
          )}
        >
          {triggerTone === "waiting" ? (
            <span aria-hidden="true" className="cross-team-dot--attention size-2 shrink-0 rounded-full bg-status-warning" />
          ) : triggerTone === "running" ? (
            <span aria-hidden="true" className="cross-team-dot--working size-2 shrink-0 rounded-full bg-status-success" />
          ) : triggerTone === "unread" ? (
            <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-status-info-text" />
          ) : (
            <Activity className="icon-sm shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden="true" />
          )}
          <span className="hidden sm:inline">Activity</span>
          {activeBadgeCount > 0 ? (
            <span data-cross-team-activity-count="" className="tabular-nums text-caption">
              <span className="hidden sm:inline">{`· ${pillText}`}</span>
              <span className="sm:hidden">{activeBadgeCount}</span>
            </span>
          ) : null}
        </UnstyledButton>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={6}
        tone="panel"
        data-cross-team-activity-popover=""
        className="flex max-h-96 w-80 max-w-[calc(100vw-24px)] flex-col"
      >
        <div className="flex items-center justify-between gap-2 border-b-[0.5px] border-border px-3 py-2.5">
          <div className="min-w-0">
            <p className="text-callout font-semibold text-foreground">Activity across teams</p>
            <p className="text-caption tabular-nums text-muted-foreground">
              {waitingCount > 0 || runningCount > 0
                ? `${waitingCount} waiting · ${runningCount} running`
                : "All teams are quiet"}
            </p>
          </div>
        </div>
        <OverlayScroll className="min-h-0 flex-1">
          {grouped.length === 0 ? (
            <div className="flex flex-col items-center gap-1 px-4 py-8 text-center">
              <Activity className="icon-md text-muted-foreground" strokeWidth={1.75} aria-hidden="true" />
              <p className="text-footnote text-muted-foreground">No active runs across teams.</p>
            </div>
          ) : (
            <div className="flex flex-col gap-1 p-1.5">
              {grouped.map((group) => {
                const av = avatarStyle(group.colorFrom, group.colorTo);
                return (
                  <section
                    key={group.teamId}
                    data-activity-team-group={group.teamId}
                    className="flex flex-col gap-0.5"
                  >
                    <div className="flex items-center gap-1.5 px-2 pb-0.5 pt-1.5">
                      <span
                        aria-hidden="true"
                        style={av.hasGradient ? { background: av.background } : undefined}
                        className={cn(
                          "flex size-4 shrink-0 items-center justify-center rounded-sm text-caption font-semibold select-none",
                          av.hasGradient ? (av.isLight ? "text-foreground" : "text-white") : "bg-surface-2 text-foreground",
                        )}
                      >
                        {getTeamInitials(group.teamName).slice(0, 1)}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-caption font-semibold uppercase text-muted-foreground">
                        {group.teamName}
                      </span>
                      {group.silenced ? (
                        <span
                          title={group.silenceReason === "quiet_hours" ? "Quiet hours active" : "Muted"}
                          className="inline-flex shrink-0 items-center gap-0.5 text-caption text-muted-foreground"
                        >
                          <BellOff className="icon-sm" strokeWidth={1.75} aria-hidden="true" />
                          <span className="sr-only">
                            {group.silenceReason === "quiet_hours" ? "Quiet hours active" : "Muted"}
                          </span>
                        </span>
                      ) : null}
                      <span className="shrink-0 text-caption tabular-nums text-muted-foreground">
                        {group.items.length}
                      </span>
                    </div>
                    {group.items.map((item) => (
                      <div
                        key={item.key}
                        data-activity-item={item.key}
                        data-activity-team={item.teamId}
                        className="flex items-start gap-1 rounded-control px-1 py-0.5 transition-colors duration-(--duration-fast) ease-(--ease-standard) hover:bg-surface-2"
                      >
                        <UnstyledButton
                          type="button"
                          data-activity-open={item.key}
                          onClick={() => handleOpenItem(item)}
                          className="flex min-w-0 flex-1 items-start gap-2 rounded-control px-1.5 py-1 text-left"
                        >
                          <span className="mt-1 flex shrink-0 items-center">
                            <StatusIcon status={item.status} />
                          </span>
                          <span className="flex min-w-0 flex-1 flex-col">
                            <span className="truncate text-footnote font-medium text-foreground">
                              {item.title}
                            </span>
                            <span className="truncate text-caption text-muted-foreground">
                              {item.botName ? `${item.botName} · ` : ""}
                              {item.summary || (item.status === "waiting" ? "Needs attention" : item.status)}
                            </span>
                          </span>
                        </UnstyledButton>
                        {item.stoppable ? (
                          <Button
                            variant="plain"
                            size={24}
                            disabled={stoppingKey === item.key}
                            data-activity-stop={item.key}
                            aria-label={`Stop ${item.title}`}
                            onClick={() => void handleStopItem(item)}
                            className="mt-0.5 shrink-0 px-1.5 text-caption"
                          >
                            <Square className="icon-sm" strokeWidth={1.75} aria-hidden="true" />
                            Stop
                          </Button>
                        ) : item.status === "waiting" ? (
                          <Button
                            variant="primary"
                            size={24}
                            data-activity-review={item.key}
                            onClick={() => handleOpenItem(item)}
                            className="mt-0.5 shrink-0 px-2 text-caption"
                          >
                            Review
                          </Button>
                        ) : null}
                      </div>
                    ))}
                  </section>
                );
              })}
            </div>
          )}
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
