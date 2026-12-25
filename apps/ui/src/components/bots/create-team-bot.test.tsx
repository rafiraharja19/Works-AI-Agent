// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppSidebar } from "@/components/app-sidebar";
import { BotFirstScreen } from "@/components/bots/bot-first-screen";
import { CreateBotModal } from "@/components/bots/create-bot-modal";
import { CreateTeamModal } from "@/components/bots/create-team-modal";
import { ApiError } from "@/lib/api";
import { getConversationRuntime } from "@/lib/chat-store";
import {
  BOT_AVATAR_COLORS,
  extractBotApiError,
  formatRoleTag,
  formatWorkModeLabel,
  slugifyEntityName,
  type BotRecord,
  type BotSummary,
  type BotTeamSummary,
} from "@/lib/bot-teams-api";
import { collectAllLiveTabs, getActiveTeamId, resetWorkspaceStore, switchTeam } from "@/lib/workspace";
import { renderWithApp, stubBackend } from "@/test/render";

const makeBotSummary = (overrides: Partial<BotSummary> & { id: string; name: string }): BotSummary => ({
  slug: overrides.id,
  role_tag: "umum",
  is_boss: false,
  archived: false,
  color_from: BOT_AVATAR_COLORS[1]!.from,
  color_to: BOT_AVATAR_COLORS[1]!.to,
  avatar_kind: "initials",
  avatar_ref: null,
  avatar_poster_ref: null,
  avatar_mime: null,
  ...overrides,
});

const makeBotRecord = (overrides: Partial<BotRecord> & { id: string; team_id: string; name: string }): BotRecord => ({
  ...makeBotSummary(overrides),
  description: "",
  policy: null,
  ...overrides,
});

