import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  teamDisplayName,
  useBotTeams,
  type BotTeamSummary,
  type TeamQuietHours,
} from "@/lib/bot-teams-api";
import { backgroundApi } from "@/lib/bg-command";
import { useChatStore } from "@/lib/chat-store";
import { STALE_GENERATING_MS } from "@/lib/conversation-status";
import type { ConversationRow } from "@/lib/conversations";
import { inboxApi, type InboxItem } from "@/lib/inbox-api";
import { agentRunsApi } from "@/lib/settings-api";
import {
  activityApi,
  historyApi,
  scheduleApi,
  tasksApi,
  type ActivityItem,
  type ActivitySource,
  type ActivityStatus,
} from "@/lib/tasks-api";
import {
  getAllAgentStatuses,
  useAgentStatusVersion,
  type AgentStatusEntry,
} from "@/lib/terminal/agent-status";
import {
  DEFAULT_TEAM_ID,
  collectLiveTabsByTeam,
  useActiveTeamId,
  useWorkspaceLayout,
  type WorkspaceTab,
} from "@/lib/workspace";

/** Prioritas tunggal sinyal lintas Team: attention > unread > working > idle (ADR §18.9). */
export type TeamSignal = "attention" | "unread" | "working" | "idle";

export const SIGNAL_PRIORITY: Record<TeamSignal, number> = {
  idle: 0,
  working: 1,
  unread: 2,
  attention: 3,
};

export const SIGNAL_LABEL: Record<Exclude<TeamSignal, "idle">, string> = {
  attention: "Needs attention",
  unread: "Unread activity",
  working: "Working in background",
};

/** Peristiwa penting yang selalu menembus mute & jam tenang Team (selaras `services/agent/team_runtime.py`). */
export const ESSENTIAL_SIGNAL_EVENTS = new Set([
  "attention",
  "needs_approval",
  "approval",
  "approval_expired",
  "budget",
  "budget_100",
  "escalation",
]);

export const CROSS_TEAM_ACTIVITY_QUERY_KEY = ["cross-team-activity"] as const;
export const DEFAULT_TOAST_COOLDOWN_MS = 15_000;

const TIME_HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function pickHigherSignal(a: TeamSignal, b: TeamSignal): TeamSignal {
  return SIGNAL_PRIORITY[b] > SIGNAL_PRIORITY[a] ? b : a;
}

function parseHhmm(value: string | undefined): number | null {
  if (typeof value !== "string") return null;
  const match = TIME_HHMM_RE.exec(value.trim());
  if (!match) return null;
  return Number.parseInt(match[1]!, 10) * 60 + Number.parseInt(match[2]!, 10);
}

function minutesInTimezone(nowMs: number, timeZone?: string): number {
  const date = new Date(nowMs);
  if (timeZone && timeZone.trim()) {
    try {
      const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: timeZone.trim(),
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).formatToParts(date);
      const hour = Number.parseInt(parts.find((p) => p.type === "hour")?.value ?? "", 10);
      const minute = Number.parseInt(parts.find((p) => p.type === "minute")?.value ?? "", 10);
      if (Number.isFinite(hour) && Number.isFinite(minute)) return hour * 60 + minute;
    } catch {
      // Zona waktu tak dikenal: jatuh ke waktu lokal browser.
    }
  }
  return date.getHours() * 60 + date.getMinutes();
}

export function isTeamQuietHours(
  quietHours: TeamQuietHours | null | undefined,
  nowMs = Date.now(),
): boolean {
  if (!quietHours || quietHours.enabled === false) return false;
  const startMin = parseHhmm(quietHours.start);
  const endMin = parseHhmm(quietHours.end);
  if (startMin === null || endMin === null || startMin === endMin) return false;
  const currentMin = minutesInTimezone(nowMs, quietHours.timezone);
  if (startMin < endMin) return currentMin >= startMin && currentMin < endMin;
  return currentMin >= startMin || currentMin < endMin;
}

