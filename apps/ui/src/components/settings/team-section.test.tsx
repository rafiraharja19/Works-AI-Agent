// @vitest-environment jsdom
import * as edit from "@/lib/docx-edit";
import * as saveFile from "@/lib/files/save-file";
import { openWorkspaceTab } from "@/lib/workspace/store";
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
    "GET /api/bots/b1/memory-lines": { version: 1, lines: ["one", "two"].map((text) => ({ key: text, text, pinned: false, origin: null })) },
    "GET /api/bot-teams/video/note-lines": { version: 0, lines: [] },
    ...extra,
  });
}

const TEAM_URL = "/settings?section=teams&team=video";
const renderTeam = () => renderWithApp(<TeamSection />, TEAM_URL);
const openBot = async () => {
  renderWithApp(<TeamSection />, `${TEAM_URL}&bot=b1`);
  await screen.findByRole("button", { name: "Reset permission mode" });
};
const clickReady = async (name: string) => {
  const button = (await screen.findByRole("button", { name })) as HTMLButtonElement;
  await waitFor(() => expect(button.disabled).toBe(false));
  fireEvent.click(button);
};

describe("TeamSection", () => {
  it("shows one row per team note with a menu", async () => {
    backend({ "GET /api/bot-teams/video/note-lines": { version: 1, lines: [{ key: "k1", text: "Releases go out on Fridays.", pinned: false, origin: null }] } });
    renderTeam();
    expect(await screen.findByRole("button", { name: "More: Releases go out on Fridays." })).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: "Team notes" })).toBeNull();
  });

  it("exports the team as a .md file from the Template card", async () => {
    const download = vi.spyOn(saveFile, "downloadTextFile").mockImplementation(() => {});
    backend({ "GET /api/bot-teams/video/export": new Response("# Marketing") });
    renderTeam();
    expect(await screen.findByText(/Soul text goes in as written; only recognized secret formats are masked\./)).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Export" }));
    await waitFor(() => expect(download).toHaveBeenCalledWith(expect.stringMatching(/\.md$/), "# Marketing", "text/markdown;charset=utf-8"));
    download.mockRestore();
  });

  it("marks inherited and overridden values from the server and Reset sends null", async () => {
    const calls = backend({ "PATCH /api/bots/b1": {} });
    await openBot();

    expect(screen.getByText("Overridden · team: Auto")).toBeTruthy();
    expect(screen.getAllByText("Inherited from Video Creation").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Reset answer style" })).toBeNull();
    expect(await screen.findByText("two")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Reset permission mode" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PATCH /api/bots/b1")?.body).toEqual({ work_mode_override: null }));
  });

  it("keeps the typed value and shows the server message when widening is refused", async () => {
    backend({ "PATCH /api/bots/b1": reject(400, "policy_widening_forbidden", "Budget cannot exceed the team limit.") });
    await openBot();

    const budget = screen.getByLabelText("Monthly budget") as HTMLInputElement;
    fireEvent.change(budget, { target: { value: "99" } });
    fireEvent.blur(budget);

    expect((await screen.findByRole("alert")).textContent).toContain("Budget cannot exceed the team limit.");
    expect(budget.value).toBe("99");
  });

  it("renames the team on blur", async () => {
    const calls = backend({ "PATCH /api/bot-teams/video": { team: TEAM } });
    renderTeam();

    const name = await screen.findByLabelText("Name");
    fireEvent.change(name, { target: { value: "Video Studio" } });
    fireEvent.blur(name);

    await waitFor(() => expect(calls.find((call) => call.key === "PATCH /api/bot-teams/video")?.body).toEqual({ name: "Video Studio" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it.each([
    ["Archive", "archived"],
    ["Delete team", "deleted"],
  ])("%s asks first, then returns to the list with a notice", async (button, done) => {
    const empty = { ...TEAM, non_boss_count: 0, bot_count: 0, bots: [] };
    const calls = backend({ "DELETE /api/bot-teams/video": {} }, empty);
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValue(true);
    renderTeam();

    await clickReady(button);
    expect(calls.some((call) => call.key.startsWith("DELETE"))).toBe(false);
    await clickReady(button);

    expect((await screen.findByRole("status")).textContent).toBe(`Video Creation was ${done}.`);
    expect(screen.getByRole("button", { name: "New team" })).toBeTruthy();
    confirm.mockRestore();
  });

  it.each(["Archive", "Delete team"])("%s is refused while a tab of the team has unsaved changes", async (button) => {
    const calls = backend({ "DELETE /api/bot-teams/video": {} }, { ...TEAM, non_boss_count: 0, bot_count: 0, bots: [] });
    const layout = openWorkspaceTab({ kind: "file-preview", filePath: "D:/a.docx", title: "a.docx" }, { teamId: "video" });
    const file = Object.values(layout.groups).flatMap((group) => group.tabs).find((tab) => tab.kind === "file-preview");
    const dirty = vi.spyOn(edit, "isDirty").mockImplementation((tabId) => tabId === file?.id);
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    renderTeam();

    await clickReady(button);

    expect((await screen.findByRole("alert")).textContent).toContain("Save or discard your file changes first");
    expect(confirm).not.toHaveBeenCalled();
    expect(calls.some((call) => call.key.startsWith("DELETE"))).toBe(false);
    dirty.mockRestore();
    confirm.mockRestore();
  });

  it("Delete team is refused while a tab in its Bot's own layout has unsaved changes", async () => {
    const calls = backend({ "DELETE /api/bot-teams/video": {} }, { ...TEAM, non_boss_count: 0, bot_count: 0, bots: [{ ...TEAM.bots[0]!, id: "boss-1" }] });
    const layout = openWorkspaceTab({ kind: "file-preview", filePath: "D:/a.docx", title: "a.docx" }, { teamId: "bot:boss-1" });
    const file = Object.values(layout.groups).flatMap((group) => group.tabs).find((tab) => tab.kind === "file-preview");
    const dirty = vi.spyOn(edit, "isDirty").mockImplementation((tabId) => tabId === file?.id);
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    renderTeam();

    await clickReady("Delete team");

    expect((await screen.findByRole("alert")).textContent).toContain("Save or discard your file changes first");
    expect(calls.some((call) => call.key.startsWith("DELETE"))).toBe(false);
    dirty.mockRestore();
    confirm.mockRestore();
  });

  it("locks every mode above the team limit on the bot", async () => {
    backend({}, { ...TEAM, default_work_mode: "plan" });
    await openBot();
    fireEvent.click(screen.getByRole("combobox", { name: "Permission mode" }));
    for (const name of ["Manual", "Auto", "Full access"]) {
      const locked = screen.getByRole("option", { name: new RegExp(`^${name}`) });
      expect(locked.getAttribute("aria-disabled")).toBe("true");
      expect(locked.textContent).toContain("Locked: team is Plan");
    }
    expect(screen.getByRole("option", { name: /^Plan/ }).getAttribute("aria-disabled")).toBeNull();
  });

  it("keeps a stored mode above the lowered team limit readable, with the mode in effect and Reset", async () => {
    const calls = backend(
      { "GET /api/bots/b1": { bot: BOT, policy: { fields: { ...FIELDS, work_mode: field("plan", "overridden", "plan", "auto") } } }, "PATCH /api/bots/b1": {} },
      { ...TEAM, default_work_mode: "plan" },
    );
    await openBot();
    expect(screen.getByRole("combobox", { name: "Permission mode" }).textContent).toBe("Auto");
    expect(screen.getByText("Auto is not applied. In effect: Plan.")).toBeTruthy();

    fireEvent.click(screen.getByRole("combobox", { name: "Permission mode" }));
    fireEvent.click(screen.getByRole("option", { name: /^Plan/ }));
    await waitFor(() => expect(calls.find((call) => call.key === "PATCH /api/bots/b1")?.body).toEqual({ work_mode_override: "plan" }));
    fireEvent.click(await screen.findByRole("button", { name: "Reset permission mode" }));
    await waitFor(() => expect(calls.filter((call) => call.key === "PATCH /api/bots/b1").at(-1)?.body).toEqual({ work_mode_override: null }));
  });

  it("locks Full access on the bot while the team is not on it", async () => {
    backend();
    await openBot();
    fireEvent.click(screen.getByRole("combobox", { name: "Permission mode" }));
    const locked = screen.getByRole("option", { name: /^Full access/ });
    expect(locked.getAttribute("aria-disabled")).toBe("true");
    expect(locked.textContent).toContain("Locked: team is Auto");
  });

  it("archives a bot after confirming and returns to its team with a notice", async () => {
    const calls = backend({ "DELETE /api/bots/b1": {} });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    await openBot();

    await clickReady("Archive bot");

    expect((await screen.findByRole("status")).textContent).toBe("Editor was archived.");
    expect(calls.some((call) => call.key === "DELETE /api/bots/b1")).toBe(true);
    confirm.mockRestore();
  });

  it("lets a normal bot move but keeps the Boss with its team", async () => {
    backend();
    await openBot();
    expect(screen.getByRole("combobox", { name: "Team" })).toBeTruthy();

    cleanup();
    backend({ "GET /api/bots/b1": { bot: { ...BOT, is_boss: true }, policy: { fields: FIELDS }, docs: {} } });
    await openBot();
    expect(screen.getByText("The Boss stays with its team.")).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: "Team" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Archive bot" })).toBeNull();
  });

  it("does not look saved when saving fails", async () => {
    backend({ "PATCH /api/bot-teams/video": reject(500, "internal_error", "Disk is full.") });
    renderTeam();

    const name = (await screen.findByLabelText("Name")) as HTMLInputElement;
    fireEvent.change(name, { target: { value: "Video Studio" } });
    fireEvent.blur(name);

    expect((await screen.findByRole("alert")).textContent).toBeTruthy();
    expect(name.value).toBe("Video Studio");
  });

  it("rejects a non-numeric budget locally instead of clearing the limit", async () => {
    const calls = backend({ "PATCH /api/bot-teams/video": { team: TEAM } });
    renderTeam();

    const budget = await screen.findByLabelText("Monthly budget");
    fireEvent.change(budget, { target: { value: "abc" } });
    fireEvent.blur(budget);

    expect((await screen.findByRole("alert")).textContent).toContain("Enter an amount");
    expect(calls.some((call) => call.key.startsWith("PATCH"))).toBe(false);
  });

  it("offers Full access on the team (31d.2), keeps custom channel lists, and names ignored entries", async () => {
    const calls = backend({ "PATCH /api/bot-teams/video": { team: TEAM } });
    renderTeam();

    await screen.findByText(/Not applied \(outside global settings\): gone_tool/);
    fireEvent.click(screen.getByRole("combobox", { name: "Permission mode" }));
    expect(screen.getByRole("option", { name: /^Full access.*Never asks before acting/ }).getAttribute("aria-disabled")).toBeNull();
    fireEvent.click(screen.getByRole("combobox", { name: "Permission mode" }));
    expect((screen.getByRole("switch", { name: /Default team for Telegram/ }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole("switch", { name: /Default team for Email/ }));
    await waitFor(() => expect(calls.find((call) => call.key === "PATCH /api/bot-teams/video")?.body).toEqual({ channel_routes: { telegram: ["123"], email: true } }));
    expect((screen.getByRole("button", { name: "Delete team" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows Full access as checked when it is on", async () => {
    backend({}, { ...TEAM, default_work_mode: "full_access" });
    renderTeam();
    const mode = await screen.findByRole("combobox", { name: "Permission mode" });
    expect(mode.textContent).toBe("Full access");
    fireEvent.click(mode);
    expect(screen.getByRole("option", { name: /^Full access/ }).getAttribute("aria-selected")).toBe("true");
  });
});

describe("Value menus on Team and Bot pages", () => {
  const pick = (menu: string, option: RegExp) => {
    fireEvent.click(screen.getByRole("combobox", { name: menu }));
    fireEvent.click(screen.getByRole("option", { name: option }));
  };

  it("saves the picked answer style and permission mode on the team", async () => {
    const calls = backend({ "PATCH /api/bot-teams/video": { team: TEAM } });
    renderTeam();
    await screen.findByRole("combobox", { name: "Answer style" });

    pick("Answer style", /^Detailed/);
    pick("Permission mode", /^Manual.*Every risky action asks you first/);

    await waitFor(() => expect(calls.filter((call) => call.key.startsWith("PATCH")).map((call) => call.body)).toEqual([{ default_style: "detailed" }, { default_work_mode: "manual" }]));
  });

  it("does not save when the current value is picked again", async () => {
    const calls = backend({ "PATCH /api/bots/b1": { bot: BOT } });
    await openBot();

    pick("Answer style", /^Short/);
    pick("Permission mode", /^Plan/);
    pick("Answer style", /^Balanced/);

    await waitFor(() => expect(calls.filter((call) => call.key.startsWith("PATCH")).map((call) => call.body)).toEqual([{ style_override: "balanced" }]));
  });
});

describe("TeamSection Full access notes (31d.2)", () => {
  const FULL = { ...TEAM, default_work_mode: "full_access", bots: [BOT, { ...BOT, id: "b2", slug: "reviewer", name: "Reviewer" }] };
  const listed = (id: string, value: string, source: string) => ({ ...BOT, id, policy: { work_mode: value, fields: { work_mode: field(value, source) } } });

  it("badges the team header and marks which bots inherit Full access", async () => {
    backend({ "GET /api/bots": { bots: [listed("b1", "full_access", "inherited"), listed("b2", "manual", "overridden")] } }, FULL);
    renderTeam();
    await screen.findByLabelText("Name");
    expect(await screen.findByText(/Inherited from the team/)).toBeTruthy();
    expect(screen.getByText(/Set on the bot: Manual/)).toBeTruthy();
    expect(screen.getAllByText("Full access", { selector: "[data-mode-badge]" })).toHaveLength(2); // header + satu bot
  });

  it("shows no badge when the team is not on Full access", async () => {
    backend();
    renderTeam();
    await screen.findByLabelText("Name");
    expect(document.querySelector("[data-mode-badge]")).toBeNull();
  });

  it("says Full access does not widen folders or add tools", async () => {
    backend();
    await openBot();
    expect(screen.getByText("Full access does not widen folders.")).toBeTruthy();
    expect(screen.getAllByText("Full access does not add tools.")).toHaveLength(2); // Tools dan Connectors
  });
});