const makeTeam = (overrides: Partial<BotTeamSummary> & { id: string; name: string }): BotTeamSummary => ({
  slug: overrides.id,
  description: "",
  color_from: BOT_AVATAR_COLORS[0]!.from,
  color_to: BOT_AVATAR_COLORS[0]!.to,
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

const baseSidebarProps = {
  pending: 0,
  showSettings: true,
  overlayOpen: false,
  onOverlayClose: () => undefined,
};

beforeEach(() => {
  window.localStorage.clear();
  resetWorkspaceStore();
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }),
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("bot-teams 35.6 helpers", () => {
  it("slugifies names cleanly with safe fallback and max 32 chars", () => {
    expect(slugifyEntityName("Video Creation!", "team")).toBe("video-creation");
    expect(slugifyEntityName("   !!!   ", "team")).toBe("team");
    expect(slugifyEntityName("A".repeat(50), "bot").length).toBe(32);
  });

  it("formats role tags, work mode labels, and friendly API errors", () => {
    expect(formatRoleTag("umum")).toBe("General");
    expect(formatRoleTag("desain-ui")).toBe("Desain UI");
    expect(formatWorkModeLabel("full_access")).toBe("Full access");
    expect(formatWorkModeLabel("auto")).toBe("Auto");
    expect(extractBotApiError(new ApiError("http", "dup", 409, "team_slug_exists"), "fallback")).toContain("already exists");
    expect(extractBotApiError(new ApiError("http", "dup", 409, "bot_slug_exists"), "fallback")).toContain("in this team");
  });
});

describe("CreateTeamModal", () => {
  it("validates empty name, applies the color swatch, submits POST /api/bot-teams, and switches team", async () => {
    const onCreated = vi.fn();
    const onOpenChange = vi.fn();
    const generalTeam = makeTeam({ id: "umum", name: "General", is_default: true, sidebar_order: 0 });
    const createdTeam = makeTeam({
      id: "podcast-studio",
      slug: "podcast-studio",
      name: "Podcast studio",
      description: "Weekly audio episodes.",
      color_from: BOT_AVATAR_COLORS[4]!.from,
      color_to: BOT_AVATAR_COLORS[4]!.to,
      sidebar_order: 1,
      boss_id: "boss-podcast",
      bots: [makeBotSummary({ id: "boss-podcast", name: "Boss Podcast studio", is_boss: true })],
    });
    const calls = stubBackend({
      "GET /api/bot-teams": { teams: [generalTeam] },
      "POST /api/bot-teams": { team: createdTeam, boss: makeBotRecord({ id: "boss-podcast", team_id: createdTeam.id, name: "Boss Podcast studio", is_boss: true }) },
    });

    renderWithApp(<CreateTeamModal open onOpenChange={onOpenChange} onCreated={onCreated} />, "/chat");

    const submit = await screen.findByRole("button", { name: "Create team" });
    expect((submit as HTMLButtonElement).disabled).toBe(true);

    // templat hanya lewat "Use a template"; tidak ada pil pemula
    expect(screen.queryByRole("group", { name: "Team starter" })).toBeNull();

    fireEvent.change(screen.getByLabelText("Team name"), { target: { value: "Podcast studio" } });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Weekly audio episodes." } });
    fireEvent.click(screen.getByRole("button", { name: "Orange" }));
    expect(screen.getByRole("button", { name: "Orange" }).getAttribute("aria-pressed")).toBe("true");
    expect((submit as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(submit);

    await waitFor(() => {
      const post = calls.find((c) => c.key === "POST /api/bot-teams");
      expect(post?.body).toMatchObject({
        slug: "podcast-studio",
        name: "Podcast studio",
        description: "Weekly audio episodes.",
        color_from: BOT_AVATAR_COLORS[4]!.from,
        color_to: BOT_AVATAR_COLORS[4]!.to,
        pinned: true,
      });
    });

    expect(getActiveTeamId()).toBe("podcast-studio");
    expect(onCreated).toHaveBeenCalledWith(createdTeam, expect.objectContaining({ id: "boss-podcast" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("shows friendly inline error when team slug already exists", async () => {
    const onOpenChange = vi.fn();
    stubBackend({
      "GET /api/bot-teams": { teams: [makeTeam({ id: "umum", name: "General", is_default: true })] },
      "POST /api/bot-teams": () =>
        new Response(JSON.stringify({ detail: { code: "team_slug_exists", message: "Team slug exists." } }), {
          status: 409,
          headers: { "Content-Type": "application/json" },
        }),
    });

    renderWithApp(<CreateTeamModal open onOpenChange={onOpenChange} />, "/chat");
    fireEvent.change(await screen.findByLabelText("Team name"), { target: { value: "Video" } });
    fireEvent.click(screen.getByRole("button", { name: "Create team" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("already exists");
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });
});

describe("CreateBotModal", () => {
  it("puts Choose photo under the swatches so the eight colors stay on one row", async () => {
    stubBackend({ "GET /api/bot-teams": { teams: [makeTeam({ id: "umum", name: "General", is_default: true })] } });
    renderWithApp(<CreateBotModal open onOpenChange={vi.fn()} />, "/chat");
    const colors = await screen.findByRole("group", { name: "Avatar color" });
    expect(colors.parentElement?.querySelector("[data-choose-photo]")).toBeTruthy();
  });

  it("defaults to initialTeamId, respects inherit policy switch, submits POST /api/bots, and opens bot-chat tab", async () => {
    const onCreated = vi.fn();
    const onOpenChange = vi.fn();
    const teamVideo = makeTeam({
      id: "video",
      name: "Video Creation",
      default_work_mode: "full_access",
      default_style: "balanced",
      default_engine: "works",
    });
    const createdBot = makeBotRecord({
      id: "bot-narrator",
      team_id: "video",
      slug: "narrator",
      name: "Narrator",
      role_tag: "script-writer",
      description: "Writes clear outlines.",
      color_from: BOT_AVATAR_COLORS[3]!.from,
      color_to: BOT_AVATAR_COLORS[3]!.to,
    });
    const calls = stubBackend({
      "GET /api/bot-teams": {
        teams: [
          makeTeam({ id: "umum", name: "General", is_default: true, sidebar_order: 0 }),
          teamVideo,
        ],
      },
      "POST /api/bots": { bot: createdBot, policy: null },
    });

    renderWithApp(
      <CreateBotModal open onOpenChange={onOpenChange} initialTeamId="video" onCreated={onCreated} />,
      "/chat",
    );

    expect(await screen.findByText("New bot in Video Creation")).toBeTruthy();
    const submit = screen.getByRole("button", { name: "Create bot" });
    expect((submit as HTMLButtonElement).disabled).toBe(true);

    const inheritSwitch = screen.getByRole("switch", { name: "Inherit team policy" });
    expect(inheritSwitch.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(inheritSwitch);
    expect(inheritSwitch.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText("Answer style")).toBeTruthy();
    expect(screen.getByText("Permission mode")).toBeTruthy();
    // Full access must never be offered in creation modal (TB-10).
    fireEvent.click(screen.getByRole("combobox", { name: "Permission mode" }));
    expect(screen.queryByRole("option", { name: "Full access" })).toBeNull();
    fireEvent.click(screen.getByRole("option", { name: "Auto" }));

    fireEvent.change(screen.getByLabelText("Bot name"), { target: { value: "Narrator" } });
    fireEvent.change(screen.getByLabelText("Role"), { target: { value: "Script writer" } });
    fireEvent.change(screen.getByLabelText("Short role description"), { target: { value: "Writes clear outlines." } });
    fireEvent.click(submit);

    await waitFor(() => {
      const post = calls.find((c) => c.key === "POST /api/bots");
      expect(post?.body).toMatchObject({
        team_id: "video",
        slug: "narrator",
        name: "Narrator",
        role_tag: "script-writer",
        description: "Writes clear outlines.",
        work_mode_override: "auto",
      });
    });

    expect(getActiveTeamId()).toBe("video");
    expect(collectAllLiveTabs().some((t) => t.kind === "bot-chat" && t.botId === "bot-narrator")).toBe(true);
    expect(onCreated).toHaveBeenCalledWith(createdBot, "video");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("keeps every field and the chosen Team through the template step and Back", async () => {
    const calls = stubBackend({
      "GET /api/bot-teams": { teams: [makeTeam({ id: "umum", name: "General", is_default: true }), makeTeam({ id: "video", name: "Video Creation" })] },
      "GET /api/bot-templates": { teams: [], bots: [] },
    });
    renderWithApp(<CreateBotModal open onOpenChange={vi.fn()} initialTeamId="umum" />, "/chat");
    fireEvent.change(await screen.findByLabelText("Bot name"), { target: { value: "Narrator" } });
    fireEvent.change(screen.getByLabelText("Role"), { target: { value: "Writer" } });
    fireEvent.change(screen.getByLabelText("Short role description"), { target: { value: "Outlines." } });
    fireEvent.click(screen.getByRole("button", { name: "Orange" }));
    fireEvent.click(screen.getByRole("switch", { name: "Inherit team policy" }));
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Use a template/ }));
    expect(screen.getByRole("dialog", { name: "Choose a template" })).toBeTruthy();
    fireEvent.click(screen.getByRole("combobox", { name: "Team" }));
    fireEvent.click(screen.getByRole("option", { name: "Video Creation" }));
    fireEvent.click(screen.getByRole("button", { name: "Back" }));

    expect(screen.getByRole("dialog", { name: "New bot in Video Creation" })).toBeTruthy();
    expect((screen.getByLabelText("Bot name") as HTMLInputElement).value).toBe("Narrator");
    expect((screen.getByLabelText("Role") as HTMLInputElement).value).toBe("Writer");
    expect((screen.getByLabelText("Short role description") as HTMLTextAreaElement).value).toBe("Outlines.");
    expect(screen.getByRole("button", { name: "Orange" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("switch", { name: "Inherit team policy" }).getAttribute("aria-checked")).toBe("false");
    expect(calls.some((call) => call.key.startsWith("POST"))).toBe(false);
  });

  it("shows friendly inline error when bot creation fails", async () => {
    const onOpenChange = vi.fn();
    stubBackend({
      "GET /api/bot-teams": { teams: [makeTeam({ id: "umum", name: "General", is_default: true })] },
      "POST /api/bots": () =>
        new Response(JSON.stringify({ detail: { code: "bot_slug_exists", message: "Exists." } }), {
          status: 409,
          headers: { "Content-Type": "application/json" },
        }),
    });

    renderWithApp(<CreateBotModal open onOpenChange={onOpenChange} initialTeamId="umum" />, "/chat");
    fireEvent.change(await screen.findByLabelText("Bot name"), { target: { value: "Auditor" } });
    fireEvent.click(screen.getByRole("button", { name: "Create bot" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("in this team");
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });
});

describe("BotFirstScreen", () => {
  it("renders the Boss start screen and fills the composer on a starter click", async () => {
    const onSelectPrompt = vi.fn();
    const team = makeTeam({
      id: "video",
      name: "Video Creation",
      default_engine: "works",
      default_style: "balanced",
      default_work_mode: "auto",
    });
    const boss = makeBotRecord({
      id: "boss-video",
      team_id: "video",
      name: "Boss Video",
      role_tag: "orchestrator",
      description: "Plans tasks for Video Creation.",
      is_boss: true,
      policy: { work_mode: "auto", style: "balanced", engine: "works", work_mode_source: "team", style_source: "team" },
    });
    stubBackend({
      "GET /api/bot-teams": { teams: [team] },
      "GET /api/work-mode": { mode: "auto" },
      "GET /api/model": { model: "auto" },
    });

    renderWithApp(
      <BotFirstScreen
        tabId="tab-boss-video"
        bot={boss}
        team={team}
        onSelectPrompt={onSelectPrompt}
      />,
      "/chat",
    );

    expect(await screen.findByRole("heading", { name: "What should the team work on?" })).toBeTruthy();

    const group = screen.getByRole("group", { name: "Starter prompts" });
    const starters = within(group).getAllByRole("button");
    expect(starters.length).toBe(4);
    fireEvent.click(starters[0]!);
    expect(onSelectPrompt).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      const input = document.querySelector<HTMLElement>("[data-bot-first-screen] [data-composer-input]");
      expect(input?.textContent || (input as HTMLInputElement | null)?.value || "").toContain("Plan this week");
    });
  });

  it("shows custom policy summary when bot overrides team defaults", async () => {
    const team = makeTeam({ id: "coding", name: "Coding", default_work_mode: "auto", default_style: "balanced" });
    const bot = makeBotRecord({
      id: "bot-auditor",
      team_id: "coding",
      name: "Auditor",
      role_tag: "auditor",
      policy: { work_mode: "manual", style: "detailed", engine: "works", work_mode_source: "bot", style_source: "bot" },
    });
    stubBackend({
      "GET /api/bot-teams": { teams: [team] },
      "GET /api/work-mode": { mode: "manual" },
      "GET /api/model": { model: "auto" },
    });

    renderWithApp(<BotFirstScreen tabId="tab-auditor" bot={bot} team={team} />, "/chat");
    expect(await screen.findByText("Custom bot policy · Manual · Detailed · works")).toBeTruthy();
  });
});

describe("BotFirstScreen first message (35.5b)", () => {
  const team = makeTeam({ id: "video", name: "Video Creation" });
  const boss = makeBotRecord({ id: "boss-video", team_id: "video", name: "Boss Video", is_boss: true });
  const open = "POST /api/bots/boss-video/conversation";
  beforeEach(() => localStorage.setItem("works.connection", JSON.stringify({ apiBase: "http://127.0.0.1:8000", token: "t" })));
  afterEach(() => localStorage.removeItem("works.connection"));

  // Runtime draf global per tabId: tiap tes memakai tab sendiri.
  async function sendFromFirstScreen(tabId: string) {
    renderWithApp(<BotFirstScreen tabId={tabId} bot={boss} team={team} />, "/chat");
    const editor = await waitFor(() => {
      const found = document.querySelector<HTMLElement>("[data-bot-first-screen] [data-composer-input]");
      expect(found).toBeTruthy();
      return found!;
    });
    editor.textContent = "Plan the week";
    fireEvent.input(editor);
    fireEvent.keyDown(editor, { key: "Enter" });
    fireEvent.keyDown(editor, { key: "Enter" });
    return editor;
  }

  const streamCalls = () =>
    (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.filter(([input]) => String(input).includes("/api/chat/stream"));

  it("creates one bot conversation and sends the message into it", async () => {
    const calls = stubBackend({
      "GET /api/bot-teams": { teams: [team] },
      [open]: { conversation_id: "conv-boss" },
    });
    await sendFromFirstScreen("tab-first-ok");
    await waitFor(() => expect(streamCalls()).toHaveLength(1));
    expect((streamCalls()[0]![1].body as FormData).get("conversation_id")).toBe("conv-boss");
    expect(calls.filter((call) => call.key === open)).toHaveLength(1);
  });

  it("does not send the message as a normal chat when the conversation cannot be created", async () => {
    const calls = stubBackend({
      "GET /api/bot-teams": { teams: [team] },
      [open]: new Response(JSON.stringify({ detail: { code: "team_archived", message: "Team is archived." } }), { status: 403 }),
    });
    const editor = await sendFromFirstScreen("tab-first-fail");
    await waitFor(() => expect(calls.some((call) => call.key === open)).toBe(true));
    await waitFor(() => expect(editor.textContent).toContain("Plan the week"));
    expect(streamCalls()).toHaveLength(0);
  });
});

describe("BotFirstScreen typed text survives the setup chat (35.6e)", () => {
  const team = makeTeam({ id: "video", name: "Video Creation" });
  const bot = makeBotRecord({ id: "scout", team_id: "video", name: "Scout" });
  const start = "POST /api/bots/scout/kickoff/start";
  const open = "POST /api/bots/scout/conversation";
  beforeEach(() => {
    resetWorkspaceStore();
    localStorage.setItem("works.connection", JSON.stringify({ apiBase: "http://127.0.0.1:8000", token: "t" }));
  });
  afterEach(() => localStorage.removeItem("works.connection"));

  /** kickoff/start yang ditahan sampai tes melepasnya. */
  function mountHeld(tabId: string) {
    let release!: () => void;
    const held = new Promise<Response>((resolve) => {
      release = () => resolve(new Response(JSON.stringify({ conversation_id: `setup-${tabId}` }), { headers: { "Content-Type": "application/json" } }));
    });
    // Seperti server: kickoff sudah diproses, jadi /conversation membuat percakapan LAIN bila dipanggil.
    const calls = stubBackend({ "GET /api/bot-teams": { teams: [team] }, [start]: () => held, [open]: { conversation_id: "other" } });
    renderWithApp(<BotFirstScreen tabId={tabId} bot={bot} team={team} />, "/chat");
    return { calls, release };
  }
  const editorOf = () =>
    waitFor(() => {
      const found = document.querySelector<HTMLElement>("[data-bot-first-screen] [data-composer-input]");
      expect(found).toBeTruthy();
      return found!;
    });
  const streamCalls = () =>
    (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.filter(([input]) => String(input).includes("/api/chat/stream"));
  const setupTab = (id: string) => collectAllLiveTabs().find((tab) => tab.kind === "chat" && tab.conversationId === id);

  it("moves unsent typed text into the setup chat without sending it", async () => {
    const { release } = mountHeld("tab-typed");
    const editor = await editorOf();
    editor.textContent = "Plan the week";
    fireEvent.input(editor);
    release();
    await waitFor(() => expect(setupTab("setup-tab-typed")).toBeTruthy());
    await waitFor(() => expect(getConversationRuntime("setup-tab-typed").draft).toBe("Plan the week"));
    expect(streamCalls()).toHaveLength(0);
  });

  it("moves a clicked starter prompt into the setup chat", async () => {
    const { release } = mountHeld("tab-starter");
    const editor = await editorOf();
    fireEvent.click(document.querySelector<HTMLElement>("[data-starter-prompt]")!);
    await waitFor(() => expect(editor.textContent).toContain("Help me"));
    release();
    await waitFor(() => expect(getConversationRuntime("setup-tab-starter").draft).toContain("Help me"));
    expect(streamCalls()).toHaveLength(0);
  });

  it("sends a message submitted before kickoff finished exactly once, into the setup chat", async () => {
    const { calls, release } = mountHeld("tab-sent");
    const editor = await editorOf();
    editor.textContent = "Plan the week";
    fireEvent.input(editor);
    fireEvent.keyDown(editor, { key: "Enter" });
    fireEvent.keyDown(editor, { key: "Enter" });
    release();
    await waitFor(() => expect(streamCalls()).toHaveLength(1));
    expect((streamCalls()[0]![1].body as FormData).get("conversation_id")).toBe("setup-tab-sent");
    await waitFor(() => expect(setupTab("setup-tab-sent")).toBeTruthy());
    expect(calls.filter((call) => call.key === open)).toHaveLength(0);
    expect(getConversationRuntime("setup-tab-sent").draft).toBe("");
    expect(streamCalls()).toHaveLength(1);
  });
});

describe("AppSidebar create triggers (35.6)", () => {
  it("opens CreateTeamModal from Teams + button and CreateBotModal from team accordion", async () => {
    switchTeam("video");
    const teamVideo = makeTeam({
      id: "video",
      name: "Video Creation",
      pinned: true,
      sidebar_order: 1,
      bots: [makeBotSummary({ id: "boss-video", name: "Boss Video", is_boss: true })],
    });
    stubBackend({
      "GET /api/conversations": { conversations: [] },
      "GET /api/bot-teams": { teams: [makeTeam({ id: "umum", name: "General", is_default: true }), teamVideo] },
    });

    renderWithApp(<AppSidebar {...baseSidebarProps} />, "/chat");
    const newTeamBtn = await screen.findByRole("button", { name: "New team" });
    fireEvent.click(newTeamBtn);
    expect(await screen.findByRole("dialog", { name: "New team" })).toBeTruthy();

    // Teams section stays expanded behind the dialog.
    expect(screen.getByRole("button", { name: "Teams", hidden: true }).getAttribute("aria-expanded")).toBe("true");

    // Escape closes CreateTeamModal.
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "New team" })).toBeNull();
    });

    // Click "+ New bot" inside Video Creation accordion.
    const newBotBtn = await screen.findByRole("button", { name: "New bot" });
    fireEvent.click(newBotBtn);
    expect(await screen.findByRole("dialog", { name: "New bot in Video Creation" })).toBeTruthy();
  });
});
