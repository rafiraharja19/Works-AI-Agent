// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BotAutomation } from "@/components/settings/bot-automation";
import * as api from "@/lib/api";
import { botTeamsApi, type BotRecord, type LookAroundCfg, type UpkeepCfg } from "@/lib/bot-teams-api";
import * as chatStore from "@/lib/chat-store";
import * as workspace from "@/lib/workspace/store";
import { renderWithApp } from "@/test/render";

const suggestion = { id: "s1", title: "Three sensor files have no summary", detail: "Folder data/", created_at: new Date().toISOString() };
const mount = (look: LookAroundCfg = {}, upkeep: UpkeepCfg = {}, extra: Partial<BotRecord> = {}) => {
  const bot = { id: "b1", name: "Scout", team_id: "t1", archived: false, look_around_cfg: look, upkeep_cfg: upkeep, ...extra } as unknown as BotRecord;
  return renderWithApp(<BotAutomation bot={bot} />, "/settings");
};
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  vi.spyOn(api, "isRemoteBrowser").mockReturnValue(false);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Look around", () => {
  it("Start chat mengisi composer chat Bot itu tanpa mengirim; Dismiss memanggil server", async () => {
    const prefill = vi.spyOn(chatStore, "setChatPrefill");
    const send = vi.spyOn(api, "apiJson").mockResolvedValue({ conversation_id: null });
    const { router } = mount({ enabled: true, suggestions: [suggestion] });
    await screen.findByText(suggestion.title);
    click(`Start chat: ${suggestion.title}`);
    await waitFor(() => expect(prefill).toHaveBeenCalled());
    const tab = workspace.getWorkspaceLayout();
    const active = tab.groups[tab.activeGroupId].tabs.find((item) => item.id === tab.groups[tab.activeGroupId].activeTabId);
    expect(active).toMatchObject({ kind: "bot-chat", botId: "b1" });
    expect(prefill).toHaveBeenCalledWith(`${suggestion.title}\n\n${suggestion.detail}`, { runtimeKey: `draft:${active!.id}`, append: true });
    // Satu-satunya panggilan server: memastikan wawancara pertama, bukan mengirim pesan.
    expect(send.mock.calls.map(([path]) => path)).toEqual(["/api/bots/b1/kickoff/start"]);
    await waitFor(() => expect(router.state.location.pathname).toBe("/chat"));
  });

  it("Start chat pada Bot yang belum pernah mengobrol mengisi composer percakapan setup", async () => {
    const prefill = vi.spyOn(chatStore, "setChatPrefill");
    vi.spyOn(chatStore, "loadConversation").mockResolvedValue(undefined as never);
    vi.spyOn(chatStore, "refreshConversationList").mockResolvedValue(undefined as never);
    vi.spyOn(api, "apiJson").mockResolvedValue({ conversation_id: "c1" });
    mount({ enabled: true, suggestions: [suggestion] });
    await screen.findByText(suggestion.title);
    click(`Start chat: ${suggestion.title}`);
    await waitFor(() => expect(prefill).toHaveBeenCalledWith(`${suggestion.title}\n\n${suggestion.detail}`, { runtimeKey: "c1", append: true }));
    const layout = workspace.getWorkspaceLayout();
    const group = layout.groups[layout.activeGroupId];
    expect(group.tabs.find((item) => item.id === group.activeTabId)).toMatchObject({ kind: "chat", conversationId: "c1", botId: "b1" });
  });

  it("Dismiss, saklar, Weekdays only, dan Look now memakai API yang benar", async () => {
    const dismiss = vi.spyOn(botTeamsApi, "dismissSuggestion").mockResolvedValue({});
    const update = vi.spyOn(botTeamsApi, "updateBot").mockResolvedValue({});
    const look = vi.spyOn(botTeamsApi, "lookNow").mockRejectedValue(new api.ApiError("http", "Agents are paused.", 409, "paused"));
    mount({ enabled: true, suggestions: [suggestion] });
    await screen.findByText(suggestion.title);
    click(`Dismiss: ${suggestion.title}`);
    await waitFor(() => expect(dismiss).toHaveBeenCalledWith("b1", "s1"));
    await waitFor(() => expect((screen.getByRole("switch", { name: "Weekdays only" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("switch", { name: "Weekdays only" }));
    await waitFor(() => expect(update).toHaveBeenCalledWith("b1", { look_around_cfg: { weekdays_only: false } }));
    await waitFor(() => expect((screen.getByRole("button", { name: "Look now" }) as HTMLButtonElement).disabled).toBe(false));
    click("Look now");
    await waitFor(() => expect(look).toHaveBeenCalledWith("b1"));
    expect((await screen.findByRole("alert")).textContent).toContain("Agents are paused.");
  });

  it("mati: keadaan kosong, tanpa kendali jadwal; gagal: Retry dan Open usage", async () => {
    mount();
    expect(await screen.findByText("Look-around is off")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Look now" })).toBeNull();
    cleanup();
    mount({ enabled: true, last_run_at: new Date().toISOString(), last_result: "failed", last_error: "model quota used up" });
    expect(await screen.findByRole("button", { name: "Retry" })).toBeTruthy();
    expect(screen.getByText(/failed: model quota used up/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Open usage" })).toBeTruthy();
  });
});

describe("Memory upkeep", () => {
  it("kedua kartu menyebut model latar dari data", async () => {
    mount({ enabled: true }, {}, { background_model: "some-light-model" });
    expect(await screen.findByText("Read-only. Each look uses your model budget. Runs on the light model, some-light-model.")).toBeTruthy();
    expect(screen.getByText("Merges repeats and archives old lines. Runs on the light model, some-light-model.")).toBeTruthy();
  });

  it("mati otomatis: peringatan dan Turn back on", async () => {
    const update = vi.spyOn(botTeamsApi, "updateBot").mockResolvedValue({});
    mount({}, { enabled: false, consecutive_failures: 10, last_error: "model quota used up", last_result: "failed", last_run_at: new Date().toISOString() });
    expect((await screen.findByRole("alert")).textContent).toContain("Turned off after 10 tidy-ups in a row failed.");
    click("Turn back on");
    await waitFor(() => expect(update).toHaveBeenCalledWith("b1", { upkeep_cfg: { enabled: true } }));
  });

  it("Undo memuat ulang Memory dan History", async () => {
    const undo = vi.spyOn(botTeamsApi, "undoTidy").mockResolvedValue({});
    const { client } = mount({}, { enabled: true, last_run_at: new Date().toISOString(), last_result: "tidied", last_changes: { merged: 2, archived: 1 }, last_version: 4 });
    const invalidate = vi.spyOn(client, "invalidateQueries");
    expect(await screen.findByText("Merged 2 repeated lines")).toBeTruthy();
    expect(screen.getByText("Moved 1 old line to the archive")).toBeTruthy();
    click("Undo this tidy-up");
    await waitFor(() => expect(undo).toHaveBeenCalledWith("b1"));
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["bot-history", "b1"] }));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["bot-detail", "b1"] });
  });

  it("belum pernah dirapikan: kosong dengan Tidy now", async () => {
    const tidy = vi.spyOn(botTeamsApi, "tidyNow").mockResolvedValue({});
    mount();
    expect(await screen.findByText("Not tidied yet")).toBeTruthy();
    click("Tidy now");
    await waitFor(() => expect(tidy).toHaveBeenCalledWith("b1"));
  });
});

