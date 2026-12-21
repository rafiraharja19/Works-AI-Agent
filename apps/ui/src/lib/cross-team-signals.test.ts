import { describe, expect, it } from "vitest";
import type { BotTeamSummary } from "@/lib/bot-teams-api";
import type { ConversationRow } from "@/lib/conversations";
import {
  CrossTeamToastController,
  computeCrossTeamSignals,
  isTeamMuted,
  isTeamQuietHours,
  isTeamSilenced,
  pickHigherSignal,
  shouldToastForTeamEvent,
} from "@/lib/cross-team-signals";
import type { InboxItem } from "@/lib/inbox-api";
import type { ActivityItem } from "@/lib/tasks-api";
import type { AgentStatusEntry } from "@/lib/terminal/agent-status";
import type { WorkspaceTab } from "@/lib/workspace";

function makeTeam(overrides: Partial<BotTeamSummary> & { id: string; name: string }): BotTeamSummary {
  return {
    slug: overrides.id,
    description: "",
    color_from: "#0066d6",
    color_to: "#5aaaff",
    avatar_kind: "initials",
    avatar_ref: null,
    avatar_poster_ref: null,
    avatar_mime: null,
    pinned: true,
    sidebar_order: 0,
    is_default: overrides.id === "umum",
    archived: false,
    default_engine: "works",
    default_model: null,
    default_style: "balanced",
    default_work_mode: "auto",
    muted: false,
    created_at: "2026-12-20T00:00:00Z",
    updated_at: "2026-12-20T00:00:00Z",
    boss_id: null,
    bot_count: 0,
    non_boss_count: 0,
    bots: [],
    ...overrides,
  };
}

function makeConv(overrides: Partial<ConversationRow> & { id: string }): ConversationRow {
  return {
    title: "Chat",
    archived: false,
    pinned: false,
    unread: false,
    ai_status: "idle",
    ai_status_at: "2026-12-21T02:00:00Z",
    running_summary: null,
    summary_upto: null,
    last_message_at: "2026-12-21T02:00:00Z",
    created_at: "2026-12-21T01:00:00Z",
    updated_at: "2026-12-21T02:00:00Z",
    team_id: "umum",
    bot_id: null,
    ...overrides,
  };
}

describe("pickHigherSignal", () => {
  it("enforces strict priority attention > unread > working > idle", () => {
    expect(pickHigherSignal("idle", "working")).toBe("working");
    expect(pickHigherSignal("working", "unread")).toBe("unread");
    expect(pickHigherSignal("unread", "attention")).toBe("attention");
    expect(pickHigherSignal("attention", "unread")).toBe("attention");
    expect(pickHigherSignal("attention", "working")).toBe("attention");
    expect(pickHigherSignal("unread", "working")).toBe("unread");
  });
});

