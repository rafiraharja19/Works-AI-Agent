import { useCallback, useEffect, useMemo, useState, type FocusEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ChevronDown, ChevronRight, Crown, Pin, PinOff, Plus, Zap } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { UnstyledButton } from "@/components/ui/unstyled";
import { BotAvatar, type AvatarFields } from "@/components/bots/bot-avatar";
import {
  avatarStyle,
  formatRoleTag,
  formatTeamTime,
  getTeamInitials,
  sortBotsBossFirst,
  teamDisplayName,
  useBotTeams,
  type BotSummary,
  type BotTeamSummary,
} from "@/lib/bot-teams-api";
import { countNeedsYou, useBotItems } from "@/components/bots/bot-items-board";
import { loadConversation, markTeamConversationsRead, useChatStore } from "@/lib/chat-store";
import { arrangeTeams, useSidebarLayout } from "@/lib/sidebar-layout";
import {
  
  useCrossTeamSignals,
  type StatusCounts,
  type TeamSignal,
} from "@/lib/cross-team-signals";
import { StatusIcon } from "@/components/ui/status-icon";
import { statusLabel } from "@/lib/conversation-status";
import type { ConversationRow } from "@/lib/conversations";
import { DEFAULT_TEAM_ID, openOrFocusWorkspaceTab, switchTeam, useActiveTeamId } from "@/lib/workspace";
import { cn } from "@/lib/utils";

const OPEN_TEAMS_KEY = "works.sidebarOpenTeams";
const OPEN_TEAMS_EVENT = "works:sidebar-open-teams-change";

/**
 * Ukuran baris Team dan Bot (38.2s, pilihan pemilik), juga dipakai pratinjau Settings › Sidebar.
 * `quiet` = tanpa pesan terakhir. `botIndent` 7 px = avatar Bot sedikit di kanan avatar Team, seperti mockup.
 */
export const TEAM_LIST_SIZE = {
  teamRow: "min-h-11.25",
  teamRowQuiet: "min-h-10",
  botRow: "min-h-10",
  botRowQuiet: "min-h-9",
  botGap: "gap-0.5",
  botIndent: "pl-1.75",
  avatar: "size-8.75",
  avatarGap: "gap-2",
  teamName: "text-headline",
  botName: "text-body",
  sub: "text-callout",
} as const;

type TeamListProps = {
  /** Mode rail 64 px: hanya avatar Team terpusat tanpa teks. */
  rail?: boolean;
  /** Dipanggil setelah navigasi/pilih bot (mis. menutup overlay sidebar sempit). */
  onNavigate?: () => void;
  /** Callback opsional untuk Fase 35.6 (modal CreateBotModal). */
  onNewBot?: (teamId: string) => void;
};

function readOpenTeams(): Record<string, boolean> {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(OPEN_TEAMS_KEY) ?? "{}");
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
    const out: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "boolean") out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

function writeOpenTeams(next: Record<string, boolean>) {
  try {
    window.localStorage.setItem(OPEN_TEAMS_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(OPEN_TEAMS_EVENT));
  } catch {
    // penyimpanan diblokir: pilihan tetap berlaku di sesi ini
  }
}

/** Tandai accordion Team terbuka/tertutup di sidebar (dipakai setelah membuat Team/Bot baru). */
export function setSidebarTeamOpen(teamId: string, open: boolean) {
  const current = readOpenTeams();
  if (current[teamId] === open) return;
  writeOpenTeams({ ...current, [teamId]: open });
}

function signalText(signal: Exclude<TeamSignal, "idle">, counts?: StatusCounts, budgetCount = 0): string {
  const count = counts?.[signal] ?? 1;
  return statusLabel(signal, count, { budget: signal === "failed" && budgetCount === count });
}

function SignalDot({
  signal,
  counts,
  budgetCount,
  still,
  dataAttr,
}: {
  signal: TeamSignal;
  counts?: StatusCounts;
  budgetCount?: number;
  still?: boolean;
  dataAttr: "team" | "bot";
}) {
  if (signal === "idle") return null;
  const count = counts?.[signal] ?? 1;
  return (
    <StatusIcon
      state={signal}
      count={count}
      budget={signal === "failed" && budgetCount === count}
      still={still}
      size={`badge-${dataAttr}`}
      {...{ [`data-${dataAttr}-signal-dot`]: signal }}
    />
  );
}

