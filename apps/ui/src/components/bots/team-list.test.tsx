// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppSidebar } from "@/components/app-sidebar";
import {
  avatarStyle,
  getTeamInitials,
  sortBotsBossFirst,
  sortTeamsForSidebar,
  teamDisplayName,
  type BotSummary,
  type BotTeamSummary,
} from "@/lib/bot-teams-api";
import {
  collectAllLiveTabs,
  getActiveTeamId,
  openWorkspaceTab,
  resetWorkspaceStore,
  switchTeam,
} from "@/lib/workspace";
import { renderWithApp, stubBackend } from "@/test/render";

const makeBot = (overrides: Partial<BotSummary> & { id: string; name: string }): BotSummary => ({
  slug: overrides.id,
  role_tag: "umum",
  is_boss: false,
  archived: false,
  color_from: "#0066d6",
  color_to: "#5aaaff",
  avatar_kind: "initials",
  avatar_ref: null,
  avatar_poster_ref: null,
  avatar_mime: null,
  ...overrides,
});

const makeTeam = (overrides: Partial<BotTeamSummary> & { id: string; name: string }): BotTeamSummary => ({
  slug: overrides.id,
  description: "",
  color_from: "#636366",
  color_to: "#aeaeb2",
  avatar_kind: "initials",
  avatar_ref: null,
  avatar_poster_ref: null,
  avatar_mime: null,
  pinned: true,
  sidebar_order: 0,
  is_default: false,
  archived: false,
  default_engine: "works",
  default_model: null,
  default_style: "balanced",
  default_work_mode: "manual",
  muted: false,
  created_at: "2026-12-20T00:00:00Z",
  updated_at: "2026-12-20T00:00:00Z",
  boss_id: null,
  bot_count: overrides.bots?.length ?? 0,
  non_boss_count: (overrides.bots ?? []).filter((b) => !b.is_boss).length,
  bots: [],
  ...overrides,
});

const conv = (id: string, title: string, extra: Record<string, unknown> = {}) => ({
  id,
  title,
  archived: false,
  pinned: false,
  unread: false,
  ai_status: "idle",
  ai_status_at: "2026-12-21T00:00:00Z",
  running_summary: null,
  summary_upto: null,
  last_message_at: "2026-12-21T01:00:00Z",
  created_at: "2026-12-21T00:00:00Z",
  updated_at: "2026-12-21T01:00:00Z",
  ...extra,
});

const baseProps = { pending: 0, showSettings: true, overlayOpen: false, onOverlayClose: () => undefined };