describe("mute & quiet hours", () => {
  it("supports boolean muted and ISO muted_until timestamps", () => {
    const now = Date.parse("2026-12-21T10:00:00Z");
    expect(isTeamMuted({ muted: false, muted_until: null }, now)).toBe(false);
    expect(isTeamMuted({ muted: true, muted_until: null }, now)).toBe(true);
    expect(isTeamMuted({ muted: false, muted_until: "2026-12-21T12:00:00Z" }, now)).toBe(true);
    expect(isTeamMuted({ muted: false, muted_until: "2026-12-21T09:59:00Z" }, now)).toBe(false);
  });

  it("handles daytime and overnight quiet hours with timezone", () => {
    const midnightUtc = Date.parse("2026-12-21T23:30:00Z");
    const morningUtc = Date.parse("2026-12-21T06:30:00Z");
    const noonUtc = Date.parse("2026-12-21T12:00:00Z");

    const overnight = { start: "22:00", end: "07:00", timezone: "UTC" };
    expect(isTeamQuietHours(overnight, midnightUtc)).toBe(true);
    expect(isTeamQuietHours(overnight, morningUtc)).toBe(true);
    expect(isTeamQuietHours(overnight, noonUtc)).toBe(false);

    const daytime = { start: "09:00", end: "17:00", timezone: "UTC" };
    expect(isTeamQuietHours(daytime, noonUtc)).toBe(true);
    expect(isTeamQuietHours(daytime, morningUtc)).toBe(false);

    expect(isTeamQuietHours({ ...overnight, enabled: false }, midnightUtc)).toBe(false);
  });

  it("lets essential events break through mute/quiet hours while suppressing non-essential ones", () => {
    const now = Date.parse("2026-12-21T23:30:00Z");
    const mutedTeam = makeTeam({ id: "coding", name: "Coding", muted: true });
    const quietTeam = makeTeam({
      id: "video",
      name: "Video",
      quiet_hours: { start: "22:00", end: "07:00", timezone: "UTC" },
    });

    expect(isTeamSilenced(mutedTeam, now)).toEqual({ silenced: true, reason: "muted" });
    expect(isTeamSilenced(quietTeam, now)).toEqual({ silenced: true, reason: "quiet_hours" });

    // Non-essential suppressed
    expect(shouldToastForTeamEvent({ team: mutedTeam, activeTeamId: "umum", eventKind: "unread", nowMs: now })).toBe(false);
    expect(shouldToastForTeamEvent({ team: mutedTeam, activeTeamId: "umum", eventKind: "working", nowMs: now })).toBe(false);
    expect(shouldToastForTeamEvent({ team: quietTeam, activeTeamId: "umum", eventKind: "unread", nowMs: now })).toBe(false);

    // Essential always breaks through
    expect(shouldToastForTeamEvent({ team: mutedTeam, activeTeamId: "umum", eventKind: "attention", isEssential: true, nowMs: now })).toBe(true);
    expect(shouldToastForTeamEvent({ team: mutedTeam, activeTeamId: "umum", eventKind: "needs_approval", nowMs: now })).toBe(true);
    expect(shouldToastForTeamEvent({ team: mutedTeam, activeTeamId: "umum", eventKind: "budget_100", nowMs: now })).toBe(true);
    expect(shouldToastForTeamEvent({ team: quietTeam, activeTeamId: "umum", eventKind: "escalation", nowMs: now })).toBe(true);

    // Never toasts for active team
    expect(shouldToastForTeamEvent({ team: mutedTeam, activeTeamId: "coding", eventKind: "attention", isEssential: true, nowMs: now })).toBe(false);
  });
});