describe("Hanya baca", () => {
  it("perangkat remote: tanpa kendali, saran tetap terbaca", async () => {
    vi.spyOn(api, "isRemoteBrowser").mockReturnValue(true);
    mount({ enabled: true, suggestions: [suggestion] }, { enabled: true });
    expect(await screen.findByText(suggestion.title)).toBeTruthy();
    expect(screen.queryAllByRole("switch")).toHaveLength(0);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("Bot diarsipkan: kendali nonaktif", async () => {
    mount({ enabled: true }, {}, { archived: true });
    expect((await screen.findByRole("button", { name: "Look now" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Tidy now" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/This bot is archived/)).toBeTruthy();
  });
});

describe("Items", () => {
  const stale = () => screen.findByRole("combobox", { name: "Stale after" });
  const pick = async (option: string) => {
    fireEvent.keyDown((await stale()), { key: "ArrowDown" });
    fireEvent.click(await screen.findByRole("option", { name: option }));
  };

  it("bawaan 3 days; preset tersimpan sebagai jam", async () => {
    const update = vi.spyOn(botTeamsApi, "updateBot").mockResolvedValue({});
    mount({}, {}, { stale_after_hours: 72 });
    expect((await stale()).textContent).toContain("3 days");
    await pick("7 days");
    await waitFor(() => expect(update).toHaveBeenCalledWith("b1", { stale_after_hours: 168 }));
  });

  it("Custom menyimpan 1 sampai 720 jam dan menolak di luarnya", async () => {
    const update = vi.spyOn(botTeamsApi, "updateBot").mockResolvedValue({});
    mount({}, {}, { stale_after_hours: 72 });
    await pick("Custom…");
    expect(update).not.toHaveBeenCalled();
    const hours = screen.getByRole("textbox", { name: "Hours" });
    for (const bad of ["0", "721", "1.5", "abc"]) {
      fireEvent.change(hours, { target: { value: bad } });
      fireEvent.blur(hours);
      expect(await screen.findByText("Enter a whole number of hours from 1 to 720.")).toBeTruthy();
    }
    expect(update).not.toHaveBeenCalled();
    fireEvent.change(hours, { target: { value: "36" } });
    fireEvent.blur(hours);
    await waitFor(() => expect(update).toHaveBeenCalledWith("b1", { stale_after_hours: 36 }));
  });

  it("nilai di luar preset tampil sebagai Custom", async () => {
    mount({}, {}, { stale_after_hours: 36 });
    expect((await stale()).textContent).toContain("Custom");
    expect((screen.getByRole("textbox", { name: "Hours" }) as HTMLInputElement).value).toBe("36");
  });

  it("Bot diarsipkan: tidak bisa diubah", async () => {
    mount({}, {}, { stale_after_hours: 72, archived: true });
    expect(((await stale()) as HTMLButtonElement).disabled).toBe(true);
  });
});