export function isTeamMuted(
  team: Pick<BotTeamSummary, "muted" | "muted_until"> | null | undefined,
  nowMs = Date.now(),
): boolean {
  if (!team) return false;
  if (team.muted) return true;
  if (typeof team.muted_until === "string" && team.muted_until.trim()) {
    const untilMs = Date.parse(team.muted_until);
    if (Number.isFinite(untilMs) && untilMs > nowMs) return true;
  }
  return false;
}

export function isTeamSilenced(
  team: Pick<BotTeamSummary, "muted" | "muted_until" | "quiet_hours"> | null | undefined,
  nowMs = Date.now(),
): { silenced: boolean; reason: "muted" | "quiet_hours" | null } {
  if (isTeamMuted(team, nowMs)) return { silenced: true, reason: "muted" };
  if (isTeamQuietHours(team?.quiet_hours, nowMs)) return { silenced: true, reason: "quiet_hours" };
  return { silenced: false, reason: null };
}

export function shouldToastForTeamEvent(params: {
  team: Pick<BotTeamSummary, "id" | "muted" | "muted_until" | "quiet_hours"> | null | undefined;
  activeTeamId: string;
  eventKind: string;
  isEssential?: boolean;
  nowMs?: number;
}): boolean {
  const { team, activeTeamId, eventKind, isEssential = false, nowMs = Date.now() } = params;
  if (!team || team.id === activeTeamId) return false;
  if (isEssential || ESSENTIAL_SIGNAL_EVENTS.has(eventKind)) return true;
  return !isTeamSilenced(team, nowMs).silenced;
}

export type CrossTeamActivitySource = ActivitySource | "inbox" | "terminal";

/** Label asal baris di jendela Activity (AC-3); Item punya label sendiri. */
export type ActivityOrigin = "Permission" | "Chat" | "Agent" | "Schedule";

function feedOrigin(act: ActivityItem): ActivityOrigin {
  if (act.status === "waiting" && act.reason === "approval") return "Permission";
  if (act.source === "job_run") return "Schedule";
  return act.source === "task" || act.source === "pending" ? "Chat" : "Agent";
}

function inboxOrigin(item: InboxItem, status: ActivityStatus): ActivityOrigin {
  if (item.kind === "request") return "Permission";
  if (item.kind === "question") return item.decision ? "Permission" : "Chat";
  return item.kind === "background" && status === "waiting" ? "Permission" : "Agent";
}

export type CrossTeamActivityItem = {
  origin: ActivityOrigin;
  key: string;
  id: string;
  source: CrossTeamActivitySource;
  status: ActivityStatus;
  teamId: string;
  teamName: string;
  botId: string | null;
  botName: string | null;
  conversationId: string | null;
  tabId: string | null;
  title: string;
  summary: string;
  reason: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  unread: boolean;
  stoppable: boolean;
  isEssential: boolean;
};

export type TeamSignalSnapshot = {
  teamId: string;
  signal: TeamSignal;
  attentionCount: number;
  unreadCount: number;
  workingCount: number;
  byBot: Map<string, TeamSignal>;
  topItem: CrossTeamActivityItem | null;
  silenced: boolean;
  silenceReason: "muted" | "quiet_hours" | null;
};

export type CrossTeamSignalsResult = {
  byTeam: Map<string, TeamSignalSnapshot>;
  activityItems: CrossTeamActivityItem[];
  waitingCount: number;
  runningCount: number;
  unreadCount: number;
};

const STOPPABLE_SOURCES = new Set<CrossTeamActivitySource>([
  "task",
  "background_run",
  "agent_run",
  "subagent_run",
  "job_run",
]);

function isBudgetEscalation(item: InboxItem): boolean {
  if (item.kind !== "budget") return false;
  const hay = `${item.title} ${item.detail}`.toLowerCase();
  return hay.includes("100%") || hay.includes("limit reached") || hay.includes("stopped") || hay.includes("exceeded");
}

