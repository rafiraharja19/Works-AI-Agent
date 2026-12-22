// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BotItemsBoard } from "@/components/bots/bot-items-board";
import { BotQueuePanel } from "@/components/bots/bot-queue-panel";
import { drainBotQueue } from "@/components/bots/bot-queue-bridge";
import type { BotItem } from "@/lib/bot-items-api";
import { DEFAULT_GENERAL_TEAM } from "@/lib/bot-teams-api";
import * as chatStore from "@/lib/chat-store";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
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

describe("BotItemsBoard", () => {
  it("answers once by option and renders model text as plain text", async () => {
    const calls = stubBackend({
      "GET /api/bot-teams/t1/items": {
        items: [item({ status: "needs_you", question, title: "<img src=x>", links: ["https://github.com/a/b/pull/14", "javascript:alert(1)"] })],
      },
      "POST /api/bot-teams/t1/items/i1/answer": {},
    });
    const { container } = renderWithApp(<BotItemsBoard team={team} onOpenChat={() => undefined} />);
    const north = await screen.findByRole("button", { name: "North" });
    expect(screen.getByText("<img src=x>")).toBeTruthy();
    expect(container.querySelector("img[src=x]")).toBeNull();
    expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual(["Pull request #14"]);
    fireEvent.click(north);
    fireEvent.click(north);
    await waitFor(() => expect(calls.filter((call) => call.key.startsWith("POST"))).toHaveLength(1));
    expect(calls.find((call) => call.key.startsWith("POST"))?.body).toEqual({ question_id: "q1", option: "North" });
  });

  it("sends a typed answer and offers Resume and Mark done on stale items", async () => {
    const calls = stubBackend({
      "GET /api/bot-teams/t1/items": {
        items: [item({ status: "needs_you", question }), item({ id: "i2", status: "stale", title: "Old draft" })],
      },
      "POST /api/bot-teams/t1/items/i1/answer": {},
      "POST /api/bot-teams/t1/items/i2/resume": {},
    });
    renderWithApp(<BotItemsBoard team={team} onOpenChat={() => undefined} />);
    fireEvent.change(await screen.findByRole("textbox", { name: "Your own answer" }), { target: { value: "East" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/bot-teams/t1/items/i1/answer")).toBe(true));
    expect(screen.getByRole("button", { name: "Mark done" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/bot-teams/t1/items/i2/resume")).toBe(true));
  });

  it("shows the empty state with a way back to chat", async () => {
    stubBackend({ "GET /api/bot-teams/t1/items": { items: [] } });
    const onOpenChat = vi.fn();
    renderWithApp(<BotItemsBoard team={team} onOpenChat={onOpenChat} />);
    fireEvent.click(await screen.findByRole("button", { name: "Open chat" }));
    expect(onOpenChat).toHaveBeenCalled();
  });

  it("says when items could not be loaded", async () => {
    stubBackend({});
    renderWithApp(<BotItemsBoard team={team} onOpenChat={() => undefined} />);
    expect(await screen.findByText("Items could not be loaded. Your bots keep running.")).toBeTruthy();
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
