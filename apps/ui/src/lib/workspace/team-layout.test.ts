// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { FakeTerm } = vi.hoisted(() => {
  class FakeTerm {
    cols = 80;
    rows = 24;
    options: Record<string, unknown> = {};
    element: HTMLElement | null = null;
    disposed = false;
    loadAddon() {}
    open(host: HTMLElement) {
      this.element = document.createElement("div");
      host.appendChild(this.element);
    }
    onData() {}
    onResize() {}
    attachCustomKeyEventHandler() {}
    write(_data: string, cb?: () => void) {
      cb?.();
    }
    reset() {}
    focus() {}
    paste() {}
    getSelection() {
      return "";
    }
    dispose() {
      this.disposed = true;
    }
  }
  return { FakeTerm };
});

vi.mock("@xterm/xterm", () => ({ Terminal: FakeTerm }));
vi.mock("@xterm/addon-fit", () => ({ FitAddon: class { fit() {} } }));

import {
  isBrowserOpened,
  markBrowserOpened,
  unmarkBrowserOpened,
  wireBrowser,
} from "@/lib/browser/session";
import {
  createTerminalSession,
  getTerminalSession,
  startTerminalPty,
  stopTerminalSession,
} from "@/lib/terminal/session";
import {
  ACTIVE_TEAM_STORAGE_KEY,
  DEFAULT_TEAM_ID,
  SAFE_NEW_TAB_URL,
  WORKSPACE_LAYOUT_STORAGE_KEY,
  applyPreset,
  applyWorkspacePreset,
  closeWorkspaceTab,
  collectAllLiveTabs,
  countVisiblePanes,
  createDefaultWorkspaceLayout,
  getActiveTeamId,
  getTeamLayout,
  getWorkspaceLayout,
  loadActiveTeamId,
  loadWorkspaceLayout,
  nextTabId,
  openNewChatWorkspaceTab,
  openTab,
  openWorkspaceTab,
  reloadWorkspaceLayoutFromStorage,
  resetWorkspaceStore,
  serializeWorkspaceLayout,
  setActiveTeamId,
  setWorkspaceTabDormant,
  switchTeam,
  updateWorkspaceTabMeta,
  workspaceLayoutStorageKey,
  type StorageLike,
} from "./index";

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike & { store: Map<string, string> } {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    store,
    getItem(key) {
      return store.get(key) ?? null;
    },
    setItem(key, value) {
      store.set(key, value);
    },
  };
}