function inboxItemSignal(item: InboxItem): { signal: TeamSignal; isEssential: boolean; status: ActivityStatus } | null {
  if (item.done) return null;
  if (item.kind === "question" || item.kind === "request") {
    return { signal: "attention", isEssential: true, status: "waiting" };
  }
  if (item.kind === "background") {
    if (item.detail.toLowerCase().includes("approval")) {
      return { signal: "attention", isEssential: true, status: "waiting" };
    }
    if (item.detail.toLowerCase().includes("running")) {
      return { signal: "working", isEssential: false, status: "running" };
    }
    return item.actionable ? { signal: "unread", isEssential: false, status: "done" } : null;
  }
  if (item.kind === "budget") {
    const essential = isBudgetEscalation(item);
    return {
      signal: essential ? "attention" : "unread",
      isEssential: essential,
      status: essential ? "waiting" : "failed",
    };
  }
  if (item.kind === "screening") {
    return { signal: "unread", isEssential: false, status: "waiting" };
  }
  return null;
}

function terminalSignalForStatus(entry: AgentStatusEntry): { signal: TeamSignal; status: ActivityStatus; isEssential: boolean } | null {
  if (entry.status === "waiting") return { signal: "attention", status: "waiting", isEssential: true };
  if (entry.status === "error") return { signal: "attention", status: "failed", isEssential: true };
  if (entry.status === "working") return { signal: "working", status: "running", isEssential: false };
  if (entry.status === "done") return { signal: "unread", status: "done", isEssential: false };
  return null;
}

const STATUS_ORDER: Record<ActivityStatus, number> = {
  waiting: 0,
  running: 1,
  paused: 2,
  failed: 3,
  done: 4,
  cancelled: 5,
};

function compareActivityItems(a: CrossTeamActivityItem, b: CrossTeamActivityItem): number {
  const rankDiff = STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
  if (rankDiff !== 0) return rankDiff;
  const aTime = Date.parse(a.updatedAt ?? a.createdAt ?? "") || 0;
  const bTime = Date.parse(b.updatedAt ?? b.createdAt ?? "") || 0;
  return bTime - aTime;
}

function makeEmptySnapshot(team: BotTeamSummary, nowMs: number): TeamSignalSnapshot {
  const silence = isTeamSilenced(team, nowMs);
  return {
    teamId: team.id,
    signal: "idle",
    attentionCount: 0,
    unreadCount: 0,
    workingCount: 0,
    byBot: new Map(),
    topItem: null,
    silenced: silence.silenced,
    silenceReason: silence.reason,
  };
}