describe("computeCrossTeamSignals", () => {
  const nowMs = Date.parse("2026-12-21T02:05:00Z");
  const teams: BotTeamSummary[] = [
    makeTeam({ id: "umum", name: "General" }),
    makeTeam({
      id: "video",
      name: "Video Creation",
      bots: [
        { id: "b-nar", slug: "nar", name: "Narrator", role_tag: "writer", is_boss: false, archived: false, color_from: "#7c3aed", color_to: "#c084fc", avatar_kind: "initials", avatar_ref: null, avatar_poster_ref: null, avatar_mime: null },
        { id: "b-aud", slug: "aud", name: "Auditor", role_tag: "auditor", is_boss: false, archived: false, color_from: "#a16207", color_to: "#facc15", avatar_kind: "initials", avatar_ref: null, avatar_poster_ref: null, avatar_mime: null },
      ],
    }),
    makeTeam({
      id: "coding",
      name: "Coding",
      muted: true,
      bots: [
        { id: "b-be", slug: "be", name: "Backend", role_tag: "backend", is_boss: false, archived: false, color_from: "#187034", color_to: "#34c759", avatar_kind: "initials", avatar_ref: null, avatar_poster_ref: null, avatar_mime: null },
      ],
    }),
  ];

  it("aggregates conversations, inbox, activity, and terminal hooks with single highest priority", () => {
    const conversations: ConversationRow[] = [
      makeConv({ id: "c-vid-1", team_id: "video", bot_id: "b-nar", unread: true, ai_status: "idle" }),
      makeConv({ id: "c-vid-2", team_id: "video", bot_id: "b-aud", ai_status: "generating", ai_status_at: "2026-12-21T02:04:00Z" }),
      makeConv({ id: "c-cod-1", team_id: "coding", bot_id: "b-be", unread: true, ai_status: "awaiting_input" }),
      makeConv({ id: "c-stale", team_id: "umum", ai_status: "generating", ai_status_at: "2026-12-21T00:00:00Z" }),
    ];

    const inboxItems: InboxItem[] = [
      {
        id: "bud-1",
        kind: "budget",
        title: "Coding reached 100% monthly budget",
        detail: "New runs stopped.",
        created_at: "2026-12-21T02:04:30Z",
        actionable: false,
        team_id: "coding",
        team_name: "Coding",
        link: { route: "settings", section: "usage" },
      },
    ];

    const activityItems: ActivityItem[] = [
      {
        source: "background_run",
        id: "bg-1",
        status: "running",
        reason: null,
        title: "Render cut list",
        summary: "Running ffmpeg",
        conversation_id: "c-vid-2",
        created_at: "2026-12-21T02:02:00Z",
        updated_at: "2026-12-21T02:04:00Z",
        unread: false,
      },
    ];

    const terminalStatuses = new Map<string, AgentStatusEntry>([
      ["term-1", { status: "working", source: "hook" }],
    ]);
    const liveTabsByTeam = new Map<string, WorkspaceTab[]>([
      ["umum", [{ id: "term-1", kind: "terminal", title: "Claude Code", shellId: "pwsh" } as WorkspaceTab]],
    ]);

    const res = computeCrossTeamSignals({
      teams,
      conversations,
      liveConversationIds: [],
      viewingConversationId: null,
      inboxItems,
      activityItems,
      terminalStatuses,
      liveTabsByTeam,
      nowMs,
    });

    // Coding has attention (awaiting_input + budget 100%) > unread
    expect(res.byTeam.get("coding")?.signal).toBe("attention");
    expect(res.byTeam.get("coding")?.silenced).toBe(true);
    expect(res.byTeam.get("coding")?.byBot.get("b-be")).toBe("attention");

    // Video has unread (b-nar) > working (b-aud)
    expect(res.byTeam.get("video")?.signal).toBe("unread");
    expect(res.byTeam.get("video")?.byBot.get("b-nar")).toBe("unread");
    expect(res.byTeam.get("video")?.byBot.get("b-aud")).toBe("working");

    // General ignores stale generating (>20m) but picks up live terminal hook working
    expect(res.byTeam.get("umum")?.signal).toBe("working");

    // Activity feed includes waiting first, then running
    expect(res.activityItems[0]?.status).toBe("waiting");
    expect(res.activityItems.some((i) => i.id === "bg-1" && i.stoppable)).toBe(true);
    expect(res.activityItems.some((i) => i.source === "terminal" && i.teamId === "umum")).toBe(true);
  });
});

