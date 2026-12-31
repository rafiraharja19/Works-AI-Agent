// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BotPage } from "@/components/settings/bots-section";
import { TeamSection } from "@/components/settings/team-section";
import { botTeamsApi, type BotTeamSummary } from "@/lib/bot-teams-api";
import { SettingsTargetContext } from "@/lib/settings-index";
import { renderWithApp } from "@/test/render";

const bot = { id: "b1", name: "Scout", is_boss: false, role_tag: "writer", team_id: "t1" };
const team = { id: "t1", name: "Marketing", bots: [bot] } as unknown as BotTeamSummary;
const got = { bot, docs: {} } as unknown as Awaited<ReturnType<typeof botTeamsApi.getBot>>;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Halaman Bot satu halaman", () => {
  it("urutan bagian tetap, dan muat ulang yang gagal tidak mengosongkan halaman atau draf Soul", async () => {
    vi.spyOn(botTeamsApi, "botHistory").mockRejectedValue(new Error("history down"));
    const get = vi.spyOn(botTeamsApi, "getBot").mockResolvedValue(got);
    const { client } = renderWithApp(<BotPage botId="b1" team={team} onMoved={() => {}} onArchived={() => {}} onOpenTeam={() => {}} />, "/settings");
    const soul = (await screen.findByRole("textbox", { name: "Soul" })) as HTMLTextAreaElement;
    expect(screen.getAllByRole("heading", { level: 2 }).map((item) => item.textContent)).toEqual(["Profile", "Soul", "Memory", "Memory layers", "Look around", "Memory upkeep", "Items", "Notifications", "History", "Archive"]);
    fireEvent.change(soul, { target: { value: "unsaved" } });
    get.mockRejectedValue(new Error("down"));
    await client.refetchQueries({ queryKey: ["bot-detail", "b1"] });
    await waitFor(() => expect(client.getQueryState(["bot-detail", "b1"])?.status).toBe("error"));
    expect((screen.getByRole("textbox", { name: "Soul" }) as HTMLTextAreaElement).value).toBe("unsaved");
    expect(screen.getByText(/Could not refresh/)).toBeTruthy();
    get.mockResolvedValue(got);
    fireEvent.click(screen.getAllByRole("button", { name: "Retry" })[0]);
    await waitFor(() => expect(screen.queryByText(/Could not refresh/)).toBeNull());
  });

  it("pencarian tanpa Bot terbuka: petunjuk di daftar, hilang sesudah Bot dibuka", async () => {
    vi.spyOn(botTeamsApi, "listTeams").mockResolvedValue([team]);
    vi.spyOn(botTeamsApi, "getTeam").mockReturnValue(new Promise(() => {}));
    vi.spyOn(botTeamsApi, "getBot").mockReturnValue(new Promise(() => {}));
    renderWithApp(
      <SettingsTargetContext.Provider value={{ kind: "card", paneId: "teams", label: "Soul", page: "bot" }}>
        <TeamSection />
      </SettingsTargetContext.Provider>,
      "/settings?section=teams",
    );
    const row = await screen.findByRole("button", { name: /^Scout/ });
    expect(screen.getByRole("status").textContent).toBe("Choose a bot to see its Soul.");
    fireEvent.click(row);
    await waitFor(() => expect(screen.queryByRole("status", { name: "" })?.textContent ?? "").not.toContain("Choose a bot"));
  });
});

describe("Nama Bot", () => {
  it("Boss bisa diganti namanya; nama kosong ditolak dengan pesan", async () => {
    vi.spyOn(botTeamsApi, "botHistory").mockRejectedValue(new Error("history down"));
    vi.spyOn(botTeamsApi, "getBot").mockResolvedValue({ bot: { ...bot, is_boss: true }, docs: {} } as unknown as typeof got);
    const update = vi.spyOn(botTeamsApi, "updateBot").mockResolvedValue({});
    renderWithApp(<BotPage botId="b1" team={team} onMoved={() => {}} onArchived={() => {}} onOpenTeam={() => {}} />, "/settings");
    const field = await screen.findByRole("textbox", { name: "Name" });
    fireEvent.change(field, { target: { value: "  " } });
    fireEvent.blur(field);
    expect(await screen.findByText("Name cannot be empty.")).toBeTruthy();
    expect(update).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: "Ranger" } });
    fireEvent.blur(field);
    await waitFor(() => expect(update).toHaveBeenCalledWith("b1", { name: "Ranger" }));
  });
});