export function computeCrossTeamSignals(input: {
  teams: readonly BotTeamSummary[];
  conversations: readonly ConversationRow[];
  liveConversationIds: readonly string[];
  viewingConversationId: string | null;
  inboxItems: readonly InboxItem[];
  activityItems: readonly ActivityItem[];
  terminalStatuses?: ReadonlyMap<string, AgentStatusEntry>;
  liveTabsByTeam?: ReadonlyMap<string, readonly WorkspaceTab[]>;
  nowMs?: number;
}): CrossTeamSignalsResult {
  const nowMs = input.nowMs ?? Date.now();
  const teamMap = new Map<string, BotTeamSummary>();
  const byTeam = new Map<string, TeamSignalSnapshot>();
  const botNameMap = new Map<string, string>();

  for (const team of input.teams) {
    teamMap.set(team.id, team);
    byTeam.set(team.id, makeEmptySnapshot(team, nowMs));
    for (const bot of team.bots) {
      botNameMap.set(bot.id, bot.name);
    }
  }

  const ensureSnapshot = (teamId: string): TeamSignalSnapshot => {
    const clean = teamId || DEFAULT_TEAM_ID;
    let snap = byTeam.get(clean);
    if (!snap) {
      snap = {
        teamId: clean,
        signal: "idle",
        attentionCount: 0,
        unreadCount: 0,
        workingCount: 0,
        byBot: new Map(),
        topItem: null,
        silenced: false,
        silenceReason: null,
      };
      byTeam.set(clean, snap);
    }
    return snap;
  };

  const resolveTeamName = (teamId: string, fallback?: string | null): string => {
    const team = teamMap.get(teamId);
    if (team) return teamDisplayName(team);
    if (fallback && fallback.trim()) return fallback.trim();
    return teamId === DEFAULT_TEAM_ID ? "General" : teamId;
  };

  const applySignal = (
    teamId: string,
    botId: string | null,
    signal: TeamSignal,
    item?: CrossTeamActivityItem,
  ) => {
    if (signal === "idle") return;
    const snap = ensureSnapshot(teamId);
    snap.signal = pickHigherSignal(snap.signal, signal);
    if (signal === "attention") snap.attentionCount += 1;
    else if (signal === "unread") snap.unreadCount += 1;
    else if (signal === "working") snap.workingCount += 1;

    if (botId) {
      const prevBot = snap.byBot.get(botId) ?? "idle";
      snap.byBot.set(botId, pickHigherSignal(prevBot, signal));
    }
    if (item) {
      if (!snap.topItem) {
        snap.topItem = item;
      } else {
        const curSig: TeamSignal =
          snap.topItem.status === "waiting"
            ? "attention"
            : snap.topItem.status === "running"
              ? "working"
              : "unread";
        if (SIGNAL_PRIORITY[signal] > SIGNAL_PRIORITY[curSig]) {
          snap.topItem = item;
        }
      }
    }
  };

  const convMap = new Map<string, ConversationRow>();
  for (const conv of input.conversations) {
    if (conv.archived) continue;
    convMap.set(conv.id, conv);
  }

  const liveSet = new Set(input.liveConversationIds);
  const feedItems: CrossTeamActivityItem[] = [];
  const waitingConvIds = new Set<string>();
  const runningConvIds = new Set<string>();

  // 1. Unified backend activity feed
  for (const act of input.activityItems) {
    const conv = act.conversation_id ? convMap.get(act.conversation_id) : undefined;
    const teamId = conv?.team_id || DEFAULT_TEAM_ID;
    const botId = conv?.bot_id ?? null;
    const botName = botId ? (botNameMap.get(botId) ?? null) : null;
    const isEssential = act.status === "waiting" || act.reason === "approval" || act.reason === "budget";
    const entry: CrossTeamActivityItem = {
      key: `${act.source}:${act.id}`,
      id: act.id,
      source: act.source,
      origin: feedOrigin(act),
      status: act.status,
      teamId,
      teamName: resolveTeamName(teamId),
      botId,
      botName,
      conversationId: act.conversation_id,
      tabId: null,
      title: act.title || act.summary || "Activity",
      summary: act.summary || "",
      reason: act.reason,
      createdAt: act.created_at,
      updatedAt: act.updated_at,
      unread: act.unread,
      stoppable: act.status === "running" && STOPPABLE_SOURCES.has(act.source),
      isEssential,
    };
    if (act.status === "waiting") {
      if (act.conversation_id) waitingConvIds.add(act.conversation_id);
      applySignal(teamId, botId, "attention", entry);
      feedItems.push(entry);
    } else if (act.status === "running") {
      if (act.conversation_id) runningConvIds.add(act.conversation_id);
      applySignal(teamId, botId, "working", entry);
      feedItems.push(entry);
    } else if (act.status === "failed" || (act.status === "done" && act.unread)) {
      if (act.unread) applySignal(teamId, botId, "unread", entry);
      feedItems.push(entry);
    }
  }

  // 2. Scoped Inbox items (approvals, questions, budget alerts, background approvals)
  for (const item of input.inboxItems) {
    const sig = inboxItemSignal(item);
    if (!sig) continue;
    const convId = item.link.route === "chat" ? (item.link.conversation ?? null) : null;
    const conv = convId ? convMap.get(convId) : undefined;
    const teamId = item.team_id || conv?.team_id || DEFAULT_TEAM_ID;
    const botId = item.bot_id ?? conv?.bot_id ?? null;
    const botName = item.bot_name ?? (botId ? (botNameMap.get(botId) ?? null) : null);

    // Avoid double-counting waiting items already represented in the activity feed for the same conversation
    if (sig.signal === "attention" && convId && waitingConvIds.has(convId) && item.kind === "question") {
      continue;
    }
    if (item.kind === "background" && sig.status === "running" && convId && runningConvIds.has(convId)) {
      continue;
    }

    const entry: CrossTeamActivityItem = {
      key: `inbox:${item.kind}:${item.id}`,
      id: item.background_id ?? item.id,
      source: item.kind === "background" ? "background_run" : "inbox",
      origin: inboxOrigin(item, sig.status),
      status: sig.status,
      teamId,
      teamName: resolveTeamName(teamId, item.team_name),
      botId,
      botName,
      conversationId: convId,
      tabId: null,
      title: item.title,
      summary: item.detail,
      reason: item.kind === "budget" ? "budget" : item.kind === "question" ? "approval" : null,
      createdAt: item.created_at,
      updatedAt: item.created_at,
      unread: sig.signal === "unread",
      stoppable: item.kind === "background" && sig.status === "running" && Boolean(item.background_id),
      isEssential: sig.isEssential,
    };
    if (convId && sig.signal === "attention") waitingConvIds.add(convId);
    if (convId && sig.signal === "working") runningConvIds.add(convId);
    applySignal(teamId, botId, sig.signal, entry);
    feedItems.push(entry);
  }

  // 3. Conversations (live streaming, server ai_status, unread)
  for (const conv of convMap.values()) {
    const teamId = conv.team_id || DEFAULT_TEAM_ID;
    const botId = conv.bot_id ?? null;
    const botName = botId ? (botNameMap.get(botId) ?? null) : null;
    const isLive = liveSet.has(conv.id);
    const changedAt = Date.parse(conv.ai_status_at);
    const freshGenerating =
      conv.ai_status === "generating" &&
      (!Number.isFinite(changedAt) || nowMs - changedAt < STALE_GENERATING_MS);

    if (conv.ai_status === "awaiting_input" && !isLive) {
      if (!waitingConvIds.has(conv.id)) {
        const entry: CrossTeamActivityItem = {
          key: `conv-wait:${conv.id}`,
          id: conv.id,
          source: "pending",
          origin: "Chat",
          status: "waiting",
          teamId,
          teamName: resolveTeamName(teamId),
          botId,
          botName,
          conversationId: conv.id,
          tabId: null,
          title: conv.title?.trim() || botName || "Conversation",
          summary: "Waiting for your reply",
          reason: "approval",
          createdAt: conv.ai_status_at || conv.updated_at,
          updatedAt: conv.ai_status_at || conv.updated_at,
          unread: false,
          stoppable: false,
          isEssential: true,
        };
        applySignal(teamId, botId, "attention", entry);
        feedItems.push(entry);
      } else {
        applySignal(teamId, botId, "attention");
      }
      continue;
    }

    if (isLive || freshGenerating) {
      if (!runningConvIds.has(conv.id)) {
        const entry: CrossTeamActivityItem = {
          key: `conv-run:${conv.id}`,
          id: conv.id,
          source: "task",
          origin: "Chat",
          status: "running",
          teamId,
          teamName: resolveTeamName(teamId),
          botId,
          botName,
          conversationId: conv.id,
          tabId: null,
          title: conv.title?.trim() || botName || "Conversation",
          summary: "Generating reply",
          reason: null,
          createdAt: conv.ai_status_at || conv.updated_at,
          updatedAt: conv.ai_status_at || conv.updated_at,
          unread: false,
          stoppable: false,
          isEssential: false,
        };
        applySignal(teamId, botId, "working", entry);
        feedItems.push(entry);
      } else {
        applySignal(teamId, botId, "working");
      }
      continue;
    }

    if (conv.unread && conv.id !== input.viewingConversationId) {
      const entry: CrossTeamActivityItem = {
        key: `conv-unread:${conv.id}`,
        id: conv.id,
        source: "task",
        origin: "Chat",
        status: "done",
        teamId,
        teamName: resolveTeamName(teamId),
        botId,
        botName,
        conversationId: conv.id,
        tabId: null,
        title: conv.title?.trim() || botName || "Conversation",
        summary: "Unread reply",
        reason: null,
        createdAt: conv.last_message_at ?? conv.updated_at,
        updatedAt: conv.last_message_at ?? conv.updated_at,
        unread: true,
        stoppable: false,
        isEssential: false,
      };
      applySignal(teamId, botId, "unread", entry);
    }
  }

  // 4. Terminal agent hook statuses across live tabs in all teams
  if (input.terminalStatuses && input.liveTabsByTeam) {
    for (const [teamId, tabs] of input.liveTabsByTeam.entries()) {
      for (const tab of tabs) {
        if (tab.kind !== "terminal") continue;
        const st = input.terminalStatuses.get(tab.id);
        if (!st) continue;
        const mapped = terminalSignalForStatus(st);
        if (!mapped) continue;
        const entry: CrossTeamActivityItem = {
          key: `term:${tab.id}`,
          id: tab.id,
          source: "terminal",
          origin: mapped.status === "waiting" ? "Permission" : "Agent",
          status: mapped.status,
          teamId,
          teamName: resolveTeamName(teamId),
          botId: tab.botId ?? null,
          botName: tab.botId ? (botNameMap.get(tab.botId) ?? null) : null,
          conversationId: null,
          tabId: tab.id,
          title: tab.customTitle?.trim() || tab.title || "Terminal",
          summary:
            st.status === "waiting"
              ? "Waiting for permission"
              : st.status === "error"
                ? "Terminal agent reported an error"
                : st.status === "working"
                  ? "Working in terminal"
                  : "Terminal agent finished",
          reason: st.status === "waiting" ? "approval" : null,
          createdAt: null,
          updatedAt: null,
          unread: mapped.signal === "unread",
          stoppable: false,
          isEssential: mapped.isEssential,
        };
        applySignal(teamId, tab.botId ?? null, mapped.signal, entry);
        if (mapped.status === "waiting" || mapped.status === "running" || mapped.status === "failed") {
          feedItems.push(entry);
        }
      }
    }
  }

  feedItems.sort(compareActivityItems);

  let waitingCount = 0;
  let runningCount = 0;
  let unreadCount = 0;
  for (const snap of byTeam.values()) {
    waitingCount += snap.attentionCount;
    runningCount += snap.workingCount;
    unreadCount += snap.unreadCount;
  }

  return {
    byTeam,
    activityItems: feedItems,
    waitingCount,
    runningCount,
    unreadCount,
  };
}