describe("CrossTeamToastController", () => {
  const teams = [
    makeTeam({ id: "umum", name: "General" }),
    makeTeam({ id: "video", name: "Video Creation" }),
    makeTeam({ id: "coding", name: "Coding", muted: true }),
  ];

  it("skips initial baseline, dedups, rate-limits, and ignores active team", () => {
    const controller = new CrossTeamToastController(15_000);
    const t0 = Date.parse("2026-12-21T02:00:00Z");

    const initialSignals = computeCrossTeamSignals({
      teams,
      conversations: [makeConv({ id: "c1", team_id: "video", unread: true })],
      liveConversationIds: [],
      viewingConversationId: null,
      inboxItems: [],
      activityItems: [],
      nowMs: t0,
    });

    // Before ready, keys are silently recorded without firing or locking baseline
    expect(controller.evaluate({ teams, activeTeamId: "umum", signals: initialSignals, ready: false, nowMs: t0 })).toEqual([]);
    // First ready baseline also emits nothing
    expect(controller.evaluate({ teams, activeTeamId: "umum", signals: initialSignals, ready: true, nowMs: t0 + 100 })).toEqual([]);

    // Passive background "working" state never spams a toast
    const workingOnly = computeCrossTeamSignals({
      teams,
      conversations: [
        makeConv({ id: "c1", team_id: "video", unread: true }),
        makeConv({ id: "c-work", team_id: "coding", ai_status: "generating", ai_status_at: "2026-12-21T02:00:00Z" }),
      ],
      liveConversationIds: [],
      viewingConversationId: null,
      inboxItems: [],
      activityItems: [],
      nowMs: t0 + 500,
    });
    expect(controller.evaluate({ teams, activeTeamId: "umum", signals: workingOnly, nowMs: t0 + 500 })).toEqual([]);

    // Active team attention emits nothing
    const activeAttention = computeCrossTeamSignals({
      teams,
      conversations: [
        makeConv({ id: "c1", team_id: "video", unread: true }),
        makeConv({ id: "c2", team_id: "umum", ai_status: "awaiting_input" }),
      ],
      liveConversationIds: [],
      viewingConversationId: null,
      inboxItems: [],
      activityItems: [],
      nowMs: t0 + 1000,
    });
    expect(controller.evaluate({ teams, activeTeamId: "umum", signals: activeAttention, nowMs: t0 + 1000 })).toEqual([]);

    // Muted team non-essential unread suppressed
    const mutedUnread = computeCrossTeamSignals({
      teams,
      conversations: [makeConv({ id: "c3", team_id: "coding", unread: true })],
      liveConversationIds: [],
      viewingConversationId: null,
      inboxItems: [],
      activityItems: [],
      nowMs: t0 + 2000,
    });
    expect(controller.evaluate({ teams, activeTeamId: "umum", signals: mutedUnread, nowMs: t0 + 2000 })).toEqual([]);

    // Muted team essential attention BREAKS THROUGH
    const mutedAttention = computeCrossTeamSignals({
      teams,
      conversations: [makeConv({ id: "c4", team_id: "coding", ai_status: "awaiting_input", title: "Fix migration" })],
      liveConversationIds: [],
      viewingConversationId: null,
      inboxItems: [],
      activityItems: [],
      nowMs: t0 + 3000,
    });
    const first = controller.evaluate({ teams, activeTeamId: "umum", signals: mutedAttention, nowMs: t0 + 3000 });
    expect(first).toHaveLength(1);
    expect(first[0]?.teamId).toBe("coding");
    expect(first[0]?.signal).toBe("attention");

    // Duplicate same event emits nothing
    expect(controller.evaluate({ teams, activeTeamId: "umum", signals: mutedAttention, nowMs: t0 + 4000 })).toEqual([]);

    // Different event in same team within cooldown is rate-limited
    const secondMutedAttention = computeCrossTeamSignals({
      teams,
      conversations: [makeConv({ id: "c5", team_id: "coding", ai_status: "awaiting_input", title: "Second approval" })],
      liveConversationIds: [],
      viewingConversationId: null,
      inboxItems: [],
      activityItems: [],
      nowMs: t0 + 5000,
    });
    expect(controller.evaluate({ teams, activeTeamId: "umum", signals: secondMutedAttention, nowMs: t0 + 5000 })).toEqual([]);

    // After cooldown expires, new event can toast again
    const thirdMutedAttention = computeCrossTeamSignals({
      teams,
      conversations: [makeConv({ id: "c6", team_id: "coding", ai_status: "awaiting_input", title: "Third approval" })],
      liveConversationIds: [],
      viewingConversationId: null,
      inboxItems: [],
      activityItems: [],
      nowMs: t0 + 20_000,
    });
    expect(controller.evaluate({ teams, activeTeamId: "umum", signals: thirdMutedAttention, nowMs: t0 + 20_000 })).toHaveLength(1);
  });
});
