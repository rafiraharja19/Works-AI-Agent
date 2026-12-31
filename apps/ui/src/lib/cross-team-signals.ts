import { useCallback, useMemo } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import {
  teamDisplayName,
  useBotTeams,
  type BotTeamSummary,
  type TeamQuietHours,
} from "@/lib/bot-teams-api";
import { backgroundApi } from "@/lib/bg-command";
import { botItemsApi, botItemsKey, type BotItem } from "@/lib/bot-items-api";
import { useChatStore } from "@/lib/chat-store";
import { STALE_GENERATING_MS, STATUS_PRIORITY, type StatusState } from "@/lib/conversation-status";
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
  teamIdOfLayout,
  useActiveTeamId,
  useWorkspaceLayout,
  type WorkspaceTab,
} from "@/lib/workspace";

/** Keadaan yang ditampilkan per Team dan Bot (rencana-ikon-status-sidebar §3). */
export type TeamSignal = StatusState;

/** Sinyal kasar untuk toast, jam tenang, dan `topItem`: attention > unread > working > idle (ADR §18.9). */
export type ToastSignal = "attention" | "unread" | "working" | "idle";

const TOAST_PRIORITY: Record<ToastSignal, number> = { idle: 0, working: 1, unread: 2, attention: 3 };

export type StatusCounts = Record<Exclude<TeamSignal, "idle">, number>;

const emptyCounts = (): StatusCounts => ({ approval: 0, question: 0, failed: 0, unread: 0, working: 0 });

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
  return STATUS_PRIORITY[b] > STATUS_PRIORITY[a] ? b : a;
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
  /** Keadaan ikon status baris ini; `idle` = tanpa ikon. */
  state: TeamSignal;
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
  toastSignal: ToastSignal;
  counts: StatusCounts;
  /** Bagian dari `counts.failed` yang berasal dari batas anggaran. */
  budgetCount: number;
  attentionCount: number;
  unreadCount: number;
  workingCount: number;
  byBot: Map<string, TeamSignal>;
  byBotCounts: Map<string, StatusCounts>;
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

type Signal = { signal: ToastSignal; state: Exclude<TeamSignal, "idle">; status: ActivityStatus; isEssential: boolean };

const sig = (signal: ToastSignal, state: Signal["state"], status: ActivityStatus, isEssential = false): Signal => ({
  signal,
  state,
  status,
  isEssential,
});

function inboxItemSignal(item: InboxItem): Signal | null {
  if (item.done) return null;
  if (item.kind === "question") return sig("attention", item.waiting_kind ?? "question", "waiting", true);
  // `request` = permintaan Agent yang ditolak atau gagal.
  if (item.kind === "request") return sig("attention", "failed", "waiting", true);
  if (item.kind === "background") {
    const detail = item.detail.toLowerCase();
    if (detail.includes("approval")) return sig("attention", "approval", "waiting", true);
    if (detail.includes("running")) return sig("working", "working", "running");
    if (!item.actionable) return null;
    return sig("unread", detail.includes("failed") ? "failed" : "unread", "done");
  }
  if (item.kind === "budget") {
    return isBudgetEscalation(item) ? sig("attention", "failed", "waiting", true) : sig("unread", "unread", "failed");
  }
  if (item.kind === "screening") return sig("unread", "unread", "waiting");
  return null;
}

