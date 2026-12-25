// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { CrossTeamActivityPopover } from "@/components/bots/cross-team-activity-popover";
import type { BotItem } from "@/lib/bot-items-api";
import { DEFAULT_GENERAL_TEAM, type BotSummary, type BotTeamSummary } from "@/lib/bot-teams-api";
import { __devSeedChatState } from "@/lib/chat-store";
import { renderWithApp, stubBackend } from "@/test/render";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => undefined;
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  __devSeedChatState({ conversations: [], conversationId: null, liveConversationIds: [] });
});

const bot = (id: string, name: string) => ({ id, slug: id, name, role_tag: "research", is_boss: false }) as BotSummary;
const team = (id: string, name: string, bots: BotSummary[]): BotTeamSummary => ({ ...DEFAULT_GENERAL_TEAM, id, name, is_default: false, bots });
const teams = [team("t1", "Field Notes", [bot("b1", "Scout")]), team("t2", "Garden Club", [bot("b2", "Gardener")])];

const now = new Date().toISOString();
const item = (over: Partial<BotItem>): BotItem => ({
  id: "i1",
  bot_id: "b1",
  bot_name: "Scout",
  conversation_id: "c1",
  title: "River survey",
  status: "needs_you",
  question: { id: "q1", text: "Which gauge?", options: ["North", "South"], asked_at: now },
  links: [],
  queued: 0,
  created_at: now,
  active_at: now,
  updated_at: now,
  ...over,
});
const running = (id: string, source: string, conversation: string, title: string) => ({
  source,
  id,
  status: "running",
  reason: null,
  title,
  summary: title,
  conversation_id: conversation,
  created_at: now,
  updated_at: now,
  unread: false,
});

function stub(extra: Record<string, unknown> = {}) {
  return stubBackend({
    "GET /api/bot-teams": { teams },
    "GET /api/bot-teams/t1/items": {
      items: [
        item({ id: "i4", status: "done", title: "Sent issue", question: null, conversation_id: "c4" }),
        item({ id: "i2", status: "stale", title: "Old draft", question: null, conversation_id: "c2" }),
        item({ id: "i3", status: "working", title: "Archive scan", question: null, conversation_id: "c3" }),
        item({ links: ["https://github.com/a/b/pull/14", "javascript:alert(1)"] }),
      ],
    },
    "GET /api/bot-teams/t2/items": { items: [item({ id: "g1", bot_id: "b2", bot_name: "Gardener", title: "Plant list", conversation_id: "c5" })] },
    "GET /api/inbox": {
      count: 1,
      items: [
        {
          id: "perm1",
          kind: "request",
          title: "Allow npm install?",
          detail: "Works wants to run a command",
          done: false,
          actionable: true,
          created_at: now,
          team_id: "t2",
          bot_id: "b2",
          link: { route: "chat", conversation: "c9" },
        },
      ],
    },
    // c3 is the conversation of the "Archive scan" item: the same work must not get a second row.
    "GET /api/activity": { items: [running("r1", "task", "c3", "Archive scan reply")], total: 1, waiting_count: 0, unread_count: 0 },
    ...extra,
  });
}

const titles = () => [...document.querySelectorAll("[data-activity-title]")].map((node) => node.textContent);
const open = async (name: RegExp | string = "Activity, 2 have a question for you, 1 failed") => fireEvent.click(await screen.findByRole("button", { name }));
const openRow = async (title: string) => fireEvent.click(await screen.findByRole("button", { name: new RegExp(title) }));

