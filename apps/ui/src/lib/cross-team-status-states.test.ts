import { describe, expect, it } from "vitest";
import type { BotItem } from "@/lib/bot-items-api";
import type { BotTeamSummary } from "@/lib/bot-teams-api";
import { conversationState, runtimeStatus, statusLabel } from "@/lib/conversation-status";
import type { ConversationRow } from "@/lib/conversations";
import { CrossTeamToastController, computeCrossTeamSignals, pickHigherSignal } from "@/lib/cross-team-signals";
import type { InboxItem } from "@/lib/inbox-api";
import type { ActivityItem } from "@/lib/tasks-api";

const nowMs = Date.parse("2026-12-24T02:00:00Z");
const stamp = "2026-12-24T01:59:00Z";
const teams = [
  { id: "umum", name: "General", bots: [], muted: false },
  { id: "video", name: "Video", bots: [{ id: "b1", name: "Narrator" }], muted: false },
] as unknown as BotTeamSummary[];

const conv = (id: string, extra: Partial<ConversationRow> = {}) =>
  ({ id, title: id, archived: false, unread: false, ai_status: "idle", ai_status_at: stamp, updated_at: stamp, team_id: "video", bot_id: "b1", ...extra }) as ConversationRow;

const act = (id: string, extra: Partial<ActivityItem>) =>
  ({ source: "agent_run", id, status: "done", reason: null, title: id, summary: "", conversation_id: null, created_at: stamp, updated_at: stamp, unread: false, ...extra }) as ActivityItem;

const inbox = (id: string, kind: InboxItem["kind"], extra: Partial<InboxItem> = {}) =>
  ({ id, kind, title: id, detail: "", created_at: stamp, actionable: true, link: { route: "settings", section: "usage" }, team_id: "video", ...extra }) as InboxItem;

const compute = (input: Partial<Parameters<typeof computeCrossTeamSignals>[0]>) =>
  computeCrossTeamSignals({ teams, conversations: [], liveConversationIds: [], viewingConversationId: null, inboxItems: [], activityItems: [], nowMs, ...input });

describe("workspace tab status", () => {
  const context = { viewingId: null, liveIds: [], now: nowMs };
  const ask = (kind?: "approval" | "plan") => ({ questions: [{ kind }] });

  it("maps the live runtime, then falls back to the conversation row", () => {
    expect(runtimeStatus({ pending: true, activeQuestion: ask() }, undefined, context)).toBe("working");
    expect(runtimeStatus({ pending: false, activeQuestion: ask("approval") }, undefined, context)).toBe("approval");
    expect(runtimeStatus({ pending: false, activeQuestion: ask("plan") }, undefined, context)).toBe("question");
    expect(runtimeStatus({ pending: false, activeQuestion: null }, undefined, context)).toBe("idle");
    expect(runtimeStatus({ pending: false, activeQuestion: null }, conv("c", { ai_status: "awaiting_input", waiting_kind: "approval" }), context)).toBe("approval");
    expect(runtimeStatus({ pending: false, activeQuestion: null }, conv("c", { unread: true }), context)).toBe("unread");
  });
});

