// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BotFirstScreen } from "@/components/bots/bot-first-screen";
import { BotQueuePanel } from "@/components/bots/bot-queue-panel";
import { drainBotQueue } from "@/components/bots/bot-queue-bridge";
import { TeamList, setSidebarTeamOpen } from "@/components/bots/team-list";
import { ChatPaneContent, ChatPaneToolbarActions } from "@/components/chat-pane-content";
import type { BotItem } from "@/lib/bot-items-api";
import { DEFAULT_GENERAL_TEAM, type BotSummary, type BotTeamSummary } from "@/lib/bot-teams-api";
import * as chatStore from "@/lib/chat-store";
import type { WorkspaceTab } from "@/lib/workspace";
import { renderWithApp, stubBackend } from "@/test/render";

beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const team = { ...DEFAULT_GENERAL_TEAM, id: "t1", name: "Field Notes" };
const item = (over: Partial<BotItem>): BotItem => ({
  id: "i1",
  bot_id: "b1",
  bot_name: "Scout",
  conversation_id: "c1",
  title: "River survey",
  status: "working",
  question: null,
  links: [],
  queued: 0,
  created_at: new Date().toISOString(),
  active_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  ...over,
});
const question = { id: "q1", text: "Which gauge?", options: ["North", "South"], asked_at: new Date().toISOString() };

const bot = (over: Partial<BotSummary>) => ({ id: "b0", slug: "boss", name: "Boss Field", role_tag: "orchestrator", is_boss: true, ...over }) as BotSummary;
const boss = bot({});
const member = bot({ id: "b1", slug: "scout", name: "Scout", role_tag: "research", is_boss: false });
const bossTeam: BotTeamSummary = { ...team, bots: [boss, member], non_boss_count: 1 };
const stubBoss = () =>
  stubBackend({
    "GET /api/bot-teams": { teams: [bossTeam] },
    "GET /api/bot-teams/t1/items": { items: [item({ status: "needs_you", question })] },
  });
const botTab = (botId: string): WorkspaceTab => ({ id: `tab-${botId}`, kind: "bot-chat", botId, title: "Bot" }) as WorkspaceTab;
const toolbar = (tab: WorkspaceTab) =>
  renderWithApp(<ChatPaneToolbarActions tab={tab} railOpen={false} onToggleRail={() => undefined} onOpenRail={() => undefined} onOpenChapters={() => undefined} />);
const pane = (tab: WorkspaceTab) =>
  renderWithApp(
    <ChatPaneContent groupId="g1" tab={{ ...tab, kind: "chat" } as WorkspaceTab} isActive visiblePanes={1} isFilled={false} railOpen={false} onToggleRail={() => undefined} onOpenRail={() => undefined} />,
  );

describe("Boss chat without an Items sidebar", () => {
  it("counts what waits on the Boss row only", async () => {
    stubBoss();
    setSidebarTeamOpen("t1", true);
    renderWithApp(<TeamList />);
    await waitFor(() => expect(document.querySelector('[data-bot-row="b0"] [data-needs-you]')?.textContent).toBe("1, 1 need you"));
    expect(document.querySelector('[data-bot-row="b1"] [data-needs-you]')).toBeNull();
  });

  it("gives the Boss chat neither an Items panel nor an Items button", async () => {
    stubBoss();
    pane(botTab("b0"));
    toolbar(botTab("b0"));
    expect(await screen.findByRole("textbox")).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(document.querySelector("[data-session-rail]")).toBeNull();
    expect(screen.queryByRole("region", { name: "Items" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Items/ })).toBeNull();
  });

  it("starts the Boss chat with four prompts that promise no delegation", async () => {
    stubBoss();
    renderWithApp(<BotFirstScreen tabId="tab-b0" botId="b0" />, "/chat");
    expect(await screen.findByRole("heading", { name: "What should the team work on?" })).toBeTruthy();
    expect(within(screen.getByRole("group", { name: "Starter prompts" })).getAllByRole("button").map((chip) => chip.textContent)).toEqual([
      "Plan this week",
      "What is stuck?",
      "Summarize progress",
      "Review open items",
    ]);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(document.querySelector("[data-session-rail]")).toBeNull();
  });
});

describe("BotQueuePanel", () => {
  it("edits, deletes and releases a held queue", async () => {
    const calls = stubBackend({
      "GET /api/conversations/c1/bot-queue": { queue: [{ id: "e1", content: "Check again", status: "held" }] },
      "PATCH /api/conversations/c1/bot-queue/e1": {},
      "DELETE /api/conversations/c1/bot-queue/e1": {},
      "POST /api/conversations/c1/bot-queue/release": {},
      "GET /api/bot-teams": { teams: [] },
    });
    renderWithApp(<BotQueuePanel conversationId="c1" botId="b1" busy={false} />);
    fireEvent.click(await screen.findByRole("button", { name: "Send again" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit queued follow-up" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Edit queued follow-up" }), { target: { value: "Check twice" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(await screen.findByRole("button", { name: "Delete queued follow-up" }));
    await waitFor(() => expect(calls.map((call) => call.key)).toContain("DELETE /api/conversations/c1/bot-queue/e1"));
    expect(calls.find((call) => call.key.startsWith("PATCH"))?.body).toEqual({ content: "Check twice" });
    expect(calls.map((call) => call.key)).toContain("POST /api/conversations/c1/bot-queue/release");
  });
});

describe("drainBotQueue", () => {
  const runtime = (over: object) =>
    ({ loaded: true, pending: false, activeQuestion: null, attachments: [], messages: [], ...over }) as unknown as ReturnType<
      typeof chatStore.getConversationRuntime
    >;
  const stub = () =>
    stubBackend({
      "POST /api/conversations/c1/bot-queue/claim": { entry: { id: "e1", content: "Next" } },
      "POST /api/conversations/c1/bot-queue/e1/sent": {},
      "POST /api/conversations/c1/bot-queue/hold": {},
    });

  it("claims and sends only when the conversation is idle", async () => {
    const calls = stub();
    vi.spyOn(chatStore, "ensureConversationRuntimeLoaded").mockResolvedValue();
    const state = vi.spyOn(chatStore, "getConversationRuntime").mockReturnValue(runtime({ pending: true }));
    const send = vi.spyOn(chatStore, "sendChatMessage").mockResolvedValue(true);
    await drainBotQueue("c1");
    expect(calls).toHaveLength(0);
    state.mockReturnValue(runtime({}));
    await drainBotQueue("c1");
    expect(send).toHaveBeenCalledTimes(1);
    expect(calls.map((call) => call.key)).toEqual(["POST /api/conversations/c1/bot-queue/claim", "POST /api/conversations/c1/bot-queue/e1/sent"]);
  });

  it("holds the queue when the message never reached the chat", async () => {
    const calls = stub();
    vi.spyOn(chatStore, "ensureConversationRuntimeLoaded").mockResolvedValue();
    vi.spyOn(chatStore, "getConversationRuntime").mockReturnValue(runtime({}));
    vi.spyOn(chatStore, "sendChatMessage").mockResolvedValue(false);
    await drainBotQueue("c1");
    expect(calls.at(-1)?.key).toBe("POST /api/conversations/c1/bot-queue/hold");
  });
});