function terminalSignalForStatus(entry: AgentStatusEntry): Signal | null {
  if (entry.status === "waiting") return sig("attention", "approval", "waiting", true);
  if (entry.status === "error") return sig("attention", "failed", "failed", true);
  if (entry.status === "working") return sig("working", "working", "running");
  if (entry.status === "done") return sig("unread", "unread", "done");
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
    toastSignal: "idle",
    counts: emptyCounts(),
    budgetCount: 0,
    attentionCount: 0,
    unreadCount: 0,
    workingCount: 0,
    byBot: new Map(),
    byBotCounts: new Map(),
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
  botItems?: ReadonlyArray<{ teamId: string; item: BotItem }>;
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
        toastSignal: "idle",
        counts: emptyCounts(),
        budgetCount: 0,
        attentionCount: 0,
        unreadCount: 0,
        workingCount: 0,
        byBot: new Map(),
        byBotCounts: new Map(),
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

  const applyState = (teamId: string, botId: string | null, state: Exclude<TeamSignal, "idle">) => {
    const snap = ensureSnapshot(teamId);
    snap.counts[state] += 1;
    snap.signal = pickHigherSignal(snap.signal, state);
    if (botId) {
      const counts = snap.byBotCounts.get(botId) ?? emptyCounts();
      counts[state] += 1;
      snap.byBotCounts.set(botId, counts);
      snap.byBot.set(botId, pickHigherSignal(snap.byBot.get(botId) ?? "idle", state));
    }
  };

  const applyToast = (teamId: string, signal: ToastSignal, item: CrossTeamActivityItem) => {
    const snap = ensureSnapshot(teamId);
    if (TOAST_PRIORITY[signal] > TOAST_PRIORITY[snap.toastSignal]) snap.toastSignal = signal;
    if (signal === "attention") snap.attentionCount += 1;
    else if (signal === "unread") snap.unreadCount += 1;
    else if (signal === "working") snap.workingCount += 1;
    if (!snap.topItem) {
      snap.topItem = item;
      return;
    }
    const current: ToastSignal =
      snap.topItem.status === "waiting" ? "attention" : snap.topItem.status === "running" ? "working" : "unread";
    if (TOAST_PRIORITY[signal] > TOAST_PRIORITY[current]) snap.topItem = item;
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
  // Chat yang gagal tidak dihitung lagi sebagai belum dibaca.
  const failedConvIds = new Set<string>();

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
      state:
        act.status === "waiting"
          ? (act.waiting_kind ?? (act.reason === "approval" ? "approval" : "question"))
          : act.status === "running"
            ? "working"
            : act.status === "failed"
              ? "failed"
              : act.unread
                ? "unread"
                : "idle",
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
      applyState(teamId, botId, entry.state as Exclude<TeamSignal, "idle">);
      applyToast(teamId, "attention", entry);
      feedItems.push(entry);
    } else if (act.status === "running") {
      if (act.conversation_id) runningConvIds.add(act.conversation_id);
      applyState(teamId, botId, "working");
      applyToast(teamId, "working", entry);
      feedItems.push(entry);
    } else if (act.status === "failed" || (act.status === "done" && act.unread)) {
      if (act.unread) {
        const failed = act.status === "failed";
        if (failed && act.conversation_id) failedConvIds.add(act.conversation_id);
        applyState(teamId, botId, failed ? "failed" : "unread");
        applyToast(teamId, "unread", entry);
      }
      feedItems.push(entry);
    }
  }

  // 2. Scoped Inbox items (approvals, questions, budget alerts, background approvals)
  for (const item of input.inboxItems) {
    const found = inboxItemSignal(item);
    if (!found) continue;
    const convId = item.link.route === "chat" ? (item.link.conversation ?? null) : null;
    const conv = convId ? convMap.get(convId) : undefined;
    const teamId = item.team_id || conv?.team_id || DEFAULT_TEAM_ID;
    const botId = item.bot_id ?? conv?.bot_id ?? null;
    const botName = item.bot_name ?? (botId ? (botNameMap.get(botId) ?? null) : null);

    // Avoid double-counting waiting items already represented in the activity feed for the same conversation
    if (found.signal === "attention" && convId && waitingConvIds.has(convId) && item.kind === "question") {
      continue;
    }
    if (item.kind === "background" && found.status === "running" && convId && runningConvIds.has(convId)) {
      continue;
    }

    const entry: CrossTeamActivityItem = {
      key: `inbox:${item.kind}:${item.id}`,
      id: item.background_id ?? item.id,
      source: item.kind === "background" ? "background_run" : "inbox",
      origin: inboxOrigin(item, found.status),
      status: found.status,
      state: found.state,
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
      unread: found.signal === "unread",
      stoppable: item.kind === "background" && found.status === "running" && Boolean(item.background_id),
      isEssential: found.isEssential,
    };
    if (convId && found.status === "waiting" && (found.state === "question" || found.state === "approval")) waitingConvIds.add(convId);
    if (convId && found.signal === "working") runningConvIds.add(convId);
    if (item.kind === "budget" && found.state === "failed") ensureSnapshot(teamId).budgetCount += 1;
    applyState(teamId, botId, found.state);
    applyToast(teamId, found.signal, entry);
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
          state: conv.waiting_kind ?? "question",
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
        waitingConvIds.add(conv.id);
        applyState(teamId, botId, entry.state as Exclude<TeamSignal, "idle">);
        applyToast(teamId, "attention", entry);
        feedItems.push(entry);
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
          state: "working",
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
        applyState(teamId, botId, "working");
        applyToast(teamId, "working", entry);
        feedItems.push(entry);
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
        state: "unread",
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
      if (!failedConvIds.has(conv.id)) applyState(teamId, botId, "unread");
      applyToast(teamId, "unread", entry);
    }
  }

  // 4. Terminal agent hook statuses across live tabs in all teams
  if (input.terminalStatuses && input.liveTabsByTeam) {
    for (const [layoutKey, tabs] of input.liveTabsByTeam.entries()) {
      const teamId = teamIdOfLayout(layoutKey, input.teams);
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
          state: mapped.state,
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
        applyState(teamId, tab.botId ?? null, mapped.state);
        applyToast(teamId, mapped.signal, entry);
        if (mapped.status === "waiting" || mapped.status === "running" || mapped.status === "failed") {
          feedItems.push(entry);
        }
      }
    }
  }

  // 5. Item Bot "Needs you" = bertanya. Hanya ikon status: toast dan daftar Activity tidak berubah.
  for (const { teamId, item } of input.botItems ?? []) {
    if (item.status !== "needs_you" || waitingConvIds.has(item.conversation_id)) continue;
    applyState(teamId, item.bot_id, "question");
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
  signal: Exclude<ToastSignal, "idle">;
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
      if (snap.toastSignal === "idle") continue;
      const item = snap.topItem;
      const eventKey = `${teamId}:${snap.toastSignal}:${item?.key ?? "signal"}`;
      activeKeys.add(eventKey);

      if (!ready || !this.seeded) {
        this.seenKeys.add(eventKey);
        continue;
      }
      if (this.seenKeys.has(eventKey)) continue;
      this.seenKeys.add(eventKey);

      // Toast hanya untuk peristiwa penting (attention / unread), bukan start pasif working.
      if (snap.toastSignal === "working") continue;

      const team = teamMap.get(teamId);
      const isEssential = snap.toastSignal === "attention" || Boolean(item?.isEssential);
      const eventKind = isEssential ? "needs_approval" : snap.toastSignal;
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

      const rateKey = `${teamId}:${snap.toastSignal}`;
      const prevAt = this.lastTeamToastAt.get(rateKey);
      if (prevAt !== undefined && nowMs - prevAt < this.cooldownMs) continue;
      this.lastTeamToastAt.set(rateKey, nowMs);

      const teamName = team ? teamDisplayName(team) : item?.teamName || teamId;
      const botName = item?.botName ?? null;
      const title =
        snap.toastSignal === "attention"
          ? botName
            ? `${teamName} · ${botName} needs you`
            : `${teamName} needs attention`
          : snap.toastSignal === "unread"
            ? botName
              ? `${teamName} · ${botName}`
              : `${teamName} · New activity`
            : `${teamName} is working`;
      const description =
        item?.summary?.trim() ||
        item?.title?.trim() ||
        (snap.toastSignal === "attention"
          ? "Review the pending request."
          : snap.toastSignal === "unread"
            ? "New response ready to read."
            : "Running in the background.");

      candidates.push({
        toastId: `cross-team:${teamId}:${snap.toastSignal}`,
        teamId,
        teamName,
        botId: item?.botId ?? null,
        botName,
        conversationId: item?.conversationId ?? null,
        tabId: item?.tabId ?? null,
        signal: snap.toastSignal,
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

  // Query yang sama dengan panel Activity (cache bersama).
  const combineItems = useCallback(
    (queries: { data?: BotItem[] }[]) =>
      teams.flatMap((team, index) => (queries[index]?.data ?? []).map((item) => ({ teamId: team.id, item }))),
    [teams],
  );
  const botItems = useQueries({
    queries: teams.map((team) => ({
      queryKey: botItemsKey(team.id),
      queryFn: () => botItemsApi.list(team.id).then((data) => data.items),
      refetchInterval: 10_000,
      retry: false,
    })),
    combine: combineItems,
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
      botItems,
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
    botItems,
  ]);

  const isReady = !teamsLoading && conversationsLoaded && !inboxQuery.isLoading && !activityQuery.isLoading;
  return { ...result, teams, activeTeamId, isReady };
}
