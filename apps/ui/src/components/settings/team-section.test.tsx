// @vitest-environment jsdom
import * as saveFile from "@/lib/files/save-file";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TeamSection } from "@/components/settings/team-section";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const AVATAR = { color_from: "", color_to: "", avatar_kind: "initials", avatar_ref: null, avatar_poster_ref: null, avatar_mime: null };
const BOT = { id: "b1", slug: "editor", name: "Editor", role_tag: "video", is_boss: false, archived: false, team_id: "video", description: "", ...AVATAR };
const TEAM = {
  id: "video",
  slug: "video",
  name: "Video Creation",
  description: "Videos",
  ...AVATAR,
  pinned: true,
  sidebar_order: 0,
  is_default: false,
  archived: false,
  default_engine: "works",
  default_model: null,
  default_style: "short",
  default_work_mode: "auto",
  muted: false,
  quiet_hours: null,
  allowed_folders: [],
  allowed_tools: ["web_search", "gone_tool"],
  allowed_skills: [],
  allowed_mcp: [],
  max_usd_per_month: 30,
  channel_routes: { telegram: ["123"] },
  created_at: "",
  updated_at: "",
  boss_id: null,
  bot_count: 1,
  non_boss_count: 1,
  bots: [BOT],
};

const field = (value: unknown, source: string, teamValue = value, override: unknown = null) => ({ value, source, team_value: teamValue, bot_override: override, clamped: false, dropped: [] });
const FIELDS = {
  allowed_tools: field(["web_search"], "inherited"),
  allowed_skills: field([], "inherited"),
  allowed_mcp: field([], "inherited"),
  allowed_folders: field([], "inherited"),
  work_mode: field("plan", "overridden", "auto", "plan"),
  max_usd_per_month: field(30, "inherited"),
  model: field(null, "global_default"),
  style: field("short", "inherited"),
};

const reject = (status: number, code: string, message: string) => () =>
  new Response(JSON.stringify({ detail: { code, message } }), { status, headers: { "Content-Type": "application/json" } });

function backend(extra: Record<string, unknown> = {}, team: Record<string, unknown> = TEAM) {
  return stubBackend({
    "GET /api/bot-teams": { teams: [team] },
    "GET /api/bot-teams/video": { team, docs: { notes: { content: "Brand is calm." } }, ignored: { allowed_tools: ["gone_tool"], allowed_skills: [], allowed_mcp: [], allowed_folders: [] } },
    "GET /api/bot-policy-options": { tools: ["web_search", "calculate"], skills: [], mcp: [], folders: [] },
    "GET /api/models": { selectable: [] },
    "GET /api/bots/b1": { bot: BOT, policy: { fields: FIELDS }, docs: { memory: { content: "one\ntwo" } } },
    "GET /api/bots/b1/history": { revisions: [], entries: [] },
    ...extra,
  });
}

const openBot = async () => {
  fireEvent.click(await screen.findByRole("radio", { name: "Bots" }));
  fireEvent.click(await screen.findByRole("button", { name: "Open Editor" }));
  await screen.findByRole("button", { name: "Reset permission mode" });
};