export function TeamAvatar({
  name,
  colorFrom,
  colorTo,
  size = "md",
  active = false,
  signal = "idle",
  signalTarget = "team",
  counts,
  budgetCount,
  still,
  avatar,
  play,
}: {
  name: string;
  colorFrom: string;
  colorTo: string;
  /** `md` = baris Team, `bot` = baris Bot, `sm` dan `rail` = rail. */
  size?: "sm" | "md" | "bot" | "rail";
  active?: boolean;
  signal?: TeamSignal;
  signalTarget?: "team" | "bot";
  counts?: StatusCounts;
  budgetCount?: number;
  still?: boolean;
  avatar?: AvatarFields;
  play?: boolean;
}) {
  const initials = getTeamInitials(name);
  const [box, shape] =
    size === "sm"
      ? ["size-6", "rounded-full text-caption"]
      : size === "rail"
        ? ["size-9", "rounded-lg text-footnote"]
        : [TEAM_LIST_SIZE.avatar, size === "bot" ? "rounded-full text-caption" : "rounded-lg text-caption"];
  return (
    <span className="relative flex shrink-0">
      <BotAvatar
        avatar={avatar}
        play={play}
        fallback={initials}
        colorFrom={colorFrom}
        colorTo={colorTo}
        size={box!}
        shape={shape!}
        plain={cn("border-[0.5px] border-border-strong text-foreground", active ? "bg-selected" : "bg-surface-2")}
      />
      <SignalDot signal={signal} counts={counts} budgetCount={budgetCount} still={still} dataAttr={signalTarget} />
    </span>
  );
}

function conversationTimestamp(c: ConversationRow): number {
  const raw = c.last_message_at ?? c.updated_at;
  const ms = raw ? Date.parse(raw) : 0;
  return Number.isFinite(ms) ? ms : 0;
}

/** Jumlah item Team yang butuh pemilik, di baris Boss; sumbernya sama dengan tombol Items (35.5b). */
function BossNeedsYou({ teamId, className }: { teamId: string; className: string }) {
  const count = countNeedsYou(useBotItems(teamId, true).data);
  if (!count) return null;
  return (
    <span data-needs-you="" className={cn("shrink-0 rounded-full bg-surface-2 px-1 text-caption font-semibold leading-4 tabular-nums text-status-warning-text", className)}>
      <span aria-hidden="true">{count}</span>
      <span className="sr-only">{`, ${count} need you`}</span>
    </span>
  );
}

/**
 * Daftar Team & accordion Bot di AppSidebar (Fase 35.5 + sinyal lintas-Team 35.5d, ADR §18.9).
 * Modal pembuatan (35.6) berada di irisan terpisah.
 */
