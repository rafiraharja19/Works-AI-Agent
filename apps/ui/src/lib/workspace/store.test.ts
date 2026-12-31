import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  MAX_WORKSPACE_PANES,
  applyWorkspacePreset,
  closeOtherWorkspaceTabs,
  collectLeafGroupIds,
  countVisiblePanes,
  createDefaultWorkspaceLayout,
  dragWorkspaceTabToSplit,
  getActiveTab,
  getWorkspaceLayout,
  moveWorkspaceTabToGroup,
  moveWorkspaceTabToSplit,
  openNewChatWorkspaceTab,
  openWorkspaceTab,
  resetWorkspaceProportions,
  resetWorkspaceStore,
  activateWorkspaceGroup,
  closeWorkspaceTab,
  getTeamLayout,
  renameBotWorkspaceTabs,
  resizeWorkspaceSplit,
  resizeWorkspaceSplitDivider,
  splitWorkspaceGroup,
  swapWorkspaceGroups,
  toggleWorkspaceFillGroup,
} from "./index";
import { setCloseGuard } from "./store";

describe("Workspace reactive store wrappers (Fase 33.3)", () => {
  beforeEach(() => {
    resetWorkspaceStore(
      createDefaultWorkspaceLayout({ initialTab: { id: "t1", kind: "chat", title: "First" } }),
    );
  });

  afterEach(() => {
    resetWorkspaceStore(createDefaultWorkspaceLayout());
  });

  it("membungkus seluruh mutasi split, preset, resize, swap, fill, pindah tab, dan reset ke store reaktif", () => {
    let model = applyWorkspacePreset("2x1");
    expect(countVisiblePanes(model)).toBe(2);

    const { tabId } = openNewChatWorkspaceTab({ groupId: "g1" });
    expect(tabId).toBeTruthy();
    expect(getWorkspaceLayout().activeGroupId).toBe("g1");

    model = activateWorkspaceGroup("g0");
    expect(model.activeGroupId).toBe("g0");

    model = openWorkspaceTab({ id: "t-extra", kind: "terminal", shellId: "pwsh" }, { groupId: "g0" });
    model = moveWorkspaceTabToGroup("g0", "t-extra", "g1", 0);
    expect(model.groups.g1?.tabs[0]?.id).toBe("t-extra");

    model = swapWorkspaceGroups("g0", "g1");
    expect(collectLeafGroupIds(model.root)).toEqual(["g1", "g0"]);

    model = toggleWorkspaceFillGroup("g1");
    expect(model.filledGroupId).toBe("g1");
    model = toggleWorkspaceFillGroup("g1");
    expect(model.filledGroupId).toBeNull();

    model = resizeWorkspaceSplit([], [0.3, 0.7]);
    if (model.root.type !== "split") throw new Error("expected split");
    expect(model.root.ratios[0]).toBeCloseTo(0.3, 6);

    model = resizeWorkspaceSplitDivider([], 0, 0.1);
    if (model.root.type !== "split") throw new Error("expected split");
    expect(model.root.ratios[0]).toBeCloseTo(0.4, 6);

    model = resetWorkspaceProportions();
    if (model.root.type !== "split") throw new Error("expected split");
    expect(model.root.ratios).toEqual([0.5, 0.5]);

    // Split hingga batas maks 4 pane lewat splitWorkspaceGroup & dragWorkspaceTabToSplit
    model = splitWorkspaceGroup("g0", "vertical", { activateNewGroup: true });
    expect(countVisiblePanes(model)).toBe(3);

    model = openWorkspaceTab({ id: "t-split", kind: "browser", url: "https://example.com" }, { groupId: "g0" });
    model = dragWorkspaceTabToSplit("g0", "t-split", "g0", "bottom");
    expect(countVisiblePanes(model)).toBe(MAX_WORKSPACE_PANES);
    expect(getActiveTab(model)?.id).toBe("t-split");

    // Split ke-5 ditolak (no-op)
    const beforeFifth = getWorkspaceLayout();
    const afterFifth = splitWorkspaceGroup("g0", "horizontal");
    expect(afterFifth).toBe(beforeFifth);

    // moveWorkspaceTabToSplit dari 1-tab dan closeOtherWorkspaceTabs
    resetWorkspaceStore(createDefaultWorkspaceLayout({ initialTab: { id: "t1", kind: "chat", title: "One" } }));
    model = moveWorkspaceTabToSplit("g0", "t1", "right");
    expect(countVisiblePanes(model)).toBe(2);
    expect(model.groups.g1?.tabs[0]?.id).toBe("t1");
    model = openWorkspaceTab({ id: "t2", kind: "terminal", shellId: "pwsh" }, { groupId: "g1" });
    model = openWorkspaceTab({ id: "t3", kind: "browser", url: "https://example.com" }, { groupId: "g1" });
    model = closeOtherWorkspaceTabs("g1", "t2");
    expect(model.groups.g1?.tabs.map((t) => t.id)).toEqual(["t2"]);
  });
});

describe("menutup tab terakhir sebuah panel", () => {
  beforeEach(() => {
    resetWorkspaceStore(createDefaultWorkspaceLayout({ initialTab: { id: "t1", kind: "chat", title: "One" } }));
    splitWorkspaceGroup("g0", "horizontal");
    openWorkspaceTab({ id: "t2", kind: "browser", url: "https://example.com" }, { groupId: "g1" });
    for (const tab of getWorkspaceLayout().groups.g1!.tabs.filter((t) => t.id !== "t2")) closeWorkspaceTab("g1", tab.id);
  });
  afterEach(() => setCloseGuard(() => false));

  it("ikut menutup panelnya; panel terakhir tetap ada", () => {
    let model = closeWorkspaceTab("g1", "t2");
    expect(countVisiblePanes(model)).toBe(1);
    expect(model.groups.g1).toBeUndefined();
    expect(model.preset).toBe("custom");
    model = closeWorkspaceTab("g0", "t1");
    expect(countVisiblePanes(model)).toBe(1);
    expect(model.groups.g0?.tabs).toEqual([]);
  });

  it("panel aktif lain tetap aktif", () => {
    activateWorkspaceGroup("g1");
    expect(closeWorkspaceTab("g0", "t1").activeGroupId).toBe("g1");
  });

  it("batal pada penjaga tidak mengubah tab maupun panel", () => {
    setCloseGuard(() => true);
    const before = getWorkspaceLayout();
    expect(closeWorkspaceTab("g1", "t2")).toBe(before);
  });
});

describe("ganti nama Bot", () => {
  it("memperbarui judul otomatis tab Bot itu di semua Team, bukan judul lain", () => {
    resetWorkspaceStore(createDefaultWorkspaceLayout({ initialTab: { id: "t1", kind: "bot-chat", botId: "b1", title: "Scout" } }));
    openWorkspaceTab({ id: "t2", kind: "bot-settings", botId: "b1", title: "Scout settings" });
    openWorkspaceTab({ id: "t3", kind: "chat", botId: "b1", title: "Plan" });
    openWorkspaceTab({ id: "t4", kind: "bot-chat", botId: "b1", title: "Scout chat" }, { teamId: "other" });
    renameBotWorkspaceTabs("b1", "Scout", "Ranger");
    const titles = (teamId: string) => Object.values(getTeamLayout(teamId).groups).flatMap((g) => g.tabs.map((t) => t.title));
    expect(titles("umum")).toEqual(expect.arrayContaining(["Ranger", "Ranger settings", "Plan"]));
    expect(titles("other")).toContain("Ranger chat");
  });
});

