// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";

import {
  ACTIVE_TEAM_STORAGE_KEY,
  botLayoutKey,
  collectAllLiveTabs,
  focusTab,
  getActiveTeamId,
  getTeamLayout,
  getWorkspaceLayout,
  openWorkspaceTab,
  pruneWorkspaceMissingTargets,
  reloadWorkspaceLayoutFromStorage,
  renameBotWorkspaceTabs,
  teamIdOfLayout,
  workspaceLayoutStorageKey,
} from "./index";

const BOT = botLayoutKey("b1");
const tabsOf = (key: string) => Object.values(getTeamLayout(key).groups).flatMap((group) => group.tabs);

describe("Susunan tab milik Bot (38.13a)", () => {
  beforeEach(() => {
    localStorage.clear();
    reloadWorkspaceLayoutFromStorage();
  });

  it("disimpan di kunci sendiri dan data Team lama tidak berubah", () => {
    openWorkspaceTab({ id: "t-team", kind: "chat", title: "Team chat" });
    const before = localStorage.getItem(workspaceLayoutStorageKey("umum"));

    openWorkspaceTab({ id: "t-bot", kind: "chat", title: "Scout", botId: "b1" }, { teamId: BOT });
    reloadWorkspaceLayoutFromStorage();

    expect(BOT).toBe("bot:b1");
    expect(tabsOf(BOT).some((tab) => tab.id === "t-bot")).toBe(true);
    expect(localStorage.getItem(workspaceLayoutStorageKey("umum"))).toBe(before);
    expect(getActiveTeamId()).toBe("umum");
  });

  it("terminal di susunan Bot yang tidak tampil terhitung hidup", () => {
    openWorkspaceTab({ id: "term-bot", kind: "terminal", shellId: "pwsh", dormant: false }, { teamId: BOT });

    expect(getActiveTeamId()).toBe("umum");
    expect(collectAllLiveTabs().map((tab) => tab.id)).toContain("term-bot");
  });

  it("focusTab menampilkan susunan pemilik tab tanpa menulis kunci Bot ke activeTeamId (versi 1.13.2)", () => {
    openWorkspaceTab({ id: "t-bot", kind: "chat", title: "Scout", botId: "b1" }, { teamId: BOT });
    openWorkspaceTab({ id: "t-other", kind: "chat", title: "Other" }, { teamId: BOT });

    expect(focusTab("t-bot", "umum")).toBe(true);

    expect(getActiveTeamId()).toBe(BOT);
    expect(getWorkspaceLayout().groups.g0?.activeTabId).toBe("t-bot");
    expect(localStorage.getItem(ACTIVE_TEAM_STORAGE_KEY)).not.toBe(BOT);
  });

  it("focusTab memuat susunan cadangan, mendahulukannya, dan tetap menampilkannya bila tab hilang", () => {
    openWorkspaceTab({ id: "t-video", kind: "chat", title: "Video" }, { teamId: "video" });
    openWorkspaceTab({ id: "t-video-2", kind: "chat", title: "Video 2" }, { teamId: "video" });
    reloadWorkspaceLayoutFromStorage();

    expect(focusTab("t-video", "video")).toBe(true);
    expect(getActiveTeamId()).toBe("video");
    expect(getWorkspaceLayout().groups.g0?.activeTabId).toBe("t-video");

    // "tab-1" ada di setiap susunan bawaan: yang dipilih susunan cadangan.
    expect(focusTab("tab-1", "umum")).toBe(true);
    expect(getActiveTeamId()).toBe("umum");

    expect(focusTab("tidak-ada", "video")).toBe(false);
    expect(getActiveTeamId()).toBe("video");
  });

  it("susunan Bot yang dimuat belakangan dibersihkan dari percakapan terhapus", () => {
    openWorkspaceTab({ id: "t-gone", kind: "chat", conversationId: "c-gone", title: "Gone", botId: "b1" }, { teamId: BOT });
    openWorkspaceTab({ id: "t-kept", kind: "chat", conversationId: "c-kept", title: "Kept", botId: "b1" }, { teamId: BOT });
    reloadWorkspaceLayoutFromStorage();

    pruneWorkspaceMissingTargets({ conversationIds: ["c-kept"] });
    pruneWorkspaceMissingTargets({ sideChatIds: [] });

    const ids = tabsOf(BOT).map((tab) => tab.id);
    expect(ids).toContain("t-kept");
    expect(ids).not.toContain("t-gone");
  });

  it("susunan Bot yang sudah termuat ikut dibersihkan", () => {
    openWorkspaceTab({ id: "t-gone", kind: "chat", conversationId: "c-gone", title: "Gone", botId: "b1" }, { teamId: BOT });

    pruneWorkspaceMissingTargets({ conversationIds: [] });

    expect(tabsOf(BOT).map((tab) => tab.id)).not.toContain("t-gone");
  });

  it("renameBotWorkspaceTabs menjangkau susunan Bot yang belum dimuat, tanpa membuat susunan baru", () => {
    openWorkspaceTab({ id: "t-bot", kind: "bot-chat", botId: "b1", title: "Scout chat" }, { teamId: BOT });
    reloadWorkspaceLayoutFromStorage();

    renameBotWorkspaceTabs("b1", "Scout", "Ranger");
    renameBotWorkspaceTabs("b2", "Nova", "Vega");

    expect(tabsOf(BOT).find((tab) => tab.id === "t-bot")?.title).toBe("Ranger chat");
    expect(localStorage.getItem(workspaceLayoutStorageKey(botLayoutKey("b2")))).toBeNull();
  });

  it("teamIdOfLayout memetakan kunci Bot ke Team pemiliknya", () => {
    const teams = [{ id: "video", bots: [{ id: "b1" }] }];

    expect(teamIdOfLayout("video", teams)).toBe("video");
    expect(teamIdOfLayout(BOT, teams)).toBe("video");
    expect(teamIdOfLayout(botLayoutKey("hilang"), teams)).toBe("umum");
  });
});