export function TeamList({ rail = false, onNavigate, onNewBot }: TeamListProps) {
  const navigate = useNavigate();
  const activeTeamId = useActiveTeamId();
  const { teams, isFallback, togglePin } = useBotTeams();
  const { conversations } = useChatStore();
  const { byTeam: signalsByTeam } = useCrossTeamSignals();
  const [openMap, setOpenMap] = useState<Record<string, boolean>>(readOpenTeams);
  const layout = useSidebarLayout();
  const showPreview = layout.teamPreview !== false;
  // Avatar panel samping diam; bergerak saat Working, ditunjuk, atau difokuskan lewat keyboard (35.6h).
  const [pointed, setPointed] = useState<string>();
  const [focused, setFocused] = useState<string>();
  const moves = (key: string, signal: TeamSignal) => signal === "working" || pointed === key || focused === key;
  const rowHandlers = (key: string) => ({
    onPointerEnter: () => setPointed(key),
    onPointerLeave: () => setPointed((current) => (current === key ? undefined : current)),
    onFocus: (event: FocusEvent) => {
      if (event.target.matches(":focus-visible")) setFocused(key);
    },
    onBlur: () => setFocused((current) => (current === key ? undefined : current)),
  });

  useEffect(() => {
    const sync = () => setOpenMap(readOpenTeams());
    const onStorage = (event: StorageEvent) => {
      if (event.key === OPEN_TEAMS_KEY) sync();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener(OPEN_TEAMS_EVENT, sync);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(OPEN_TEAMS_EVENT, sync);
    };
  }, []);

  const latestByTeam = useMemo(() => {
    const map = new Map<string, ConversationRow>();
    for (const c of conversations) {
      if (c.archived) continue;
      const tid = c.team_id || DEFAULT_TEAM_ID;
      const existing = map.get(tid);
      if (!existing || conversationTimestamp(c) > conversationTimestamp(existing)) {
        map.set(tid, c);
      }
    }
    return map;
  }, [conversations]);

  const latestByBot = useMemo(() => {
    const map = new Map<string, ConversationRow>();
    for (const c of conversations) {
      if (c.archived || !c.bot_id) continue;
      const key = `${c.team_id || DEFAULT_TEAM_ID}:${c.bot_id}`;
      const existing = map.get(key);
      if (!existing || conversationTimestamp(c) > conversationTimestamp(existing)) {
        map.set(key, c);
      }
    }
    return map;
  }, [conversations]);

  const setTeamOpen = useCallback((teamId: string, open: boolean) => {
    setOpenMap((current) => {
      const next = { ...current, [teamId]: open };
      writeOpenTeams(next);
      return next;
    });
  }, []);

  const isTeamExpanded = useCallback(
    (teamId: string) => {
      if (teamId in openMap) return Boolean(openMap[teamId]);
      return teamId === activeTeamId;
    },
    [activeTeamId, openMap],
  );

  // Klik profil Team hanya membuka pengaturannya (35.5b); ruang kerja baru pindah saat Bot diklik.
  const openTeamSettings = useCallback(
    (teamId: string) => {
      void navigate({ to: "/settings", search: { section: "teams", team: teamId } });
      onNavigate?.();
    },
    [navigate, onNavigate],
  );

  const handleToggleAccordion = useCallback(
    (teamId: string) => {
      setTeamOpen(teamId, !isTeamExpanded(teamId));
    },
    [isTeamExpanded, setTeamOpen],
  );

  const handleSelectBot = useCallback(
    (team: BotTeamSummary, bot: BotSummary) => {
      if (activeTeamId !== team.id) {
        switchTeam(team.id);
      }
      markTeamConversationsRead(team.id);
      setTeamOpen(team.id, true);
      const latest = latestByBot.get(`${team.id}:${bot.id}`);
      if (latest) {
        openOrFocusWorkspaceTab(
          {
            kind: "chat",
            conversationId: latest.id,
            botId: bot.id,
            title: latest.title || bot.name,
          },
          { teamId: team.id },
        );
        void navigate({ to: "/chat" });
        void loadConversation(latest.id);
      } else {
        openOrFocusWorkspaceTab(
          {
            kind: "bot-chat",
            botId: bot.id,
            title: bot.name,
          },
          { teamId: team.id },
        );
        void navigate({ to: "/chat" });
      }
      onNavigate?.();
    },
    [activeTeamId, latestByBot, navigate, onNavigate, setTeamOpen],
  );

  const arranged = arrangeTeams(teams, layout, (team) => {
    const snap = signalsByTeam.get(team.id);
    const waiting = snap ? snap.counts.approval + snap.counts.question : 0;
    const latest = latestByTeam.get(team.id);
    return {
      waiting,
      busy: Boolean(snap && snap.signal !== "idle"),
      latest: latest ? conversationTimestamp(latest) : 0,
      name: teamDisplayName(team),
      active: team.id === activeTeamId,
      pinned: team.pinned,
    };
  });

  if (rail) {
    return (
      <div
        data-team-list="rail"
        data-sidebar-item="teams"
        draggable
        className="scroll-fade flex min-h-0 flex-1 flex-col items-center gap-1.5 overflow-x-hidden overflow-y-auto py-2 [scrollbar-width:none]"
      >
        {arranged.map((team) => {
          const name = teamDisplayName(team);
          const isActive = team.id === activeTeamId;
          const snap = signalsByTeam.get(team.id);
          const signal = snap?.signal ?? "idle";
          const ariaLabel = `${name} settings${signal !== "idle" ? ` (${signalText(signal, snap?.counts, snap?.budgetCount)})` : ""}`;
          const expanded = isTeamExpanded(team.id);
          const accordionId = `team-rail-bots-${team.id}`;
          const Chevron = expanded ? ChevronDown : ChevronRight;
          return (
            <div key={team.id} className="flex shrink-0 flex-col items-center gap-0.5">
              <UnstyledButton
                type="button"
                data-team-rail-item={team.id}
                {...rowHandlers(team.id)}
                data-team-signal={signal !== "idle" ? signal : undefined}
                aria-label={ariaLabel}
                aria-current={isActive ? "true" : undefined}
                title={ariaLabel}
                onClick={() => openTeamSettings(team.id)}
                className={cn(
                  "flex size-10 shrink-0 items-center justify-center rounded-lg transition-colors duration-(--duration-fast) ease-(--ease-standard)",
                  isActive ? "bg-shell-selected" : "hover:bg-shell-hover",
                )}
              >
                <TeamAvatar
                  name={name}
                  colorFrom={team.color_from}
                  colorTo={team.color_to}
                  size="rail"
                  active={isActive}
                  signal={signal}
                  counts={snap?.counts}
                  budgetCount={snap?.budgetCount}
                  still={expanded}
                  avatar={team}
                  play={moves(team.id, signal)}
                />
              </UnstyledButton>
              <IconButton
                data-team-toggle={team.id}
                label={expanded ? `Collapse bots for ${name}` : `Expand bots for ${name}`}
                aria-expanded={expanded}
                aria-controls={accordionId}
                size={24}
                onClick={() => handleToggleAccordion(team.id)}
              >
                <Chevron className="icon-sm" strokeWidth={1.75} aria-hidden="true" />
              </IconButton>
              {expanded ? (
                <div id={accordionId} data-team-bots={team.id} className="flex flex-col items-center gap-0.5">
                  {sortBotsBossFirst(team.bots).map((bot) => (
                    <UnstyledButton
                      key={bot.id}
                      type="button"
                      data-bot-row={bot.id}
                      {...rowHandlers(`${team.id}:${bot.id}`)}
                      data-bot-boss={bot.is_boss ? "true" : undefined}
                      aria-label={bot.is_boss ? undefined : bot.name}
                      title={bot.name}
                      onClick={() => handleSelectBot(team, bot)}
                      className="relative flex size-8 shrink-0 items-center justify-center rounded-control hover:bg-shell-hover"
                    >
                      <TeamAvatar
                        name={bot.name}
                        colorFrom={bot.color_from}
                        colorTo={bot.color_to}
                        size="sm"
                        signal={snap?.byBot.get(bot.id) ?? "idle"}
                        counts={snap?.byBotCounts.get(bot.id)}
                        signalTarget="bot"
                        avatar={bot}
                        play={moves(`${team.id}:${bot.id}`, snap?.byBot.get(bot.id) ?? "idle")}
                      />
                      {bot.is_boss ? (
                        <>
                          <span className="sr-only">{bot.name}</span>
                          <BossNeedsYou teamId={team.id} className="absolute -right-1 -top-1 min-w-4 text-center" />
                        </>
                      ) : null}
                    </UnstyledButton>
                  ))}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    );
  }

  const pinnedTeams = arranged.filter((team) => team.pinned);
  const unpinnedTeams = arranged.filter((team) => !team.pinned);
  const showUnpinnedHeader = pinnedTeams.length > 0 && unpinnedTeams.length > 0;

  const renderTeamItem = (team: BotTeamSummary) => {
    const name = teamDisplayName(team);
    const isActive = team.id === activeTeamId;
    const expanded = isTeamExpanded(team.id);
    const latest = latestByTeam.get(team.id);
    const timeLabel = formatTeamTime(latest?.last_message_at ?? latest?.updated_at);
    const latestBot = latest?.bot_id ? team.bots.find((b) => b.id === latest.bot_id) : undefined;
    const latestTitle = latest?.title?.trim() ?? "";
    const preview =
      latestBot && latestTitle
        ? `${latestBot.name}: ${latestTitle}`
        : !isActive && latestTitle
          ? latestTitle
          : team.description.trim() || (latest ? "Recent chat" : "No chats yet");
    const teamBots = sortBotsBossFirst(team.bots);
    const snap = signalsByTeam.get(team.id);
    const teamSignal: TeamSignal = snap?.signal ?? "idle";
    const workingCount = snap?.workingCount ?? 0;
    const accordionId = `team-bots-${team.id}`;
    const Chevron = expanded ? ChevronDown : ChevronRight;

    return (
      <div key={team.id} data-team-item={team.id} data-team-pinned={team.pinned ? "true" : "false"} className="flex flex-col">
        <div
          data-team-row={team.id}
          {...rowHandlers(team.id)}
          data-team-active={isActive ? "true" : undefined}
          data-team-signal={teamSignal !== "idle" ? teamSignal : undefined}
          className={cn(
            "group/team-row flex items-center gap-0.5 rounded-control px-1 transition-colors duration-(--duration-fast) ease-(--ease-standard)",
            showPreview ? TEAM_LIST_SIZE.teamRow : TEAM_LIST_SIZE.teamRowQuiet,
            isActive ? "bg-shell-selected text-foreground" : "text-foreground hover:bg-shell-hover",
          )}
        >
          <UnstyledButton
            type="button"
            data-team-select={team.id}
            aria-label={`${name} settings${teamSignal !== "idle" ? ` (${signalText(teamSignal, snap?.counts, snap?.budgetCount)})` : ""}`}
            title="Team settings"
            aria-current={isActive ? "true" : undefined}
            onClick={() => openTeamSettings(team.id)}
            className={cn("flex min-w-0 flex-1 items-center self-stretch rounded-control px-0.5 text-left", TEAM_LIST_SIZE.avatarGap)}
          >
            <TeamAvatar
              name={name}
              colorFrom={team.color_from}
              colorTo={team.color_to}
              active={isActive}
              signal={teamSignal}
              counts={snap?.counts}
              budgetCount={snap?.budgetCount}
              still={expanded}
              avatar={team}
              play={moves(team.id, teamSignal)}
            />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="flex items-baseline gap-1">
                <span className={cn("min-w-0 flex-1 truncate font-medium text-foreground", TEAM_LIST_SIZE.teamName)}>
                  {name}
                </span>
                {team.default_work_mode === "full_access" ? (
                  <Zap
                    className="icon-sm shrink-0 self-center text-destructive-text"
                    strokeWidth={1.75}
                    aria-label="Full access"
                  />
                ) : null}
                {timeLabel ? (
                  <span className="shrink-0 text-caption tabular-nums text-muted-foreground">
                    {timeLabel}
                  </span>
                ) : null}
              </span>
              {showPreview ? (
                <span className={cn("truncate text-muted-foreground", TEAM_LIST_SIZE.sub)}>
                  {workingCount > 0 ? (
                    <span className="mr-1 font-medium text-muted-foreground">
                      {`${workingCount} working`}
                    </span>
                  ) : null}
                  {preview}
                </span>
              ) : null}
            </span>
          </UnstyledButton>
          <div className="flex shrink-0 items-center">
            {isFallback ? null : (
              <div className="flex shrink-0 overflow-hidden transition-[width,opacity] duration-(--duration-fast) ease-(--ease-standard) [@media(hover:hover)]:pointer-events-none [@media(hover:hover)]:w-0 [@media(hover:hover)]:opacity-0 group-hover/team-row:pointer-events-auto group-hover/team-row:w-6 group-hover/team-row:opacity-100 group-focus-within/team-row:pointer-events-auto group-focus-within/team-row:w-6 group-focus-within/team-row:opacity-100">
                <IconButton
                  data-team-pin={team.id}
                  label={team.pinned ? `Unpin ${name}` : `Pin ${name}`}
                  pressed={team.pinned}
                  size={24}
                  onClick={() => togglePin(team.id, !team.pinned)}
                >
                  {team.pinned ? (
                    <PinOff className="icon-sm" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <Pin className="icon-sm" strokeWidth={1.75} aria-hidden="true" />
                  )}
                </IconButton>
              </div>
            )}
            <IconButton
              data-team-toggle={team.id}
              label={expanded ? `Collapse bots for ${name}` : `Expand bots for ${name}`}
              aria-expanded={expanded}
              aria-controls={accordionId}
              size={24}
              onClick={() => handleToggleAccordion(team.id)}
            >
              <Chevron className="icon-sm" strokeWidth={1.75} aria-hidden="true" />
            </IconButton>
          </div>
        </div>
        {expanded ? (
          <div
            id={accordionId}
            data-team-bots={team.id}
            className={cn("mt-0.5 flex flex-col pb-1", TEAM_LIST_SIZE.botIndent, TEAM_LIST_SIZE.botGap)}
          >
            {teamBots.length === 0 ? (
              <p className="px-2 py-1 text-caption text-muted-foreground">No bots yet</p>
            ) : (
              teamBots.map((bot) => {
                const latestBotChat = latestByBot.get(`${team.id}:${bot.id}`);
                const botSub =
                  latestBotChat?.title?.trim() || (bot.is_boss ? "Orchestrator" : formatRoleTag(bot.role_tag));
                const botSignal: TeamSignal = snap?.byBot.get(bot.id) ?? "idle";
                return (
                  <UnstyledButton
                    key={bot.id}
                    type="button"
                    data-bot-row={bot.id}
                    {...rowHandlers(`${team.id}:${bot.id}`)}
                    data-bot-boss={bot.is_boss ? "true" : undefined}
                    data-bot-signal={botSignal !== "idle" ? botSignal : undefined}
                    onClick={() => handleSelectBot(team, bot)}
                    className={cn(
                      "flex w-full items-center rounded-control px-1.5 text-left transition-colors duration-(--duration-fast) ease-(--ease-standard) hover:bg-surface-2",
                      showPreview ? TEAM_LIST_SIZE.botRow : TEAM_LIST_SIZE.botRowQuiet,
                      TEAM_LIST_SIZE.avatarGap,
                    )}
                  >
                    <TeamAvatar
                      name={bot.name}
                      colorFrom={bot.color_from}
                      colorTo={bot.color_to}
                      size="bot"
                      signal={botSignal}
                      counts={snap?.byBotCounts.get(bot.id)}
                      signalTarget="bot"
                      avatar={bot}
                      play={moves(`${team.id}:${bot.id}`, botSignal)}
                    />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className={cn("flex items-center gap-1 font-medium text-foreground", TEAM_LIST_SIZE.botName)}>
                        {bot.is_boss ? (
                          <Crown
                            className="icon-sm shrink-0 text-status-warning-text"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        ) : null}
                        <span className="min-w-0 truncate">{bot.name}</span>
                      </span>
                      {showPreview ? <span className={cn("truncate text-muted-foreground", TEAM_LIST_SIZE.sub)}>{botSub}</span> : null}
                    </span>
                    {bot.is_boss ? <BossNeedsYou teamId={team.id} className="min-w-4 text-center" /> : null}
                  </UnstyledButton>
                );
              })
            )}
            {onNewBot ? (
              <UnstyledButton
                type="button"
                data-team-new-bot={team.id}
                onClick={() => onNewBot(team.id)}
                className="flex min-h-7 w-full items-center gap-1.5 rounded-control px-1.5 py-1 text-left text-caption text-muted-foreground transition-colors duration-(--duration-fast) ease-(--ease-standard) hover:bg-surface-2 hover:text-foreground"
              >
                <Plus className="icon-sm shrink-0" strokeWidth={1.75} aria-hidden="true" />
                New bot
              </UnstyledButton>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <div data-team-list="expanded" className="sidebar-scroll scroll-fade flex min-h-0 flex-col gap-0.5 overflow-y-auto pl-0.5 pb-1">
      {pinnedTeams.map(renderTeamItem)}
      {showUnpinnedHeader ? (
        <p className="px-2 pb-0.5 pt-2 text-caption text-muted-foreground">Unpinned</p>
      ) : null}
      {unpinnedTeams.map(renderTeamItem)}
    </div>
  );
}
