// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BotsSection } from "@/components/settings/bots-section";
import { botTeamsApi, type BotTeamSummary } from "@/lib/bot-teams-api";

const bot = { id: "b1", name: "Scout", is_boss: false, role_tag: "writer" };
const team = { id: "t1", name: "Marketing", bots: [bot] } as unknown as BotTeamSummary;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("BotsSection satu halaman", () => {
  it("urutan bagian tetap, dan muat ulang yang gagal tidak mengosongkan halaman atau draf Soul", async () => {
    vi.spyOn(botTeamsApi, "botHistory").mockRejectedValue(new Error("history down"));
    const get = vi.spyOn(botTeamsApi, "getBot").mockResolvedValue({ bot, docs: {} } as unknown as Awaited<ReturnType<typeof botTeamsApi.getBot>>);
    const client = new QueryClient();
    render(
      <QueryClientProvider client={client}>
        <BotsSection team={team} onTeamChange={() => {}} onOpenTeam={() => {}} />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Open Scout" }));
    const soul = (await screen.findByRole("textbox", { name: "Soul" })) as HTMLTextAreaElement;
    expect(screen.getAllByRole("heading", { level: 2 }).map((item) => item.textContent)).toEqual(["Scout", "Profile", "Soul", "Memory", "Memory layers", "Notifications", "History", "Archive"]);
    fireEvent.change(soul, { target: { value: "unsaved" } });
    get.mockRejectedValue(new Error("down"));
    await client.refetchQueries({ queryKey: ["bot-detail", "b1"] });
    await waitFor(() => expect(client.getQueryState(["bot-detail", "b1"])?.status).toBe("error"));
    expect((screen.getByRole("textbox", { name: "Soul" }) as HTMLTextAreaElement).value).toBe("unsaved");
    expect(screen.getByText(/Could not refresh/)).toBeTruthy();
    get.mockResolvedValue({ bot, docs: {} } as unknown as Awaited<ReturnType<typeof botTeamsApi.getBot>>);
    fireEvent.click(screen.getAllByRole("button", { name: "Retry" })[0]);
    await waitFor(() => expect(screen.queryByText(/Could not refresh/)).toBeNull());
  });

  it("pencarian tanpa Bot terbuka: petunjuk di daftar, hilang sesudah Bot dibuka", () => {
    vi.spyOn(botTeamsApi, "getBot").mockReturnValue(new Promise(() => {}));
    const done = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <BotsSection team={team} onTeamChange={() => {}} onOpenTeam={() => {}} wanted="Soul" onWantedDone={done} />
      </QueryClientProvider>,
    );
    expect(screen.getByRole("status").textContent).toBe("Choose a bot to see its Soul.");
    expect(done).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Open Scout" }));
    expect(done).toHaveBeenCalled();
  });
});