describe("Layout per Team & ketahanan sesi latar (Fase 35.4b)", () => {
  const createdTerminals: string[] = [];
  const openedBrowsers: string[] = [];

  beforeEach(() => {
    localStorage.clear();
    createdTerminals.length = 0;
    openedBrowsers.length = 0;
    reloadWorkspaceLayoutFromStorage();
  });

  afterEach(() => {
    for (const id of createdTerminals) stopTerminalSession(id);
    for (const id of openedBrowsers) unmarkBrowserOpened(id);
    delete window.works;
    localStorage.clear();
    resetWorkspaceStore(createDefaultWorkspaceLayout());
  });

  it("migrasi satu kali menyalin kunci lama ke works.workspaceLayout.v1:umum dan membiarkan kunci lama utuh", () => {
    let legacyModel = applyPreset(
      createDefaultWorkspaceLayout({ initialTab: { id: "c-legacy", kind: "chat", title: "Legacy chat" } }),
      "2x1",
    );
    legacyModel = openTab(
      legacyModel,
      { id: "term-legacy", kind: "terminal", shellId: "pwsh", status: "running", dormant: false },
      { groupId: "g1" },
    );
    legacyModel = openTab(
      legacyModel,
      { id: "web-legacy", kind: "browser", url: "javascript:alert(1)", status: "working", dormant: false },
      { groupId: "g1" },
    );
    const legacyJson = serializeWorkspaceLayout(legacyModel);
    const storage = createMemoryStorage({ [WORKSPACE_LAYOUT_STORAGE_KEY]: legacyJson });

    const loadedUmum = loadWorkspaceLayout(storage, DEFAULT_TEAM_ID);
    expect(countVisiblePanes(loadedUmum)).toBe(2);
    expect(storage.store.get(workspaceLayoutStorageKey(DEFAULT_TEAM_ID))).toBe(legacyJson);
    expect(storage.store.get(WORKSPACE_LAYOUT_STORAGE_KEY)).toBe(legacyJson);

    // Aturan restore aman O-3 wajib berlaku saat migrasi
    const term = loadedUmum.groups.g1?.tabs.find((t) => t.id === "term-legacy");
    const web = loadedUmum.groups.g1?.tabs.find((t) => t.id === "web-legacy");
    expect(term?.dormant).toBe(true);
    expect(term?.status).toBe("idle");
    expect(web?.dormant).toBe(true);
    expect(web?.status).toBe("idle");
    expect(web?.url).toBe(SAFE_NEW_TAB_URL);

    // Team non-umum tidak mewarisi kunci legacy
    const loadedCoding = loadWorkspaceLayout(storage, "coding");
    expect(countVisiblePanes(loadedCoding)).toBe(1);
    expect(storage.store.has(workspaceLayoutStorageKey("coding"))).toBe(false);
  });

  it("loadActiveTeamId memakai bawaan 'umum' dan switchTeam menyimpan per Team serta works.activeTeamId.v1", () => {
    expect(loadActiveTeamId(createMemoryStorage())).toBe("umum");
    expect(getActiveTeamId()).toBe("umum");

    applyWorkspacePreset("2x1");
    openWorkspaceTab({ id: "t-umum-chat", kind: "chat", title: "Umum chat" }, { groupId: "g1" });

    const codingInitial = switchTeam("coding");
    expect(getActiveTeamId()).toBe("coding");
    expect(localStorage.getItem(ACTIVE_TEAM_STORAGE_KEY)).toBe("coding");
    expect(countVisiblePanes(codingInitial)).toBe(1);

    openWorkspaceTab({ id: "t-coding-term", kind: "terminal", shellId: "git-bash", dormant: false });

    // Kembali ke umum -> layout 2x1 & tab utuh
    const backUmum = setActiveTeamId("umum");
    expect(getActiveTeamId()).toBe("umum");
    expect(localStorage.getItem(ACTIVE_TEAM_STORAGE_KEY)).toBe("umum");
    expect(countVisiblePanes(backUmum)).toBe(2);
    expect(backUmum.groups.g1?.tabs.some((t) => t.id === "t-umum-chat")).toBe(true);

    // getTeamLayout memuat malas dari Map/storage tanpa mengganti activeTeamId
    const peekCoding = getTeamLayout("coding");
    expect(getActiveTeamId()).toBe("umum");
    expect(peekCoding.groups.g0?.tabs.some((t) => t.id === "t-coding-term")).toBe(true);

    // Kunci localStorage terpisah per Team
    expect(localStorage.getItem(workspaceLayoutStorageKey("umum"))).toContain("t-umum-chat");
    expect(localStorage.getItem(workspaceLayoutStorageKey("coding"))).toContain("t-coding-term");

    // Cold-start reload memulihkan activeTeamId terakhir + menerapkan O-3 dormant: true pada terminal
    reloadWorkspaceLayoutFromStorage();
    expect(getActiveTeamId()).toBe("umum");
    const restoredCoding = getTeamLayout("coding");
    expect(restoredCoding.groups.g0?.tabs.find((t) => t.id === "t-coding-term")?.dormant).toBe(true);
  });

  it("New chat dari dalam Team lain pindah ke Works biasa tanpa mewarisi bot (35.5b)", () => {
    applyWorkspacePreset("2x1");
    switchTeam("coding");
    openWorkspaceTab({ id: "t-bot", kind: "chat", title: "Boss", botId: "bot-1" });

    const { tabId, model } = openNewChatWorkspaceTab({ groupId: "g1" });

    expect(getActiveTeamId()).toBe("umum");
    const created = Object.values(model.groups).flatMap((g) => g.tabs).find((t) => t.id === tabId);
    expect(created).toMatchObject({ kind: "chat", title: "New chat" });
    expect((created as { botId?: string }).botId).toBeUndefined();
    expect(JSON.stringify(getTeamLayout("coding"))).not.toContain(tabId!);
  });

  it("collectAllLiveTabs mencakup tab non-dormant dari Team aktif dan latar serta membuang dormant", () => {
    openWorkspaceTab({ id: "umum-live", kind: "terminal", shellId: "pwsh", dormant: false });
    openWorkspaceTab({ id: "umum-dormant", kind: "terminal", shellId: "pwsh", dormant: true });

    switchTeam("coding");
    openWorkspaceTab({ id: "coding-live", kind: "browser", url: "https://example.com", dormant: false });
    openWorkspaceTab({ id: "coding-dormant", kind: "browser", url: "https://example.org", dormant: true });

    const liveIds = collectAllLiveTabs().map((t) => t.id);
    expect(liveIds).toContain("umum-live");
    expect(liveIds).toContain("coding-live");
    expect(liveIds).not.toContain("umum-dormant");
    expect(liveIds).not.toContain("coding-dormant");
  });

  it("pindah Team tidak membunuh PTY terminal latar; close/dormant tetap mematikan PTY", async () => {
    let ptySeq = 0;
    const termBridge = {
      shells: vi.fn(async () => []),
      agents: vi.fn(async () => []),
      open: vi.fn(async () => ({ id: `pty-${++ptySeq}`, shell: "powershell", cols: 80, rows: 24 })),
      write: vi.fn(async () => true),
      resize: vi.fn(async () => true),
      flow: vi.fn(async () => true),
      kill: vi.fn(async () => true),
      runPrepare: vi.fn(),
      runStart: vi.fn(),
      runDeny: vi.fn(),
      onData: () => () => undefined,
      onExit: () => () => undefined,
      onAgentStatus: () => () => undefined,
    };
    window.works = { desktop: { terminal: termBridge } as never };

    const termId = "t-umum-bgterm1";
    createdTerminals.push(termId);
    openWorkspaceTab({ id: termId, kind: "terminal", shellId: "pwsh", dormant: false });
    const session = createTerminalSession(termId, "pwsh");
    expect(await startTerminalPty(session)).toBeNull();
    const ptyId = session.ptyId!;

    // Pindah ke Team coding memicu subscribeWorkspaceLayout -> reap()
    switchTeam("coding");
    openWorkspaceTab({ id: "t-coding-chat1", kind: "chat", title: "Coding" });
    expect(termBridge.kill).not.toHaveBeenCalled();
    expect(getTerminalSession(termId)?.status).toBe("running");

    // Kembali lalu jadikan dormant -> reap() wajib mematikan PTY
    switchTeam("umum");
    setWorkspaceTabDormant("g0", termId, true);
    expect(termBridge.kill).toHaveBeenCalledWith(ptyId);
    expect(getTerminalSession(termId)).toBeUndefined();
  });

  it("pindah Team tidak menutup WebContentsView browser latar; close tetap menutup view", () => {
    const closeSpy = vi.fn(async () => undefined);
    const browserBridge = {
      onState: () => () => undefined,
      onPopup: () => () => undefined,
      onDownload: () => () => undefined,
      close: closeSpy,
    };
    window.works = { desktop: { browser: browserBridge } as never };
    wireBrowser();

    const browserId = "t-umum-bgweb1";
    openedBrowsers.push(browserId);
    openWorkspaceTab({ id: browserId, kind: "browser", url: "https://example.com", dormant: false });
    markBrowserOpened(browserId);

    // Pindah ke Team coding memicu reap()
    switchTeam("coding");
    openWorkspaceTab({ id: "t-coding-note1", kind: "chat", title: "Coding note" });
    expect(closeSpy).not.toHaveBeenCalled();
    expect(isBrowserOpened(browserId)).toBe(true);

    // updateWorkspaceTabMeta tetap dapat memperbarui metadata tab di Team latar
    updateWorkspaceTabMeta(browserId, { title: "Updated BG Title", url: "https://example.com/bg" });
    expect(getTeamLayout("umum").groups.g0?.tabs.find((t) => t.id === browserId)?.title).toBe("Updated BG Title");

    // Kembali dan tutup tab -> reap() menutup WebContentsView
    switchTeam("umum");
    closeWorkspaceTab("g0", browserId);
    expect(closeSpy).toHaveBeenCalledWith({ tabId: browserId });
    expect(isBrowserOpened(browserId)).toBe(false);
  });

  it("nextTabId menghasilkan ID unik lintas Team dengan prefiks teamId atau sufiks acak", () => {
    const modelUmum = createDefaultWorkspaceLayout();
    const modelCoding = createDefaultWorkspaceLayout();
    const seen = new Set<string>();

    for (let i = 0; i < 100; i += 1) {
      const idUmum = nextTabId(modelUmum, "umum");
      const idCoding = nextTabId(modelCoding, "coding");
      const idBare = nextTabId(modelUmum);
      expect(idUmum).toMatch(/^t-umum-[a-z0-9]{8}$/);
      expect(idCoding).toMatch(/^t-coding-[a-z0-9]{8}$/);
      expect(idBare).toMatch(/^tab-[a-z0-9]{8}$/);
      for (const id of [idUmum, idCoding, idBare]) {
        expect(seen.has(id)).toBe(false);
        seen.add(id);
      }
    }

    // openWorkspaceTab otomatis menyisipkan prefiks Team aktif
    switchTeam("video-creation");
    const afterOpen = openWorkspaceTab({ kind: "terminal", shellId: "pwsh", dormant: false });
    const created = afterOpen.groups.g0?.tabs.find((t) => t.kind === "terminal");
    expect(created?.id).toMatch(/^t-video-creation-[a-z0-9]{8}$/);
  });
});