describe("TeamSection", () => {
  it("exports the team as a .md file from the Template card", async () => {
    const download = vi.spyOn(saveFile, "downloadTextFile").mockImplementation(() => {});
    backend({ "GET /api/bot-teams/video/export": new Response("# Marketing") });
    renderWithApp(<TeamSection />, "/settings");
    fireEvent.click(await screen.findByRole("button", { name: "Export" }));
    await waitFor(() => expect(download).toHaveBeenCalledWith(expect.stringMatching(/\.md$/), "# Marketing", "text/markdown;charset=utf-8"));
    download.mockRestore();
  });

  it("marks inherited and overridden values from the server and Reset sends null", async () => {
    const calls = backend({ "PATCH /api/bots/b1": {} });
    renderWithApp(<TeamSection />, "/settings");
    await openBot();

    expect(screen.getByText("Overridden · team: Auto")).toBeTruthy();
    expect(screen.getAllByText("Inherited from Video Creation").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Reset answer style" })).toBeNull();
    expect(screen.getByText("two")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Reset permission mode" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PATCH /api/bots/b1")?.body).toEqual({ work_mode_override: null }));
  });

  it("keeps the typed value and shows the server message when widening is refused", async () => {
    backend({ "PATCH /api/bots/b1": reject(400, "policy_widening_forbidden", "Budget cannot exceed the team limit.") });
    renderWithApp(<TeamSection />, "/settings");
    await openBot();

    const budget = screen.getByLabelText("Monthly budget") as HTMLInputElement;
    fireEvent.change(budget, { target: { value: "99" } });
    fireEvent.blur(budget);

    expect((await screen.findByRole("alert")).textContent).toContain("Budget cannot exceed the team limit.");
    expect(budget.value).toBe("99");
  });

  it("does not look saved when saving fails", async () => {
    backend({ "PATCH /api/bot-teams/video": reject(500, "internal_error", "Disk is full.") });
    renderWithApp(<TeamSection />, "/settings");

    const name = (await screen.findByLabelText("Name")) as HTMLInputElement;
    fireEvent.change(name, { target: { value: "Video Studio" } });
    fireEvent.blur(name);

    expect((await screen.findByRole("alert")).textContent).toBeTruthy();
    expect(name.value).toBe("Video Studio");
  });

  it("rejects a non-numeric budget locally instead of clearing the limit", async () => {
    const calls = backend({ "PATCH /api/bot-teams/video": { team: TEAM } });
    renderWithApp(<TeamSection />, "/settings");

    const budget = await screen.findByLabelText("Monthly budget");
    fireEvent.change(budget, { target: { value: "abc" } });
    fireEvent.blur(budget);

    expect((await screen.findByRole("alert")).textContent).toContain("Enter an amount");
    expect(calls.some((call) => call.key.startsWith("PATCH"))).toBe(false);
  });

  it("offers Full access on the team (31d.2), keeps custom channel lists, and names ignored entries", async () => {
    const calls = backend({ "PATCH /api/bot-teams/video": { team: TEAM } });
    renderWithApp(<TeamSection />, "/settings");

    await screen.findByText(/Not applied \(outside global settings\): gone_tool/);
    expect(screen.getByRole("radio", { name: "Full access" })).toBeTruthy();
    expect((screen.getByRole("switch", { name: /Default team for Telegram/ }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole("switch", { name: /Default team for Email/ }));
    await waitFor(() => expect(calls.find((call) => call.key === "PATCH /api/bot-teams/video")?.body).toEqual({ channel_routes: { telegram: ["123"], email: true } }));
    expect((screen.getByRole("button", { name: "Delete team" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows Full access as checked when it is on", async () => {
    backend({}, { ...TEAM, default_work_mode: "full_access" });
    renderWithApp(<TeamSection />, "/settings");
    expect((await screen.findByRole("radio", { name: "Full access" })).getAttribute("aria-checked")).toBe("true");
  });
});

describe("TeamSection Full access notes (31d.2)", () => {
  const FULL = { ...TEAM, default_work_mode: "full_access", bots: [BOT, { ...BOT, id: "b2", slug: "reviewer", name: "Reviewer" }] };
  const listed = (id: string, value: string, source: string) => ({ ...BOT, id, policy: { work_mode: value, fields: { work_mode: field(value, source) } } });

  it("badges the team header and marks which bots inherit Full access", async () => {
    backend({ "GET /api/bots": { bots: [listed("b1", "full_access", "inherited"), listed("b2", "manual", "overridden")] } }, FULL);
    renderWithApp(<TeamSection />, "/settings");
    await screen.findByLabelText("Name");
    expect(screen.getAllByText("Full access", { selector: "[data-mode-badge]" })).toHaveLength(1);

    fireEvent.click(screen.getByRole("radio", { name: "Bots" }));
    expect(await screen.findByText(/Inherited from the team/)).toBeTruthy();
    expect(screen.getByText(/Set on the bot: Manual/)).toBeTruthy();
    expect(screen.getAllByText("Full access", { selector: "[data-mode-badge]" })).toHaveLength(2); // header + satu bot
  });

  it("shows no badge when the team is not on Full access", async () => {
    backend();
    renderWithApp(<TeamSection />, "/settings");
    await screen.findByLabelText("Name");
    expect(document.querySelector("[data-mode-badge]")).toBeNull();
  });

  it("says Full access does not widen folders or add tools", async () => {
    backend();
    renderWithApp(<TeamSection />, "/settings");
    await openBot();
    expect(screen.getByText("Full access does not widen folders.")).toBeTruthy();
    expect(screen.getAllByText("Full access does not add tools.")).toHaveLength(2); // Tools dan Connectors
  });
});
