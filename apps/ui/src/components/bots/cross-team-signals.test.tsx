// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createMemoryHistory, createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { CrossTeamActivityPopover } from "@/components/bots/cross-team-activity-popover";
import { CrossTeamSignalBridge } from "@/components/bots/cross-team-signal-bridge";
import { TeamList } from "@/components/bots/team-list";
import { __devSeedChatState, refreshConversationList } from "@/lib/chat-store";
import { notify } from "@/lib/notify";
import { getActiveTeamId, switchTeam } from "@/lib/workspace";
import { setAppearance } from "@/lib/appearance";
import { stubBackend } from "@/test/render";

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
  window.localStorage.clear();
  switchTeam("umum");
  __devSeedChatState({ conversations: [], conversationId: null, liveConversationIds: [] });
});

const TEAMS = [
  {
    id: "umum",
    slug: "umum",
    name: "General",
    description: "Everyday chats",
    color_from: "",
    color_to: "",
    avatar_kind: "initials",
    avatar_ref: null,
    avatar_poster_ref: null,
    avatar_mime: null,
    pinned: true,
    sidebar_order: 0,
    is_default: true,
    archived: false,
    default_engine: "works",
    default_model: null,
    default_style: "balanced",
    default_work_mode: "manual",
    muted: false,
    created_at: "2026-12-20T00:00:00Z",
    updated_at: "2026-12-20T00:00:00Z",
    boss_id: "boss-umum",
    bot_count: 1,
    non_boss_count: 0,
    bots: [
      { id: "boss-umum", slug: "boss", name: "Boss General", role_tag: "orchestrator", is_boss: true, archived: false, color_from: "#525252", color_to: "#a3a3a3", avatar_kind: "initials", avatar_ref: null, avatar_poster_ref: null, avatar_mime: null },
    ],
  },
  {
    id: "video",
    slug: "video",
    name: "Video Creation",
    description: "YouTube videos",
    color_from: "#c2410c",
    color_to: "#fb923c",
    avatar_kind: "initials",
    avatar_ref: null,
    avatar_poster_ref: null,
    avatar_mime: null,
    pinned: true,
    sidebar_order: 1,
    is_default: false,
    archived: false,
    default_engine: "works",
    default_model: null,
    default_style: "balanced",
    default_work_mode: "auto",
    muted: false,
    created_at: "2026-12-20T00:01:00Z",
    updated_at: "2026-12-20T00:01:00Z",
    boss_id: "boss-video",
    bot_count: 2,
    non_boss_count: 1,
    bots: [
      { id: "boss-video", slug: "boss", name: "Boss Video", role_tag: "orchestrator", is_boss: true, archived: false, color_from: "#c2410c", color_to: "#fb923c", avatar_kind: "initials", avatar_ref: null, avatar_poster_ref: null, avatar_mime: null },
      { id: "bot-nar", slug: "narrator", name: "Narrator", role_tag: "writer", is_boss: false, archived: false, color_from: "#7c3aed", color_to: "#c084fc", avatar_kind: "initials", avatar_ref: null, avatar_poster_ref: null, avatar_mime: null },
    ],
  },
  {
    id: "coding",
    slug: "coding",
    name: "Coding",
    description: "App development",
    color_from: "#0066d6",
    color_to: "#5aaaff",
    avatar_kind: "initials",
    avatar_ref: null,
    avatar_poster_ref: null,
    avatar_mime: null,
    pinned: true,
    sidebar_order: 2,
    is_default: false,
    archived: false,
    default_engine: "works",
    default_model: null,
    default_style: "balanced",
    default_work_mode: "auto",
    muted: true,
    created_at: "2026-12-20T00:02:00Z",
    updated_at: "2026-12-20T00:02:00Z",
    boss_id: "boss-coding",
    bot_count: 2,
    non_boss_count: 1,
    bots: [
      { id: "boss-coding", slug: "boss", name: "Boss Coding", role_tag: "orchestrator", is_boss: true, archived: false, color_from: "#0066d6", color_to: "#5aaaff", avatar_kind: "initials", avatar_ref: null, avatar_poster_ref: null, avatar_mime: null },
      { id: "bot-be", slug: "backend", name: "Backend", role_tag: "backend", is_boss: false, archived: false, color_from: "#187034", color_to: "#34c759", avatar_kind: "initials", avatar_ref: null, avatar_poster_ref: null, avatar_mime: null },
    ],
  },
];