describe("Activity window", () => {
  it("counts what waits in every Team and lists each thing once, in section order, with its origin", async () => {
    stub();
    renderWithApp(<CrossTeamActivityPopover />, "/chat");
    await open();
    await waitFor(() => expect(titles()).toContain("Plant list"));
    expect([...document.querySelectorAll("[data-activity-section]")].map((node) => node.getAttribute("data-activity-section"))).toEqual(["needs_you", "working", "stale", "done"]);
    expect(titles()).toEqual(expect.arrayContaining(["River survey", "Plant list", "Allow npm install?", "Archive scan", "Sent issue"]));
    expect(titles()).toHaveLength(5);
    expect(screen.queryByText("Old draft")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Stale 1" }));
    expect(screen.getByText("Old draft")).toBeTruthy();
    const origin = (title: string) => screen.getByText(title).closest("[data-activity-item]")?.querySelector("[data-activity-origin]")?.textContent;
    expect(origin("River survey")).toBe("Item");
    expect(origin("Allow npm install?")).toBe("Permission");
  });

  it("is a plain icon button when nothing waits, even while work runs or a run failed", async () => {
    const failed = { ...running("f1", "task", "c9", "Broken run"), status: "failed", unread: true };
    const items = [running("r1", "task", "c3", "Archive scan reply"), failed];
    stub({
      "GET /api/activity": { items, total: items.length, waiting_count: 0, unread_count: 1 },
      "GET /api/bot-teams/t1/items": { items: [] },
      "GET /api/bot-teams/t2/items": { items: [] },
      "GET /api/inbox": { count: 0, items: [] },
    });
    renderWithApp(<CrossTeamActivityPopover />, "/chat");
    await open("Activity");
    await waitFor(() => expect(titles()).toContain("Broken run"));
    const trigger = document.querySelector("[data-cross-team-activity-trigger]")!;
    expect(trigger.getAttribute("aria-label")).toBe("Activity");
    expect(trigger.querySelector("[data-status]")).toBeNull();
    expect(trigger.textContent).toBe("");
  });

  it("shows the 5 newest Done rows, one per conversation for finished runs", async () => {
    const done = (id: string, conversation: string, title: string, minutesAgo: number, status = "done") => ({
      ...running(id, "task", conversation, title),
      status,
      updated_at: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
      unread: true,
    });
    const items = [
      done("d1", "c7", "Weekly digest", 1),
      done("d2", "c7", "Weekly digest, older run", 2),
      done("d3", "c7", "Weekly digest, failed run", 3, "failed"),
      ...[1, 2, 3, 4, 5].map((n) => done(`e${n}`, `d${n}`, `Report ${n}`, 10 + n)),
    ];
    stub({ "GET /api/activity": { items, total: items.length, waiting_count: 0, unread_count: items.length } });
    renderWithApp(<CrossTeamActivityPopover />, "/chat");
    await open();
    await waitFor(() => expect(titles()).toContain("Weekly digest"));
    await waitFor(() => expect(titles()).toContain("Plant list"));
    const doneTitles = [...document.querySelectorAll('[data-activity-section="done"] [data-activity-title]')].map((node) => node.textContent);
    // "Sent issue" is the Done Item (active now); it counts toward the 5.
    expect(doneTitles).toEqual(["Sent issue", "Weekly digest", "Report 1", "Report 2", "Report 3"]);
    expect(screen.getByRole("button", { name: "Open full activity" })).toBeTruthy();
  });

  it("opens filtered to the Team of the Bot chat, while the button still counts every Team", async () => {
    stub();
    renderWithApp(<CrossTeamActivityPopover botId="b1" />, "/chat");
    await open();
    await waitFor(() => expect(titles()).toContain("River survey"));
    expect(titles()).not.toContain("Plant list");
    expect(titles()).not.toContain("Allow npm install?");
    expect(screen.getByRole("combobox", { name: "Team" }).textContent).toContain("Field Notes");
    // Menu Team selebar isinya: `w-full` menjepit judul "Activity" sampai lebar 0.
    expect(screen.getByRole("combobox", { name: "Team" }).className).not.toMatch(/(^| )w-full( |$)/);
    const trigger = screen.getByRole("button", { name: "Activity, 2 have a question for you, 1 failed" });
    expect(trigger.textContent).toBe("3");
    expect(trigger.getAttribute("title")).toBe("Activity, 2 have a question for you, 1 failed");
    // Angka di samping ikon, tanpa lingkaran; tombol selebar isinya.
    const count = trigger.querySelector("[data-cross-team-activity-count]")!;
    expect(count.className).not.toMatch(/absolute|rounded-full|bg-/);
    expect(count.className).toContain("text-status-warning-text");
    expect(trigger.className).toMatch(/(^| )w-auto( |$)/);
  });

  it("caps the waiting count at 99+ and keeps the plain icon button when nothing waits", async () => {
    stub({ "GET /api/bot-teams/t1/items": { items: Array.from({ length: 100 }, (_, i) => item({ id: `n${i}`, title: `Waiting ${i}` })) } });
    const view = renderWithApp(<CrossTeamActivityPopover />, "/chat");
    await waitFor(() => expect(view.container.ownerDocument.querySelector("[data-cross-team-activity-count]")?.textContent).toBe("99+"));
    view.unmount();
    vi.unstubAllGlobals();
    stub({ "GET /api/bot-teams/t1/items": { items: [] }, "GET /api/bot-teams/t2/items": { items: [] } });
    renderWithApp(<CrossTeamActivityPopover />, "/chat");
    const idle = await screen.findByRole("button", { name: /^Activity/ });
    expect(idle.className).not.toMatch(/(^| )w-auto( |$)/);
  });

  it("answers an Item in place by option or typed text, and never approves a permission here", async () => {
    const calls = stub({ "POST /api/bot-teams/t1/items/i1/answer": {} });
    const { container } = renderWithApp(<CrossTeamActivityPopover />, "/chat");
    await open();
    await openRow("River survey");
    expect(container.ownerDocument.querySelectorAll("a[href^='javascript']")).toHaveLength(0);
    expect(screen.getByRole("link", { name: "Pull request #14" })).toBeTruthy();
    const north = screen.getByRole("button", { name: "North" });
    fireEvent.click(north);
    fireEvent.click(north);
    await waitFor(() => expect(calls.filter((call) => call.key.startsWith("POST"))).toHaveLength(1));
    expect(calls.find((call) => call.key.startsWith("POST"))?.body).toEqual({ question_id: "q1", option: 0 });
    await waitFor(() => expect((screen.getByRole("button", { name: "North" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.change(screen.getByRole("textbox", { name: "Your own answer" }), { target: { value: "East" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(calls.filter((call) => call.key.startsWith("POST")).at(-1)?.body).toEqual({ question_id: "q1", text: "East" }));

    await openRow("Allow npm install");
    expect(screen.queryByRole("button", { name: /allow once|approve|deny/i })).toBeNull();
    expect(screen.getByRole("button", { name: "Open chat" })).toBeTruthy();
  });

  it("renders model text as plain text and offers Resume and Mark done on a stale Item", async () => {
    const calls = stub({
      "GET /api/bot-teams/t1/items": { items: [item({ id: "i2", status: "stale", title: "<img src=x>", question: null })] },
      "POST /api/bot-teams/t1/items/i2/resume": {},
    });
    renderWithApp(<CrossTeamActivityPopover botId="b1" />, "/chat");
    await open(/^Activity/);
    fireEvent.click(await screen.findByRole("button", { name: "Stale 1" }));
    await openRow("<img src=x>");
    expect(document.querySelector("img[src=x]")).toBeNull();
    expect(screen.getByRole("button", { name: "Mark done" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/bot-teams/t1/items/i2/resume")).toBe(true));
  });

  it("uses the 14px card radius and marks rows of a muted or quiet Team", async () => {
    stub({
      "GET /api/bot-teams": {
        teams: [{ ...teams[0], muted: true }, { ...teams[1], muted: false, quiet_hours: { enabled: true, start: "00:00", end: "23:59", timezone: "UTC" } }],
      },
    });
    vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-24T12:00:00Z"));
    renderWithApp(<CrossTeamActivityPopover />, "/chat");
    await open();
    await waitFor(() => expect(titles()).toContain("Plant list"));
    const mark = (title: string) => screen.getByText(title).closest("[data-activity-item]")?.querySelector("[data-activity-silenced]")?.textContent;
    expect(mark("River survey")).toBe("Muted");
    expect(mark("Plant list")).toBe("Quiet hours active");
    const panel = screen.getByRole("dialog", { name: "Activity" });
    expect(panel.className).toContain("rounded-(--radius-card)");
    expect(panel.className).not.toContain("rounded-xl");
  });

  it("closes with the X button", async () => {
    stub();
    renderWithApp(<CrossTeamActivityPopover />, "/chat");
    await open();
    fireEvent.click(await screen.findByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Activity" })).toBeNull());
  });

  const dialog = () => screen.queryByRole("dialog", { name: "Activity" });

  it("closes with Escape and gives focus back to the button", async () => {
    stub();
    renderWithApp(<CrossTeamActivityPopover />, "/chat");
    await open();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await waitFor(() => expect(dialog()).toBeNull());
    await waitFor(() => expect(document.activeElement?.getAttribute("data-cross-team-activity-trigger")).toBe(""));
  });

  it("closes on a click outside, not on a click inside", async () => {
    stub();
    renderWithApp(<CrossTeamActivityPopover />, "/chat");
    await open();
    // Radix starts listening for outside presses one tick after opening.
    await new Promise((resolve) => setTimeout(resolve, 10));
    fireEvent.pointerDown(screen.getByRole("heading", { name: "Activity" }));
    expect(dialog()).toBeTruthy();
    fireEvent.pointerDown(document.body);
    fireEvent.click(document.body);
    await waitFor(() => expect(dialog()).toBeNull());
  });

  it("filters by the Team menu, and Escape there closes only the menu", async () => {
    stub();
    renderWithApp(<CrossTeamActivityPopover />, "/chat");
    await open();
    await waitFor(() => expect(titles()).toContain("River survey"));
    const team = screen.getByRole("combobox", { name: "Team" });
    fireEvent.click(team);
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["All teams", "Field Notes", "Garden Club"]);
    fireEvent.keyDown(screen.getByRole("listbox"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    expect(dialog()).toBeTruthy();
    fireEvent.click(team);
    fireEvent.click(screen.getByRole("option", { name: "Garden Club" }));
    expect(titles()).toContain("Plant list");
    expect(titles()).not.toContain("River survey");
    expect(dialog()).toBeTruthy();
  });

  it("puts focus on the Team menu first, then Close, the rows and the footer", async () => {
    stub();
    renderWithApp(<CrossTeamActivityPopover />, "/chat");
    await open();
    await waitFor(() => expect(titles()).toContain("River survey"));
    const team = screen.getByRole("combobox", { name: "Team" });
    await waitFor(() => expect(document.activeElement).toBe(team));
    const order = [...dialog()!.querySelectorAll<HTMLElement>("button, input, a[href]")];
    expect(order.every((node) => node.tabIndex >= 0)).toBe(true);
    expect(order[0]).toBe(team);
    expect(order[1]).toBe(screen.getByRole("button", { name: "Close" }));
    expect(order[2].closest("[data-activity-item]")).not.toBeNull();
    expect(order.at(-1)!.textContent).toBe("Open full activity");
  });

  it("says when Items could not be loaded and can retry", async () => {
    const calls = stubBackend({ "GET /api/bot-teams": { teams }, "GET /api/inbox": { count: 0, items: [] }, "GET /api/activity": { items: [], total: 0, waiting_count: 0, unread_count: 0 } });
    renderWithApp(<CrossTeamActivityPopover />, "/chat");
    await open("Activity");
    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    const before = calls.length;
    await waitFor(() => expect(calls.length).toBeGreaterThan(before));
  });
});