export type CrossTeamToastCandidate = {
  toastId: string;
  teamId: string;
  teamName: string;
  botId: string | null;
  botName: string | null;
  conversationId: string | null;
  tabId: string | null;
  signal: Exclude<TeamSignal, "idle">;
  title: string;
  description: string;
  isEssential: boolean;
};

/**
 * Pengontrol toast lintas Team dengan dedup & rate-limit per Team+jenis.
 * Snapshot pertama dijadikan baseline agar muat ulang aplikasi tidak membanjiri layar dengan toast lama.
 */
export class CrossTeamToastController {
  private seeded = false;
  private readonly cooldownMs: number;
  private readonly seenKeys = new Set<string>();
  private readonly lastTeamToastAt = new Map<string, number>();

  constructor(cooldownMs = DEFAULT_TOAST_COOLDOWN_MS) {
    this.cooldownMs = cooldownMs;
  }

  reset(): void {
    this.seeded = false;
    this.seenKeys.clear();
    this.lastTeamToastAt.clear();
  }

  evaluate(params: {
    teams: readonly BotTeamSummary[];
    activeTeamId: string;
    signals: CrossTeamSignalsResult;
    ready?: boolean;
    nowMs?: number;
  }): CrossTeamToastCandidate[] {
    const nowMs = params.nowMs ?? Date.now();
    const ready = params.ready ?? true;
    const teamMap = new Map(params.teams.map((t) => [t.id, t]));
    const candidates: CrossTeamToastCandidate[] = [];

    const activeKeys = new Set<string>();
    for (const [teamId, snap] of params.signals.byTeam.entries()) {
      if (snap.signal === "idle") continue;
      const item = snap.topItem;
      const eventKey = `${teamId}:${snap.signal}:${item?.key ?? "signal"}`;
      activeKeys.add(eventKey);

      if (!ready || !this.seeded) {
        this.seenKeys.add(eventKey);
        continue;
      }
      if (this.seenKeys.has(eventKey)) continue;
      this.seenKeys.add(eventKey);

      // Toast hanya untuk peristiwa penting (attention / unread), bukan start pasif working.
      if (snap.signal === "working") continue;

      const team = teamMap.get(teamId);
      const isEssential = snap.signal === "attention" || Boolean(item?.isEssential);
      const eventKind = isEssential ? "needs_approval" : snap.signal;
      if (
        !shouldToastForTeamEvent({
          team,
          activeTeamId: params.activeTeamId,
          eventKind,
          isEssential,
          nowMs,
        })
      ) {
        continue;
      }

      const rateKey = `${teamId}:${snap.signal}`;
      const prevAt = this.lastTeamToastAt.get(rateKey);
      if (prevAt !== undefined && nowMs - prevAt < this.cooldownMs) continue;
      this.lastTeamToastAt.set(rateKey, nowMs);

      const teamName = team ? teamDisplayName(team) : item?.teamName || teamId;
      const botName = item?.botName ?? null;
      const title =
        snap.signal === "attention"
          ? botName
            ? `${teamName} · ${botName} needs you`
            : `${teamName} needs attention`
          : snap.signal === "unread"
            ? botName
              ? `${teamName} · ${botName}`
              : `${teamName} · New activity`
            : `${teamName} is working`;
      const description =
        item?.summary?.trim() ||
        item?.title?.trim() ||
        (snap.signal === "attention"
          ? "Review the pending request."
          : snap.signal === "unread"
            ? "New response ready to read."
            : "Running in the background.");

      candidates.push({
        toastId: `cross-team:${teamId}:${snap.signal}`,
        teamId,
        teamName,
        botId: item?.botId ?? null,
        botName,
        conversationId: item?.conversationId ?? null,
        tabId: item?.tabId ?? null,
        signal: snap.signal,
        title,
        description,
        isEssential,
      });
    }

    // Bersihkan kunci yang sudah selesai agar sinyal baru berikutnya bisa muncul lagi.
    for (const key of this.seenKeys) {
      if (!activeKeys.has(key)) this.seenKeys.delete(key);
    }

    if (ready) this.seeded = true;
    return candidates;
  }
}