describe("six status states", () => {
  it("orders approval > question > failed > unread > working > idle", () => {
    const order = ["idle", "working", "unread", "failed", "question", "approval"] as const;
    for (let i = 1; i < order.length; i += 1) {
      expect(pickHigherSignal(order[i - 1]!, order[i]!)).toBe(order[i]);
      expect(pickHigherSignal(order[i]!, order[i - 1]!)).toBe(order[i]);
    }
  });

  it("labels each state, with counts above one", () => {
    expect(statusLabel("approval")).toBe("Needs your approval");
    expect(statusLabel("approval", 2)).toBe("2 need your approval");
    expect(statusLabel("question", 1)).toBe("Has a question for you");
    expect(statusLabel("question", 3)).toBe("3 have a question for you");
    expect(statusLabel("failed")).toBe("Failed");
    expect(statusLabel("failed", 2)).toBe("2 failed");
    expect(statusLabel("failed", 1, { budget: true })).toBe("Budget limit reached");
    expect(statusLabel("unread", 2)).toBe("2 unread");
    expect(statusLabel("working")).toBe("Working");
    expect(statusLabel("working", 2)).toBe("2 working");
  });

  it("maps a conversation row to its state", () => {
    const context = { viewingId: null, liveIds: [] as string[], now: nowMs };
    expect(conversationState(conv("a", { ai_status: "awaiting_input", waiting_kind: "approval" }), context)).toBe("approval");
    expect(conversationState(conv("a", { ai_status: "awaiting_input" }), context)).toBe("question");
    expect(conversationState(conv("a", { ai_status: "generating" }), context)).toBe("working");
    expect(conversationState(conv("a", { unread: true }), context)).toBe("unread");
    expect(conversationState(conv("a"), context)).toBe("idle");
  });

  it("separates approval from question and counts each once", () => {
    const res = compute({
      conversations: [
        conv("c1", { ai_status: "awaiting_input", waiting_kind: "approval" }),
        conv("c2", { ai_status: "awaiting_input", waiting_kind: "approval" }),
        conv("c3", { ai_status: "awaiting_input", waiting_kind: "question" }),
        conv("c4", { ai_status: "generating" }),
      ],
      activityItems: [
        act("p1", { source: "pending", status: "waiting", waiting_kind: "approval", conversation_id: "c1" }),
        act("r1", { status: "running", conversation_id: "c4" }),
      ],
    });
    const snap = res.byTeam.get("video")!;
    expect(snap.signal).toBe("approval");
    expect(snap.counts).toMatchObject({ approval: 2, question: 1, working: 1 });
    expect(snap.byBot.get("b1")).toBe("approval");
    expect(snap.byBotCounts.get("b1")).toMatchObject({ approval: 2, question: 1, working: 1 });
    expect(snap.workingCount).toBe(1);
  });

  it("uses waiting_kind from feed and inbox entries", () => {
    const res = compute({
      activityItems: [act("p1", { source: "pending", status: "waiting", waiting_kind: "question" })],
      inboxItems: [inbox("q1", "question", { waiting_kind: "approval" })],
    });
    expect(res.byTeam.get("umum")!.counts.question).toBe(1);
    expect(res.byTeam.get("video")!.counts.approval).toBe(1);
  });

  it("shows failures and budget stops as failed, never as unread", () => {
    const res = compute({
      conversations: [conv("c1", { unread: true })],
      activityItems: [act("f1", { status: "failed", unread: true, conversation_id: "c1" })],
      inboxItems: [inbox("budget", "budget", { title: "Video reached 100% budget" })],
    });
    const snap = res.byTeam.get("video")!;
    expect(snap.signal).toBe("failed");
    expect(snap.counts).toMatchObject({ failed: 2, unread: 0 });
    expect(snap.budgetCount).toBe(1);
  });

  it("treats a Bot Item that needs you as a question without touching toasts or Activity", () => {
    const item = { id: "i1", bot_id: "b1", conversation_id: "c9", status: "needs_you" } as BotItem;
    const base = compute({});
    const res = compute({ botItems: [{ teamId: "video", item }, { teamId: "video", item: { ...item, id: "i2", conversation_id: "c8", status: "working" } }] });
    const snap = res.byTeam.get("video")!;
    expect(snap.signal).toBe("question");
    expect(snap.byBot.get("b1")).toBe("question");
    expect(snap.counts.question).toBe(1);
    expect(snap.toastSignal).toBe("idle");
    expect(res.activityItems).toEqual(base.activityItems);
    const controller = new CrossTeamToastController();
    controller.evaluate({ teams, activeTeamId: "umum", signals: base });
    expect(controller.evaluate({ teams, activeTeamId: "umum", signals: res })).toEqual([]);
  });

  it("does not count a Bot Item twice when its chat is already waiting", () => {
    const item = { id: "i1", bot_id: "b1", conversation_id: "c1", status: "needs_you" } as BotItem;
    const res = compute({
      conversations: [conv("c1", { ai_status: "awaiting_input", waiting_kind: "approval" })],
      botItems: [{ teamId: "video", item }],
    });
    expect(res.byTeam.get("video")!.counts).toMatchObject({ approval: 1, question: 0 });
  });

  it("keeps toast kinds for failures as before", () => {
    const controller = new CrossTeamToastController();
    controller.evaluate({ teams, activeTeamId: "umum", signals: compute({}) });
    const [toast] = controller.evaluate({
      teams,
      activeTeamId: "umum",
      signals: compute({ activityItems: [act("f1", { status: "failed", unread: true, conversation_id: "c1" })], conversations: [conv("c1")] }),
    });
    expect(toast?.signal).toBe("unread");
  });
});
