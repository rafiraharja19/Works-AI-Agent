import { describe, expect, it } from "vitest";
import {
  MAX_WORKSPACE_PANES,
  MIN_SPLIT_RATIO_HORIZONTAL,
  MIN_SPLIT_RATIO_VERTICAL,
  WORKSPACE_BUILT_IN_PRESETS,
  WORKSPACE_TAB_COLORS,
  WORKSPACE_TAB_KINDS,
  activateGroup,
  activateTab,
  applyPreset,
  closeGroup,
  closeOtherTabs,
  closeTab,
  collectLeafGroupIds,
  countVisiblePanes,
  createDefaultWorkspaceLayout,
  cycleTabMru,
  dragTabToSplit,
  getActiveTab,
  getWorkspaceLayout,
  moveTabToGroup,
  moveTabToNewSplit,
  openOrFocusTab,
  openTab,
  renameTab,
  reorderTab,
  resetProportions,
  resetWorkspaceStore,
  resizeSplit,
  resizeSplitDivider,
  setTabColor,
  setTabStatus,
  setWorkspaceTabColor,
  splitGroup,
  swapGroups,
  toggleFillGroup,
  togglePinTab,
  togglePinWorkspaceTab,
  wakeDormantTab,
} from "./index";

describe("WorkspaceLayoutModel murni (Fase 33.1)", () => {
  it("membuat layout bawaan tunggal '1' dengan g0 dan 1 tab awal", () => {
    const m = createDefaultWorkspaceLayout();
    expect(m.version).toBe(1);
    expect(m.preset).toBe("1");
    expect(m.activeGroupId).toBe("g0");
    expect(m.filledGroupId).toBeNull();
    expect(m.root).toEqual({ type: "leaf", groupId: "g0" });
    expect(m.groups.g0?.tabs).toHaveLength(1);
    expect(m.groups.g0?.activeTabId).toBe("tab-1");
    expect(m.groups.g0?.recentTabIds).toEqual(["tab-1"]);

    const withHome = createDefaultWorkspaceLayout({
      initialTab: { kind: "bot-chat", botId: "b1", title: "Home", isPinnedHome: true },
    });
    const homeTab = getActiveTab(withHome);
    expect(homeTab?.isPinnedHome).toBe(true);
    expect(homeTab?.isPinned).toBe(true);
  });

  it("mendukung pembukaan seluruh 7 jenis tab secara immutable", () => {
    let m = createDefaultWorkspaceLayout();
    const before = m;
    for (const kind of WORKSPACE_TAB_KINDS) {
      m = openTab(m, { kind, shellId: kind === "terminal" ? "pwsh" : undefined });
    }
    expect(before.groups.g0?.tabs).toHaveLength(1);
    expect(m.groups.g0?.tabs).toHaveLength(1 + WORKSPACE_TAB_KINDS.length);
  });

  it("openOrFocusTab melakukan dedupe target yang sama dan openParallel auto-split 2x1 (O-4)", () => {
    let m = createDefaultWorkspaceLayout({
      initialTab: { id: "t1", kind: "chat", conversationId: "conv-1", title: "Main" },
    });
    m = openOrFocusTab(m, { kind: "chat", conversationId: "conv-2", title: "Second" });
    m = openOrFocusTab(m, { kind: "file-preview", filePath: "apps/ui/src/app.tsx" });
    m = openOrFocusTab(m, { kind: "browser", url: "https://example.com" });
    expect(m.groups.g0?.tabs).toHaveLength(4);

    // Fokus kembali ke conv-1 tanpa duplikasi
    m = openOrFocusTab(m, { kind: "chat", conversationId: "conv-1", title: "Main" });
    expect(m.groups.g0?.tabs).toHaveLength(4);
    expect(m.groups.g0?.activeTabId).toBe("t1");
    expect(m.groups.g0?.recentTabIds.at(-1)).toBe("t1");

    // Tab terminal & works://new-tab tetap membuka tab baru (tidak di-dedupe)
    m = openOrFocusTab(m, { kind: "terminal", shellId: "pwsh" });
    m = openOrFocusTab(m, { kind: "terminal", shellId: "pwsh" });
    expect(m.groups.g0?.tabs).toHaveLength(6);

    // openParallel saat 1 pane otomatis split 2x1 dan membuka di pane kedua (g1)
    m = openOrFocusTab(
      m,
      { kind: "bot-settings", botId: "bot-1", title: "Bot Settings" },
      { openParallel: true },
    );
    expect(m.preset).toBe("2x1");
    expect(countVisiblePanes(m)).toBe(2);
    expect(m.activeGroupId).toBe("g1");
    expect(m.groups.g1?.tabs).toHaveLength(1);
    expect(m.groups.g1?.tabs[0]?.kind).toBe("bot-settings");

    // Memanggil ulang openOrFocusTab untuk bot-settings yang sudah ada di g1 hanya memfokuskannya
    m = activateGroup(m, "g0");
    expect(m.activeGroupId).toBe("g0");
    m = openOrFocusTab(m, { kind: "bot-settings", botId: "bot-1" });
    expect(m.activeGroupId).toBe("g1");
    expect(m.groups.g1?.tabs).toHaveLength(1);
  });

  it("activateTab membersihkan status unread dan memperbarui urutan MRU", () => {
    let m = createDefaultWorkspaceLayout({ initialTab: { id: "t1", kind: "chat" } });
    m = openTab(m, { id: "t2", kind: "chat", status: "unread" }, { activate: false });
    m = openTab(m, { id: "t3", kind: "chat" });
    expect(m.groups.g0?.activeTabId).toBe("t3");

    m = activateTab(m, "g0", "t2");
    expect(m.groups.g0?.activeTabId).toBe("t2");
    expect(m.groups.g0?.tabs.find((t) => t.id === "t2")?.status).toBe("idle");
    expect(m.groups.g0?.recentTabIds).toEqual(["t1", "t3", "t2"]);
  });

  it("closeTab & closeOtherTabs melindungi isPinnedHome dan isPinned serta fallback fokus via MRU", () => {
    let m = createDefaultWorkspaceLayout({
      initialTab: { id: "home", kind: "bot-chat", botId: "b1", isPinnedHome: true, title: "Home" },
    });
    m = openTab(m, { id: "pinned", kind: "chat", isPinned: true, title: "Pinned" });
    m = openTab(m, { id: "a", kind: "chat", title: "A" });
    m = openTab(m, { id: "b", kind: "chat", title: "B" });
    m = openTab(m, { id: "c", kind: "chat", title: "C" });

    // Aktifkan A lalu C sehingga MRU sebelum C adalah A (bukan B yang bersebelahan indeks!)
    m = activateTab(m, "g0", "a");
    m = activateTab(m, "g0", "c");

    // Tutup C -> fokus jatuh ke A (MRU terakhir), bukan B
    m = closeTab(m, "g0", "c");
    expect(m.groups.g0?.activeTabId).toBe("a");

    // isPinnedHome tidak dapat ditutup meski force: true
    expect(closeTab(m, "g0", "home", { force: true })).toBe(m);
    // isPinned ditolak tanpa force, berhasil dengan force: true
    expect(closeTab(m, "g0", "pinned")).toBe(m);
    const forced = closeTab(m, "g0", "pinned", { force: true });
    expect(forced.groups.g0?.tabs.some((t) => t.id === "pinned")).toBe(false);

    // closeOtherTabs menyisakan target + isPinnedHome + isPinned
    const afterCloseOthers = closeOtherTabs(m, "g0", "a");
    expect(afterCloseOthers.groups.g0?.tabs.map((t) => t.id)).toEqual(["home", "pinned", "a"]);
    expect(afterCloseOthers.groups.g0?.activeTabId).toBe("a");
  });

  it("reorderTab dan moveTabToGroup menjaga isPinnedHome tetap di posisi terawal dan menyinkronkan MRU", () => {
    let m = createDefaultWorkspaceLayout({
      initialTab: { id: "home", kind: "bot-chat", botId: "b1", isPinnedHome: true },
    });
    m = openTab(m, { id: "t1", kind: "chat" });
    m = openTab(m, { id: "t2", kind: "chat" });

    // Mencoba memindahkan t2 ke indeks 0 tetap berhenti sesudah home
    m = reorderTab(m, "g0", "t2", 0);
    expect(m.groups.g0?.tabs.map((t) => t.id)).toEqual(["home", "t2", "t1"]);

    // Split ke g1 dan pindahkan t2 ke g1
    m = applyPreset(m, "2x1");
    m = openTab(m, { id: "g1-home", kind: "bot-chat", botId: "b2", isPinnedHome: true }, { groupId: "g1" });
    m = moveTabToGroup(m, "g0", "t2", "g1", 0);

    expect(m.groups.g0?.tabs.map((t) => t.id)).toEqual(["home", "t1"]);
    expect(m.groups.g0?.recentTabIds).not.toContain("t2");
    expect(m.groups.g1?.tabs.map((t) => t.id)).toEqual(["g1-home", "t2"]);
    expect(m.groups.g1?.activeTabId).toBe("t2");
    expect(m.groups.g1?.recentTabIds.at(-1)).toBe("t2");
    expect(m.activeGroupId).toBe("g1");
  });

  it("cycleTabMru berputar penuh mengikuti urutan MRU untuk next dan prev", () => {
    let m = createDefaultWorkspaceLayout({ initialTab: { id: "t1", kind: "chat" } });
    m = openTab(m, { id: "t2", kind: "chat" });
    m = openTab(m, { id: "t3", kind: "chat" });
    // Urutan aktivasi: t1 -> t2 -> t3 (recentTabIds = [t1, t2, t3])
    expect(m.groups.g0?.activeTabId).toBe("t3");

    m = cycleTabMru(m, "next");
    expect(m.groups.g0?.activeTabId).toBe("t2");
    m = cycleTabMru(m, "next");
    expect(m.groups.g0?.activeTabId).toBe("t1");
    m = cycleTabMru(m, "next");
    expect(m.groups.g0?.activeTabId).toBe("t3");

    m = cycleTabMru(m, "prev");
    expect(m.groups.g0?.activeTabId).toBe("t1");
    m = cycleTabMru(m, "prev");
    expect(m.groups.g0?.activeTabId).toBe("t2");
  });

  it("mengubah metadata tab: renameTab, setTabColor, togglePinTab, setTabStatus, wakeDormantTab", () => {
    let m = createDefaultWorkspaceLayout({
      initialTab: { id: "home", kind: "bot-chat", botId: "b1", isPinnedHome: true },
    });
    m = openTab(m, { id: "term", kind: "terminal", shellId: "pwsh", dormant: true });

    // Tidak bisa unpin isPinnedHome
    expect(togglePinTab(m, "g0", "home")).toBe(m);

    m = togglePinTab(m, "g0", "term");
    expect(m.groups.g0?.tabs.find((t) => t.id === "term")?.isPinned).toBe(true);

    m = renameTab(m, "g0", "term", "  Build Runner  ");
    expect(m.groups.g0?.tabs.find((t) => t.id === "term")?.customTitle).toBe("Build Runner");
    m = renameTab(m, "g0", "term", "   ");
    expect(m.groups.g0?.tabs.find((t) => t.id === "term")?.customTitle).toBeUndefined();

    for (const color of WORKSPACE_TAB_COLORS) {
      m = setTabColor(m, "g0", "term", color);
      expect(m.groups.g0?.tabs.find((t) => t.id === "term")?.color).toBe(color);
    }

    m = setTabStatus(m, "g0", "term", "working");
    expect(m.groups.g0?.tabs.find((t) => t.id === "term")?.status).toBe("working");

    m = wakeDormantTab(m, "g0", "term", { status: "running", activate: true });
    const termTab = m.groups.g0?.tabs.find((t) => t.id === "term");
    expect(termTab?.dormant).toBe(false);
    expect(termTab?.status).toBe("running");
  });

  it("splitGroup & dragTabToSplit mematuhi batas keras 4 pane (O-4)", () => {
    let m = createDefaultWorkspaceLayout({ initialTab: { id: "t1", kind: "chat" } });
    m = openTab(m, { id: "t2", kind: "chat" });
    m = dragTabToSplit(m, "g0", "t2", "g0", "right");
    expect(countVisiblePanes(m)).toBe(2);
    expect(m.groups.g1?.tabs.map((t) => t.id)).toEqual(["t2"]);

    // Tab tunggal di g1 tidak bisa drag-to-split ke dirinya sendiri
    expect(dragTabToSplit(m, "g1", "t2", "g1", "bottom")).toBe(m);

    m = splitGroup(m, "g1", "vertical");
    m = splitGroup(m, "g0", "vertical");
    expect(countVisiblePanes(m)).toBe(MAX_WORKSPACE_PANES);

    // Mencoba split ke-5 ditolak (no-op aman)
    expect(splitGroup(m, "g0", "horizontal")).toBe(m);
    m = openTab(m, { id: "t5", kind: "chat" }, { groupId: "g0" });
    expect(dragTabToSplit(m, "g0", "t5", "g0", "left")).toBe(m);
  });

  it("resizeSplit & resizeSplitDivider clamp rasio minimum (0.14 H / 0.18 V) dan menormalisasi jumlah = 1", () => {
    let m = applyPreset(createDefaultWorkspaceLayout(), "2x1");
    m = resizeSplit(m, [], [0.02, 0.98]);
    if (m.root.type !== "split") throw new Error("expected split");
    expect(m.root.ratios[0]).toBeCloseTo(MIN_SPLIT_RATIO_HORIZONTAL, 6);
    expect(m.root.ratios[1]).toBeCloseTo(1 - MIN_SPLIT_RATIO_HORIZONTAL, 6);
    expect(m.root.ratios.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);

    let v = applyPreset(createDefaultWorkspaceLayout(), "1x2");
    v = resizeSplitDivider(v, [], 0, -0.45);
    if (v.root.type !== "split") throw new Error("expected split");
    expect(v.root.ratios[0]).toBeCloseTo(MIN_SPLIT_RATIO_VERTICAL, 6);
    expect(v.root.ratios[1]).toBeCloseTo(1 - MIN_SPLIT_RATIO_VERTICAL, 6);
    expect(v.root.ratios.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
  });

  it("swapGroups, toggleFillGroup, resetProportions, dan semua 6 preset menjaga tab tersembunyi tetap utuh", () => {
    let m = applyPreset(createDefaultWorkspaceLayout({ initialTab: { id: "t0", kind: "chat" } }), "2x2");
    expect(countVisiblePanes(m)).toBe(4);
    m = openTab(m, { id: "t2", kind: "terminal", shellId: "git-bash" }, { groupId: "g2" });
    m = openTab(m, { id: "t3", kind: "browser", url: "https://example.com" }, { groupId: "g3" });

    // Swap g0 dan g3
    m = swapGroups(m, "g0", "g3");
    expect(collectLeafGroupIds(m.root)).toEqual(["g3", "g1", "g2", "g0"]);

    // Fill g2 lalu keluar Fill
    m = toggleFillGroup(m, "g2");
    expect(m.filledGroupId).toBe("g2");
    m = toggleFillGroup(m, "g2");
    expect(m.filledGroupId).toBeNull();

    // Kecilkan preset ke "1": tab di g1, g2, g3 tetap utuh di model.groups
    m = applyPreset(m, "1");
    expect(countVisiblePanes(m)).toBe(1);
    expect(m.groups.g2?.tabs.map((t) => t.id)).toEqual(["t2"]);
    expect(m.groups.g0?.tabs.map((t) => t.id)).toEqual(["t0"]);

    // Uji semua 6 preset dan pastikan tab g2 & g3 pulih kembali saat 4 pane
    for (const preset of WORKSPACE_BUILT_IN_PRESETS) {
      m = applyPreset(m, preset);
      expect(m.preset).toBe(preset);
    }
    expect(countVisiblePanes(m)).toBe(4);
    expect(m.groups.g2?.tabs.map((t) => t.id)).toEqual(["t2"]);
    expect(m.groups.g0?.tabs.map((t) => t.id)).toEqual(["t0"]);

    // Resize lalu resetProportions mengembalikan rasio sama rata
    m = resizeSplit(m, [], [0.15, 0.2, 0.3, 0.35]);
    m = resetProportions(m);
    if (m.root.type !== "split") throw new Error("expected split");
    expect(m.root.ratios).toEqual([0.25, 0.25, 0.25, 0.25]);
  });

  it("openTab dengan openParallel mereset filledGroupId dan menjaga g0 non-kosong saat 1 pane 1 tab (33.3)", () => {
    // 1 pane dengan 1 tab: openParallel pada tab yang sama tidak mengosongkan g0
    const single = createDefaultWorkspaceLayout({
      initialTab: { id: "t1", kind: "chat", conversationId: "conv-1", title: "Main" },
    });
    const sameTab = openOrFocusTab(single, { kind: "chat", conversationId: "conv-1" }, { openParallel: true });
    expect(sameTab.groups.g0?.tabs).toHaveLength(1);
    expect(sameTab.filledGroupId).toBeNull();

    // Multi-pane dalam mode Fill: openParallel pada tab yang sudah terbuka di g1 (sementara g0 di-Fill) mereset filledGroupId
    let filled = applyPreset(single, "2x1");
    filled = openTab(filled, { id: "t2", kind: "chat", conversationId: "conv-2", title: "Second" }, { groupId: "g1" });
    filled = toggleFillGroup(filled, "g0");
    expect(filled.filledGroupId).toBe("g0");

    const focusedInParallel = openOrFocusTab(
      filled,
      { kind: "chat", conversationId: "conv-2" },
      { openParallel: true },
    );
    expect(focusedInParallel.filledGroupId).toBeNull();
    expect(focusedInParallel.activeGroupId).toBe("g1");
    expect(focusedInParallel.groups.g1?.activeTabId).toBe("t2");

    // Multi-pane dalam mode Fill: openParallel pada tab yang ada di g0 sementara g0 di-Fill memindahkannya ke g1 dan mereset filledGroupId
    let filledWithTwoInG0 = applyPreset(
      openTab(single, { id: "t-other", kind: "chat", conversationId: "conv-other", title: "Other" }),
      "2x1",
    );
    filledWithTwoInG0 = toggleFillGroup(filledWithTwoInG0, "g0");
    const movedParallel = openOrFocusTab(
      filledWithTwoInG0,
      { kind: "chat", conversationId: "conv-1" },
      { openParallel: true },
    );
    expect(movedParallel.filledGroupId).toBeNull();
    expect(movedParallel.activeGroupId).toBe("g1");
    expect(movedParallel.groups.g1?.tabs.some((t) => t.conversationId === "conv-1")).toBe(true);
  });

  it("moveTabToNewSplit membelah 1-tab dan multi-tab ke 4 arah, menolak PinnedHome, dan menegakkan batas 4 pane", () => {
    const single = createDefaultWorkspaceLayout({
      initialTab: { id: "t-sole", kind: "chat", title: "Sole" },
    });
    const splitRight = moveTabToNewSplit(single, "g0", "t-sole", "right");
    expect(countVisiblePanes(splitRight)).toBe(2);
    expect(collectLeafGroupIds(splitRight.root)).toEqual(["g0", "g1"]);
    expect(splitRight.groups.g0?.tabs).toEqual([]);
    expect(splitRight.groups.g1?.tabs.map((t) => t.id)).toEqual(["t-sole"]);
    expect(splitRight.activeGroupId).toBe("g1");

    const splitLeft = moveTabToNewSplit(single, "g0", "t-sole", "left");
    expect(collectLeafGroupIds(splitLeft.root)).toEqual(["g1", "g0"]);
    const splitTop = moveTabToNewSplit(single, "g0", "t-sole", "top");
    expect(splitTop.root.type === "split" && splitTop.root.direction === "vertical").toBe(true);
    expect(collectLeafGroupIds(splitTop.root)).toEqual(["g1", "g0"]);
    const splitBottom = moveTabToNewSplit(single, "g0", "t-sole", "bottom");
    expect(splitBottom.root.type === "split" && splitBottom.root.direction === "vertical").toBe(true);
    expect(collectLeafGroupIds(splitBottom.root)).toEqual(["g0", "g1"]);

    let multi = createDefaultWorkspaceLayout({
      initialTab: { id: "home", kind: "bot-chat", title: "Home", isPinnedHome: true },
    });
    multi = openTab(multi, { id: "t-a", kind: "chat", title: "Chat A" });
    expect(moveTabToNewSplit(multi, "g0", "home", "right")).toBe(multi);

    let m = moveTabToNewSplit(multi, "g0", "t-a", "right");
    m = openTab(m, { id: "t-b", kind: "terminal", shellId: "pwsh" }, { groupId: "g1" });
    m = moveTabToNewSplit(m, "g1", "t-b", "bottom");
    m = openTab(m, { id: "t-c", kind: "browser", url: "https://example.com" }, { groupId: "g2" });
    m = moveTabToNewSplit(m, "g2", "t-c", "left");
    expect(countVisiblePanes(m)).toBe(MAX_WORKSPACE_PANES);
    expect(moveTabToNewSplit(m, "g3", "t-c", "right")).toBe(m);
  });

  it("store wrapper setWorkspaceTabColor dan togglePinWorkspaceTab memperbarui state & menjaga isPinnedHome", () => {
    let initial = createDefaultWorkspaceLayout({
      initialTab: { id: "home", kind: "bot-chat", title: "Home", isPinnedHome: true },
    });
    initial = openTab(initial, { id: "t-work", kind: "chat", title: "Work thread" });
    resetWorkspaceStore(initial);

    setWorkspaceTabColor("g0", "t-work", "purple");
    expect(getWorkspaceLayout().groups.g0?.tabs.find((t) => t.id === "t-work")?.color).toBe("purple");

    setWorkspaceTabColor("g0", "t-work", null);
    expect(getWorkspaceLayout().groups.g0?.tabs.find((t) => t.id === "t-work")?.color).toBeNull();

    togglePinWorkspaceTab("g0", "t-work");
    expect(getWorkspaceLayout().groups.g0?.tabs.find((t) => t.id === "t-work")?.isPinned).toBe(true);

    togglePinWorkspaceTab("g0", "t-work");
    expect(getWorkspaceLayout().groups.g0?.tabs.find((t) => t.id === "t-work")?.isPinned).toBe(false);

    // isPinnedHome tidak boleh ter-unpin oleh togglePinWorkspaceTab
    togglePinWorkspaceTab("g0", "home");
    expect(getWorkspaceLayout().groups.g0?.tabs.find((t) => t.id === "home")?.isPinned).toBe(true);
  });
});

describe("closeGroup (Fase 34.17d)", () => {
  const build = () => {
    let m = createDefaultWorkspaceLayout();
    m = splitGroup(m, "g0", "horizontal", { newGroupId: "g1", initialTab: { kind: "chat", title: "B", conversationId: "cb" } });
    m = splitGroup(m, "g1", "horizontal", { newGroupId: "g2", initialTab: { kind: "chat", title: "C", conversationId: "cc" } });
    return m;
  };

  it("memindahkan semua tab ke pane pertama dan merapatkan layout", () => {
    const m = closeGroup(build(), "g1");
    expect(collectLeafGroupIds(m.root)).toEqual(["g0", "g2"]);
    expect(m.groups.g1).toBeUndefined();
    expect(m.groups.g0!.tabs.some((t) => t.conversationId === "cb")).toBe(true);
    expect(m.activeGroupId).toBe("g0");
  });

  it("menutup pane pertama memindahkan tab ke pane pertama yang tersisa", () => {
    const m = closeGroup(build(), "g0");
    expect(collectLeafGroupIds(m.root)).toEqual(["g1", "g2"]);
    expect(m.groups.g1!.tabs.length).toBeGreaterThan(1);
  });

  it("pane tunggal tidak bisa ditutup", () => {
    const single = createDefaultWorkspaceLayout();
    expect(closeGroup(single, "g0")).toBe(single);
  });
});