export async function stopCrossTeamActivityItem(item: CrossTeamActivityItem): Promise<void> {
  if (item.source === "task") {
    await tasksApi.stop(item.id);
    return;
  }
  if (item.source === "background_run") {
    await backgroundApi.cancel(item.id);
    return;
  }
  if (item.source === "agent_run") {
    await agentRunsApi.stop(item.id);
    return;
  }
  if (item.source === "subagent_run") {
    await historyApi.stopSubagentRun(item.id);
    return;
  }
  if (item.source === "job_run") {
    await scheduleApi.stopRun(item.id);
  }
}

/** Hook bersama sinyal lintas Team: memakai query cache TanStack (`bot-teams`, `inbox`, `cross-team-activity`). */
export function useCrossTeamSignals(): CrossTeamSignalsResult & {
  teams: BotTeamSummary[];
  activeTeamId: string;
  isReady: boolean;
} {
  const activeTeamId = useActiveTeamId();
  useWorkspaceLayout();
  const { teams, isLoading: teamsLoading } = useBotTeams();
  const { conversations, conversationId, liveConversationIds, conversationsLoaded } = useChatStore();
  const agentStatusVersion = useAgentStatusVersion();

  const inboxQuery = useQuery({
    queryKey: ["inbox"],
    queryFn: inboxApi.get,
    refetchInterval: 15_000,
    retry: false,
  });

  const activityQuery = useQuery({
    queryKey: CROSS_TEAM_ACTIVITY_QUERY_KEY,
    queryFn: () => activityApi.list(50),
    refetchInterval: 10_000,
    retry: false,
  });

  const result = useMemo(() => {
    void agentStatusVersion;
    return computeCrossTeamSignals({
      teams,
      conversations,
      liveConversationIds,
      viewingConversationId: conversationId,
      inboxItems: inboxQuery.data?.items ?? [],
      activityItems: activityQuery.data?.items ?? [],
      terminalStatuses: getAllAgentStatuses(),
      liveTabsByTeam: collectLiveTabsByTeam(),
    });
  }, [
    teams,
    conversations,
    liveConversationIds,
    conversationId,
    inboxQuery.data?.items,
    activityQuery.data?.items,
    agentStatusVersion,
  ]);

  const isReady = !teamsLoading && conversationsLoaded && !inboxQuery.isLoading && !activityQuery.isLoading;
  return { ...result, teams, activeTeamId, isReady };
}