function renderWithMiniRouter(node: React.ReactNode) {
  const rootRoute = createRootRoute({ component: () => <>{node}</> });
  const chatRoute = createRoute({ getParentRoute: () => rootRoute, path: "/chat", component: () => null });
  const inboxRoute = createRoute({ getParentRoute: () => rootRoute, path: "/inbox", component: () => null });
  const tasksRoute = createRoute({ getParentRoute: () => rootRoute, path: "/tasks", component: () => null });
  const routeTree = rootRoute.addChildren([chatRoute, inboxRoute, tasksRoute]);
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ["/chat"] }) });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return {
    client,
    router,
    ...render(
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    ),
  };
}

describe("Cross-team signals UI (Fase 35.5d)", () => {
  it("renders single priority dot on TeamList (expanded & rail) and clears unread on click", async () => {
    const patchUnread = vi.fn(() => ({ ok: true }));
    stubBackend({
      "GET /api/bot-teams": { teams: TEAMS },
      "GET /api/inbox": { count: 0, items: [] },
      "GET /api/activity": { items: [], total: 0, waiting_count: 0, unread_count: 0 },
      "PATCH /api/conversations/c-vid": patchUnread,
    });

    __devSeedChatState({
      conversations: [
        {
          id: "c-vid",
          title: "Episode 12 script",
          archived: false,
          pinned: false,
          unread: true,
          ai_status: "idle",
          ai_status_at: "2026-12-21T02:00:00Z",
          running_summary: null,
          summary_upto: null,
          last_message_at: "2026-12-21T02:00:00Z",
          created_at: "2026-12-21T01:00:00Z",
          updated_at: "2026-12-21T02:00:00Z",
          team_id: "video",
          bot_id: "bot-nar",
        },
        {
          id: "c-cod",
          title: "Fix WA hang",
          archived: false,
          pinned: false,
          unread: true,
          ai_status: "awaiting_input",
          ai_status_at: "2026-12-21T02:00:00Z",
          running_summary: null,
          summary_upto: null,
          last_message_at: "2026-12-21T02:00:00Z",
          created_at: "2026-12-21T01:00:00Z",
          updated_at: "2026-12-21T02:00:00Z",
          team_id: "coding",
          bot_id: "bot-be",
        },
      ],
      liveConversationIds: [],
      conversationId: null,
    });

    const { unmount } = renderWithMiniRouter(<TeamList />);

    await waitFor(() => {
      expect(document.querySelector('[data-team-row="coding"] [data-team-signal-dot="question"]')).toBeTruthy();
      expect(document.querySelector('[data-team-row="video"] [data-team-signal-dot="unread"]')).toBeTruthy();
    });

    // Only 1 dot per team row
    expect(document.querySelectorAll('[data-team-row="coding"] [data-team-signal-dot]')).toHaveLength(1);
    expect(document.querySelectorAll('[data-team-row="video"] [data-team-signal-dot]')).toHaveLength(1);
    expect(document.querySelectorAll('[data-team-row="umum"] [data-team-signal-dot]')).toHaveLength(0);

    // 36.0h: lencana StatusIcon; saat Team terbuka ikon Team diam dan hanya ikon Bot yang bergerak.
    const codingIcon = () => document.querySelector('[data-team-row="coding"] [data-team-signal-dot]')!;
    expect(codingIcon().className).toContain("status-icon--badge-team");
    expect(codingIcon().className).not.toContain("status-icon--still");
    fireEvent.click(document.querySelector('[data-team-toggle="coding"]')!);
    const botIcon = await waitFor(() => {
      const icon = document.querySelector('[data-bot-row="bot-be"] [data-bot-signal-dot="question"]');
      expect(icon).toBeTruthy();
      return icon!;
    });
    expect(codingIcon().className).toContain("status-icon--still");
    expect(botIcon.className).toContain("status-icon--badge-bot");
    expect(botIcon.className).not.toContain("status-icon--still");

    // Klik bot Video -> pindah ruang kerja & hapus unread (klik profil Team hanya membuka pengaturan, 35.5b).
    fireEvent.click(document.querySelector('[data-team-toggle="video"]')!);
    fireEvent.click(await waitFor(() => {
      const row = document.querySelector('[data-bot-row="bot-nar"]');
      expect(row).toBeTruthy();
      return row!;
    }));
    await waitFor(() => {
      expect(getActiveTeamId()).toBe("video");
      expect(document.querySelector('[data-team-row="video"] [data-team-signal-dot="unread"]')).toBeNull();
    });
    expect(patchUnread).toHaveBeenCalledTimes(1);

    unmount();

    // Rail mode shows dot on coding avatar
    renderWithMiniRouter(<TeamList rail />);
    await waitFor(() => {
      expect(document.querySelector('[data-team-rail-item="coding"] [data-team-signal-dot="question"]')).toBeTruthy();
    });
  });

  it("opens cross-team Activity popover, switches team on click, and stops running task without leaving team", async () => {
    const cancelSpy = vi.fn(() => ({ status: "cancelled" }));
    stubBackend({
      "GET /api/bot-teams": { teams: TEAMS },
      "GET /api/inbox": {
        count: 1,
        items: [
          {
            id: "q-1",
            kind: "question",
            title: "Approve pytest run",
            detail: "Allow run_shell: pytest",
            created_at: "2026-12-21T02:04:00Z",
            actionable: true,
            team_id: "coding",
            team_name: "Coding",
            bot_id: "bot-be",
            bot_name: "Backend",
            link: { route: "chat", conversation: "c-cod" },
          },
        ],
      },
      "GET /api/activity": {
        items: [
          {
            source: "background_run",
            id: "bg-render",
            status: "running",
            reason: null,
            title: "Render rough cut",
            summary: "Running ffmpeg",
            conversation_id: "c-vid",
            created_at: "2026-12-21T02:01:00Z",
            updated_at: "2026-12-21T02:04:00Z",
            unread: false,
          },
        ],
        total: 1,
        waiting_count: 0,
        unread_count: 0,
      },
      "GET /api/conversations": {
        conversations: [
          {
            id: "c-vid",
            title: "Episode 12",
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
            team_id: "video",
            bot_id: "bot-nar",
          },
        ],
      },
      "POST /api/background/bg-render/cancel": cancelSpy,
    });

    await refreshConversationList();
    renderWithMiniRouter(<CrossTeamActivityPopover />);

    const trigger = await screen.findByRole("button", { name: "Activity, 1 has a question for you" });
    expect(trigger.textContent).toBe("1");
    expect(trigger.querySelector('[data-status="question"]')).toBeTruthy();
    fireEvent.click(trigger);
    expect(await screen.findByRole("dialog", { name: "Activity" })).toBeTruthy();
    expect((await screen.findByRole("button", { name: /Approve pytest run/ })).querySelector('[data-status="question"]')).toBeTruthy();
    expect((await screen.findByRole("button", { name: /Render rough cut/ })).querySelector('[data-status="working"]')).toBeTruthy();

    // Stop running task in Video Creation without switching away from General
    fireEvent.click(await screen.findByRole("button", { name: /Render rough cut/ }));
    fireEvent.click(screen.getByRole("button", { name: "Stop Render rough cut" }));
    await waitFor(() => expect(cancelSpy).toHaveBeenCalledTimes(1));
    expect(getActiveTeamId()).toBe("umum");

    // Opening a waiting row in Coding switches the active Team
    fireEvent.click(screen.getByRole("button", { name: /Approve pytest run/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Open( chat)?$/ }));
    await waitFor(() => expect(getActiveTeamId()).toBe("coding"));
  });

  it("emits toast with Switch action for new background attention event", async () => {
    const actionSpy = vi.spyOn(notify, "action").mockReturnValue("toast-1");
    stubBackend({
      "GET /api/bot-teams": { teams: TEAMS },
      "GET /api/inbox": { count: 0, items: [] },
      "GET /api/activity": { items: [], total: 0, waiting_count: 0, unread_count: 0 },
    });

    __devSeedChatState({ conversations: [], conversationsLoaded: true, liveConversationIds: [], conversationId: null });
    renderWithMiniRouter(<CrossTeamSignalBridge />);
    await waitFor(() => expect(actionSpy).not.toHaveBeenCalled());

    // Wait a tick for initial queries (teams/inbox/activity) to settle into baseline
    await waitFor(() => {
      expect(document.body).toBeTruthy();
    });
    await new Promise((r) => setTimeout(r, 50));

    // Now simulate a new attention event in Coding (muted team, essential breaks through)
    __devSeedChatState({
      conversations: [
        {
          id: "c-alert",
          title: "Allow pytest",
          archived: false,
          pinned: false,
          unread: false,
          ai_status: "awaiting_input",
          ai_status_at: "2026-12-21T02:06:00Z",
          running_summary: null,
          summary_upto: null,
          last_message_at: "2026-12-21T02:06:00Z",
          created_at: "2026-12-21T02:06:00Z",
          updated_at: "2026-12-21T02:06:00Z",
          team_id: "coding",
          bot_id: "bot-be",
        },
      ],
      conversationsLoaded: true,
      liveConversationIds: [],
      conversationId: null,
    });

    await waitFor(() => expect(actionSpy).toHaveBeenCalledTimes(1));
    const [title, opts] = actionSpy.mock.calls[0]!;
    expect(title).toContain("Coding");
    expect(title).toContain("Backend");
    expect(opts?.label).toBe("Switch");

    // Clicking Switch switches activeTeamId to coding
    opts?.onClick?.();
    expect(getActiveTeamId()).toBe("coding");
  });
});