beforeEach(() => {
  window.localStorage.clear();
  resetWorkspaceStore();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("bot-teams-api helpers", () => {
  it("normalizes 'umum' team name to General per O-35-5", () => {
    expect(teamDisplayName({ id: "umum", name: "Umum" })).toBe("General");
    expect(teamDisplayName({ id: "umum", name: "" })).toBe("General");
    expect(teamDisplayName({ id: "umum", name: "My Hub" })).toBe("My Hub");
    expect(teamDisplayName({ id: "video", name: "Video Creation" })).toBe("Video Creation");
  });

  it("sorts pinned teams first and keeps Boss first in bot list", () => {
    const teams = sortTeamsForSidebar([
      makeTeam({ id: "research", name: "Research", pinned: false, sidebar_order: 0 }),
      makeTeam({ id: "video", name: "Video Creation", pinned: true, sidebar_order: 2 }),
      makeTeam({ id: "umum", name: "General", pinned: true, sidebar_order: 0, is_default: true }),
    ]);
    expect(teams.map((t) => t.id)).toEqual(["umum", "video", "research"]);

    const bots = sortBotsBossFirst([
      makeBot({ id: "zeta", name: "Zeta" }),
      makeBot({ id: "boss", name: "Boss Video", is_boss: true }),
      makeBot({ id: "alpha", name: "Alpha" }),
      makeBot({ id: "old", name: "Archived Bot", archived: true }),
    ]);
    expect(bots.map((b) => b.id)).toEqual(["boss", "alpha", "zeta"]);
  });

  it("rejects non-hex colors safely and derives initials", () => {
    expect(avatarStyle("javascript:alert(1)", "#fff").hasGradient).toBe(false);
    expect(avatarStyle("#0066d6", "#5aaaff").hasGradient).toBe(true);
    expect(getTeamInitials("Video Creation")).toBe("VC");
    expect(getTeamInitials("Coding")).toBe("CO");
  });
});

describe("AppSidebar Teams & Bot accordion (35.5)", () => {
  it("falls back gracefully to General team when /api/bot-teams fails", async () => {
    stubBackend({
      "GET /api/conversations": { conversations: [] },
      "GET /api/bot-teams": () => new Response("offline", { status: 500 }),
    });
    renderWithApp(<AppSidebar {...baseProps} />, "/chat");
    expect(await screen.findByText("General")).toBeTruthy();
  });

  it("shows pinned teams first, Boss at top with Crown icon, and toggles accordion", async () => {
    const videoBoss = makeBot({ id: "boss-video", name: "Boss Video", is_boss: true, role_tag: "orchestrator" });
    const narrator = makeBot({ id: "narrator", name: "Narrator", role_tag: "narator" });
    const auditor = makeBot({ id: "auditor", name: "Auditor", role_tag: "auditor" });
    stubBackend({
      "GET /api/conversations": {
        conversations: [
          conv("c1", "General morning note", { team_id: null }),
          conv("c2", "Episode 12 script", { team_id: "video", bot_id: "narrator" }),
        ],
      },
      "GET /api/bot-teams": {
        teams: [
          makeTeam({ id: "umum", name: "Umum", is_default: true, pinned: true, sidebar_order: 0, bots: [makeBot({ id: "boss-umum", name: "Boss General", is_boss: true })] }),
          makeTeam({ id: "video", name: "Video Creation", pinned: true, sidebar_order: 1, default_work_mode: "full_access", bots: [narrator, auditor, videoBoss] }),
          makeTeam({ id: "research", name: "Research", pinned: false, sidebar_order: 2, description: "Paper notes", bots: [] }),
        ],
      },
    });

    renderWithApp(<AppSidebar {...baseProps} />, "/chat");

    await screen.findByText("Video Creation");
    expect(screen.getByText("General")).toBeTruthy();
    expect(screen.getByText("Unpinned")).toBeTruthy();
    expect(screen.getByText("Research")).toBeTruthy();
    expect(screen.getByLabelText("Full access")).toBeTruthy();

    // Expand Video Creation accordion via chevron toggle.
    const toggleVideo = screen.getByRole("button", { name: "Expand bots for Video Creation" });
    fireEvent.click(toggleVideo);

    const botList = await screen.findByText("Boss Video");
    const container = botList.closest("[data-team-bots='video']")!;
    const botRows = Array.from(container.querySelectorAll("[data-bot-row]"));
    expect(botRows.map((el) => el.getAttribute("data-bot-row"))).toEqual(["boss-video", "auditor", "narrator"]);
    expect(botRows[0]!.getAttribute("data-bot-boss")).toBe("true");
    expect(botRows[0]!.querySelector("svg")).not.toBeNull();

    // Collapse it again.
    fireEvent.click(screen.getByRole("button", { name: "Collapse bots for Video Creation" }));
    expect(screen.queryByText("Boss Video")).toBeNull();
  });

  it("pins and unpins a team via PATCH /api/bot-teams/{id}", async () => {
    const teamVideo = makeTeam({ id: "video", name: "Video Creation", pinned: true, sidebar_order: 1, bots: [] });
    const teamResearch = makeTeam({ id: "research", name: "Research", pinned: false, sidebar_order: 2, bots: [] });
    const calls = stubBackend({
      "GET /api/conversations": { conversations: [] },
      "GET /api/bot-teams": { teams: [teamVideo, teamResearch] },
      "PATCH /api/bot-teams/video": (init: RequestInit | undefined) => {
        const patch = JSON.parse(String(init?.body ?? "{}")) as Partial<BotTeamSummary>;
        return { team: { ...teamVideo, ...patch } };
      },
    });

    renderWithApp(<AppSidebar {...baseProps} />, "/chat");
    const unpinBtn = await screen.findByRole("button", { name: "Unpin Video Creation" });
    fireEvent.click(unpinBtn);

    await waitFor(() => {
      const patchCall = calls.find((c) => c.key === "PATCH /api/bot-teams/video");
      expect(patchCall?.body).toEqual({ pinned: false });
    });
    expect(await screen.findByRole("button", { name: "Pin Video Creation" })).toBeTruthy();
  });

  it("opens team settings on a team click; only a bot click switches team, filters Recents, and keeps live tabs alive", async () => {
    // Open a live terminal tab in 'umum' before switching away.
    switchTeam("umum");
    openWorkspaceTab({ id: "term-umum-1", kind: "terminal", title: "PowerShell", shellId: "pwsh", dormant: false }, { teamId: "umum" });

    stubBackend({
      "GET /api/conversations": {
        conversations: [
          conv("c-general", "Legacy general chat", { team_id: null }),
          conv("c-umum", "Explicit umum chat", { team_id: "umum" }),
          conv("c-video", "Episode 12 script", { team_id: "video", bot_id: "narrator" }),
          conv("c-old", "Old research notes", { team_id: "research" }),
        ],
      },
      "GET /api/bot-teams": {
        teams: [
          makeTeam({ id: "research", name: "Research", pinned: true, sidebar_order: 2, bots: [] }),
          makeTeam({ id: "umum", name: "General", is_default: true, pinned: true, sidebar_order: 0, bots: [makeBot({ id: "boss-umum", name: "Boss General", is_boss: true })] }),
          makeTeam({ id: "video", name: "Video Creation", pinned: true, sidebar_order: 1, bots: [makeBot({ id: "narrator", name: "Narrator", role_tag: "narator" })] }),
        ],
      },
    });

    renderWithApp(<AppSidebar {...baseProps} />, "/chat");
    const recentsSection = (await screen.findByRole("button", { name: "Recents" })).closest("section")!;

    await waitFor(() => {
      expect(within(recentsSection).getByText("Legacy general chat")).toBeTruthy();
      expect(within(recentsSection).getByText("Explicit umum chat")).toBeTruthy();
    });
    expect(within(recentsSection).queryByText("Episode 12 script")).toBeNull();

    // Team tanpa Bot: percakapan lamanya tetap ada di Recents Works biasa.
    expect(within(recentsSection).getByText("Old research notes")).toBeTruthy();

    // Klik profil Team tidak memindahkan ruang kerja.
    fireEvent.click(screen.getByRole("button", { name: "Video Creation settings" }));
    expect(getActiveTeamId()).toBe("umum");

    fireEvent.click(screen.getByRole("button", { name: "Expand bots for Video Creation" }));
    fireEvent.click(await screen.findByText("Narrator"));
    expect(getActiveTeamId()).toBe("video");

    await waitFor(() => {
      expect(within(recentsSection).getByText("Episode 12 script")).toBeTruthy();
    });
    expect(within(recentsSection).queryByText("Legacy general chat")).toBeNull();

    // Background terminal tab in 'umum' MUST stay alive in collectAllLiveTabs().
    expect(collectAllLiveTabs().some((t) => t.id === "term-umum-1")).toBe(true);
  });

  it("opens bot chat when clicking a bot row inside an accordion", async () => {
    const narrator = makeBot({ id: "narrator", name: "Narrator", role_tag: "narator" });
    stubBackend({
      "GET /api/conversations": {
        conversations: [conv("c-vid-nar", "Hook ideas", { team_id: "video", bot_id: "narrator" })],
      },
      "GET /api/bot-teams": {
        teams: [
          makeTeam({ id: "umum", name: "General", is_default: true, pinned: true, sidebar_order: 0, bots: [] }),
          makeTeam({ id: "video", name: "Video Creation", pinned: true, sidebar_order: 1, bots: [narrator] }),
        ],
      },
    });

    renderWithApp(<AppSidebar {...baseProps} />, "/chat");
    await screen.findByText("Video Creation");
    fireEvent.click(screen.getByRole("button", { name: "Expand bots for Video Creation" }));
    fireEvent.click(await screen.findByText("Narrator"));

    expect(getActiveTeamId()).toBe("video");
    expect(collectAllLiveTabs().some((t) => t.conversationId === "c-vid-nar" && t.botId === "narrator")).toBe(true);
  });

  it.each(["full", "rail"] as const)("shows the team avatar on its %s row, initials without one (35.6g)", async (mode) => {
    stubBackend({
      "GET /api/conversations": { conversations: [] },
      "GET /api/bot-teams": {
        teams: [
          makeTeam({ id: "umum", name: "General", is_default: true }),
          makeTeam({ id: "video", name: "Video Creation", sidebar_order: 1, avatar_kind: "preset", avatar_ref: "bot-avatar-12-moon" }),
        ],
      },
    });

    renderWithApp(<AppSidebar {...baseProps} mode={mode === "rail" ? "rail" : undefined} />, "/chat");
    const video = await screen.findByRole("button", { name: "Video Creation settings" });
    expect(video.querySelector('[data-bot-avatar="art"] img')).not.toBeNull();
    const general = screen.getByRole("button", { name: "General settings" });
    expect(general.querySelector('[data-bot-avatar="frame"]')).not.toBeNull();
  });

  it("switches teams cleanly in rail mode (64px) without overflowing text", async () => {
    stubBackend({
      "GET /api/conversations": { conversations: [] },
      "GET /api/bot-teams": {
        teams: [
          makeTeam({ id: "umum", name: "General", is_default: true, pinned: true, sidebar_order: 0 }),
          makeTeam({ id: "video", name: "Video Creation", pinned: true, sidebar_order: 1, bots: [makeBot({ id: "narrator", name: "Narrator" })] }),
        ],
      },
    });

    renderWithApp(<AppSidebar {...baseProps} mode="rail" />, "/chat");
    const rail = await screen.findByRole("button", { name: "Video Creation settings" });
    expect(rail.closest("[data-team-list='rail']")).not.toBeNull();
    fireEvent.click(rail);
    expect(getActiveTeamId()).toBe("umum");

    fireEvent.click(screen.getByRole("button", { name: "Expand bots for Video Creation" }));
    fireEvent.click(await screen.findByRole("button", { name: "Narrator" }));
    expect(getActiveTeamId()).toBe("video");
  });
});

describe("Team and Bot row sizes (38.2s)", () => {
  const render = async (preview: boolean) => {
    if (!preview) window.localStorage.setItem("works.sidebarLayout", JSON.stringify({ version: 1, teamPreview: false }));
    stubBackend({
      "GET /api/conversations": { conversations: [] },
      "GET /api/bot-teams": {
        teams: [makeTeam({ id: "umum", name: "General", is_default: true, bots: [makeBot({ id: "narrator", name: "Narrator" })] })],
      },
    });
    renderWithApp(<AppSidebar {...baseProps} />, "/chat");
    await screen.findByText("Narrator");
    const teamRow = document.querySelector("[data-team-row='umum']")!;
    const botRow = document.querySelector("[data-bot-row='narrator']")!;
    const bots = document.querySelector("[data-team-bots='umum']")!;
    return { teamRow, botRow, bots };
  };
  const avatar = (row: Element) => row.querySelector("[data-bot-avatar]")!;

  it("uses the owner sizes, with no guide line beside the bots", async () => {
    const { teamRow, botRow, bots } = await render(true);
    expect(teamRow.classList).toContain("min-h-11.25");
    expect(botRow.classList).toContain("min-h-10");
    expect(avatar(teamRow).classList).toContain("size-8.75");
    expect(avatar(botRow).classList).toContain("size-8.75");
    expect(bots.classList).toContain("gap-0.5");
    expect(bots.classList).toContain("pl-1.75");
    expect(bots.className).not.toMatch(/border|ml-/);
    expect(within(teamRow as HTMLElement).getByText("General").classList).toContain("text-headline");
    expect(within(botRow as HTMLElement).getByText("Narrator").parentElement!.classList).toContain("text-body");
    expect(within(teamRow as HTMLElement).getByText("No chats yet").classList).toContain("text-callout");
  });

  it("shrinks the rows but not the avatars when the last message is off", async () => {
    const { teamRow, botRow } = await render(false);
    expect(teamRow.classList).toContain("min-h-10");
    expect(botRow.classList).toContain("min-h-9");
    expect(avatar(teamRow).classList).toContain("size-8.75");
    expect(avatar(botRow).classList).toContain("size-8.75");
  });
});
