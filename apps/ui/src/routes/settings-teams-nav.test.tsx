// @vitest-environment jsdom
/** Settings › Teams & bots tanpa tab (N1): satu daftar, halaman Team, halaman Bot, jejak, dan penjaga draf. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { routeTree } from "@/routeTree.gen";
import { stubBackend } from "@/test/render";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }),
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const AVATAR = { color_from: "", color_to: "", avatar_kind: "initials", avatar_ref: null, avatar_poster_ref: null, avatar_mime: null };
const bot = (id: string, name: string, teamId: string, extra: Record<string, unknown> = {}) => ({ id, slug: id, name, role_tag: "video", is_boss: false, archived: false, team_id: teamId, description: "", ...AVATAR, ...extra });
const EDITOR = bot("b1", "Editor", "video");
const team = (id: string, name: string, bots: unknown[]) => ({
  id, slug: id, name, description: `${name} work`, ...AVATAR, pinned: true, sidebar_order: 0, is_default: false, archived: false,
  default_engine: "works", default_model: null, default_style: "short", default_work_mode: "auto", muted: false, quiet_hours: null,
  allowed_folders: [], allowed_tools: [], allowed_skills: [], allowed_mcp: [], max_usd_per_month: 30, channel_routes: {},
  created_at: "", updated_at: "", boss_id: null, bot_count: bots.length, non_boss_count: bots.length, bots,
});
const VIDEO = team("video", "Video Creation", [EDITOR]);
const MARKETING = team("marketing", "Marketing", [bot("b2", "Scout", "marketing")]);

const field = (value: unknown) => ({ value, source: "inherited", team_value: value, bot_override: null, clamped: false, dropped: [] });
const FIELDS = Object.fromEntries(["allowed_tools", "allowed_skills", "allowed_mcp", "allowed_folders"].map((key) => [key, field([])]));
const detail = (entry: typeof VIDEO) => ({ team: entry, docs: { notes: { content: "" } }, ignored: { allowed_tools: [], allowed_skills: [], allowed_mcp: [], allowed_folders: [] } });

async function renderAt(url: string, extra: Record<string, unknown> = {}) {
  const calls = stubBackend({
    "GET /api/bot-teams": { teams: [VIDEO, MARKETING] },
    "GET /api/bot-teams/video": detail(VIDEO),
    "GET /api/bot-teams/marketing": detail(MARKETING),
    "GET /api/bot-policy-options": { tools: [], skills: [], mcp: [], folders: [] },
    "GET /api/models": { selectable: [] },
    "GET /api/bots/b1": { bot: EDITOR, policy: { fields: { ...FIELDS, work_mode: field("auto"), max_usd_per_month: field(30), model: field(null), style: field("short") } }, docs: { soul: { content: "Calm.", version: 1 } } },
    "GET /api/bots/b1/history": { revisions: [], entries: [] },
    ...extra,
  });
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [url] }) });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  const search = () => router.state.location.search as { section?: string; team?: string; bot?: string };
  return { router, search, calls };
}

// Sidebar aplikasi juga memuat nama Team; semua pencarian dibatasi ke halaman Settings.
const page = () => within(document.querySelector<HTMLElement>("[data-settings-page]")!);
const crumbs = () => page().getByRole("navigation", { name: "Breadcrumb" });
const click = async (name: string | RegExp) => {
  await waitFor(() => expect(page().getByRole("button", { name })).toBeTruthy(), { timeout: 4000 });
  fireEvent.click(page().getByRole("button", { name }));
};

describe("Settings > Teams & bots without tabs", { timeout: 20_000 }, () => {
  it("lists every team with its bots and offers New bot and New team", async () => {
    await renderAt("/settings?section=teams");
    await waitFor(() => expect(page().getByRole("button", { name: /^Video Creation/ })).toBeTruthy());
    expect(page().getByRole("button", { name: /^Editor/ })).toBeTruthy();
    expect(page().getByRole("button", { name: /^Marketing/ })).toBeTruthy();
    expect(page().getByRole("button", { name: /^Scout/ })).toBeTruthy();
    expect(page().getAllByRole("button", { name: "New bot" })).toHaveLength(2);
    expect(page().getByRole("button", { name: "New team" })).toBeTruthy();
    expect(page().getByRole("heading", { level: 2, name: "Teams & bots" })).toBeTruthy();
    expect(page().queryByRole("combobox", { name: "Team" })).toBeNull();
    expect(page().queryByRole("radio", { name: "Bots" })).toBeNull();
  });

  it("drills list > team > bot with sub-pages in the URL and a clickable trail", async () => {
    const { search } = await renderAt("/settings?section=teams");
    await click(/^Video Creation/);
    await waitFor(() => expect(search().team).toBe("video"));
    await screen.findByLabelText("Name");
    expect(screen.queryByRole("heading", { level: 2, name: "Teams & bots" })).toBeNull();
    const titles = screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
    expect(titles).toEqual(["Identity", "Bots", "Defaults for bots", "Budget and notifications", "Team notes", "Template", "Archive or delete"]);

    await click(/^Editor/);
    await waitFor(() => expect(search()).toMatchObject({ team: "video", bot: "b1" }));
    await screen.findByRole("textbox", { name: "Soul" });
    expect(screen.queryByRole("button", { name: "Back to bots" })).toBeNull();
    expect(within(crumbs()).getByText("Editor").getAttribute("aria-current")).toBe("page");

    fireEvent.click(within(crumbs()).getByRole("button", { name: "Video Creation" }));
    await waitFor(() => expect(search().bot).toBeUndefined());
    fireEvent.click(within(crumbs()).getByRole("button", { name: "Teams & bots" }));
    await waitFor(() => expect(search().team).toBeUndefined());
    expect(search().section).toBe("teams");
  });

  it("goes back with the browser history and up one level with Escape", async () => {
    const { router, search } = await renderAt("/settings?section=teams");
    await click(/^Video Creation/);
    await screen.findByLabelText("Name");
    await click(/^Editor/);
    await screen.findByRole("textbox", { name: "Soul" });

    router.history.back();
    await waitFor(() => expect(search().bot).toBeUndefined());
    await screen.findByLabelText("Name");
    expect(search().team).toBe("video");

    await click(/^Editor/);
    await screen.findByRole("textbox", { name: "Soul" });
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(search().bot).toBeUndefined());
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(search().team).toBeUndefined());
    expect(router.state.location.pathname).toBe("/settings");
  });

  it("warns before leaving a bot page with an unsaved Soul", async () => {
    const confirm = vi.spyOn(window, "confirm");
    const { search } = await renderAt("/settings?section=teams&team=video&bot=b1");
    const soul = await screen.findByRole("textbox", { name: "Soul" });
    fireEvent.change(soul, { target: { value: "Loud." } });

    fireEvent.click(within(crumbs()).getByRole("button", { name: "Video Creation" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(search().bot).toBe("b1");

    fireEvent.click(within(crumbs()).getByRole("button", { name: "Video Creation" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Discard" }));
    await waitFor(() => expect(search().bot).toBeUndefined());
    await click(/^Editor/);
    expect(((await screen.findByRole("textbox", { name: "Soul" })) as HTMLTextAreaElement).value).toBe("Calm.");
    confirm.mockRestore();
  });

  it("returns to the parent with a notice when the open team or bot is gone", async () => {
    const gone = await renderAt("/settings?section=teams&team=video&bot=nope");
    await waitFor(() => expect(gone.search().bot).toBeUndefined());
    expect(gone.search().team).toBe("video");
    expect((await waitFor(() => page().getByRole("status"))).textContent).toContain("bot is no longer available");

    cleanup();
    const archived = await renderAt("/settings?section=teams&team=old");
    await waitFor(() => expect(archived.search().team).toBeUndefined());
    expect((await waitFor(() => page().getByRole("status"))).textContent).toContain("team is no longer available");
  });
});