describe("Side panel avatars move only when working or pointed at (35.6h)", () => {
  const preset = (ref: string) => ({ avatar_kind: "preset", avatar_ref: ref });
  const teams = TEAMS.map((team) =>
    team.id !== "video"
      ? team
      : {
          ...team,
          ...preset("bot-avatar-11-star"),
          bots: team.bots.map((bot) => ({ ...bot, ...preset(bot.is_boss ? "bot-avatar-32-moon" : "bot-avatar-01-luna") })),
        },
  );
  const bot = () => document.querySelector<HTMLElement>('[data-bot-row="bot-nar"]')!;
  const boss = () => document.querySelector<HTMLElement>('[data-bot-row="boss-video"]')!;
  const teamRow = () => document.querySelector<HTMLElement>('[data-team-row="video"], [data-team-rail-item="video"]')!;
  const moving = (row: HTMLElement) => [...row.querySelectorAll("img")].some((img) => /-(80|128)[.-]/.test(img.src) && !img.src.includes("still"));
  const count = (row: HTMLElement) => row.querySelectorAll("img").length;

  async function open(rail: boolean, live: string[] = []) {
    stubBackend({
      "GET /api/bot-teams": { teams },
      "GET /api/inbox": { count: 0, items: [] },
      "GET /api/activity": { items: [], total: 0, waiting_count: 0, unread_count: 0 },
    });
    window.localStorage.setItem("works.sidebarOpenTeams", JSON.stringify({ video: true }));
    switchTeam("video");
    renderWithMiniRouter(<TeamList rail={rail} />);
    await waitFor(() => expect(bot()).toBeTruthy());
    act(() => __devSeedChatState({
      conversations: [
        { id: "c-nar", title: "Script", archived: false, pinned: false, unread: false, ai_status: live.length ? "generating" : "idle", ai_status_at: new Date().toISOString(), running_summary: null, summary_upto: null, last_message_at: "2026-12-21T02:00:00Z", created_at: "2026-12-21T01:00:00Z", updated_at: "2026-12-21T02:00:00Z", team_id: "video", bot_id: "bot-nar" },
      ],
      conversationId: null,
      liveConversationIds: live,
    }));
  }

  for (const rail of [false, true]) {
    it(`rests on stills, then moves on hover and keyboard focus (${rail ? "rail" : "list"})`, async () => {
      await open(rail);
      expect([moving(bot()), moving(boss()), moving(teamRow())]).toEqual([false, false, false]);
      expect(count(bot())).toBe(1);

      fireEvent.pointerEnter(bot());
      expect([moving(bot()), moving(boss()), moving(teamRow())]).toEqual([true, false, false]);
      fireEvent.pointerLeave(bot());
      expect(moving(bot())).toBe(false);

      const target = teamRow().querySelector<HTMLElement>("[data-team-select]") ?? teamRow();
      act(() => target.focus());
      expect(moving(teamRow())).toBe(false); // mouse focus
      act(() => target.blur());
      // jsdom has no keyboard heuristic for :focus-visible
      const matches = Element.prototype.matches;
      vi.spyOn(Element.prototype, "matches").mockImplementation(function (this: Element, selector: string) {
        return selector === ":focus-visible" ? this === document.activeElement : matches.call(this, selector);
      });
      act(() => target.focus());
      expect([moving(teamRow()), moving(bot())]).toEqual([true, false]);
      act(() => target.blur());
      expect(moving(teamRow())).toBe(false);
    });
  }

  it("moves the Bot that is working, but Reduce motion wins", async () => {
    await open(false, ["c-nar"]);
    await waitFor(() => expect(bot().getAttribute("data-bot-signal") ?? bot().outerHTML).toBe("working"), { timeout: 3000 });
    expect([moving(bot()), moving(boss())]).toEqual([true, false]);
    act(() => void setAppearance({ motion: "reduced" }));
    expect(moving(bot())).toBe(false);
    fireEvent.pointerEnter(boss());
    expect(moving(boss())).toBe(false);
    act(() => void setAppearance({ motion: "system" }));
    expect([moving(bot()), moving(boss())]).toEqual([true, true]);
  });
});
