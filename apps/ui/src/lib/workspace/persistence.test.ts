import { describe, expect, it } from "vitest";
import {
  DEFAULT_TEAM_ID,
  SAFE_NEW_TAB_URL,
  applyPreset,
  createDefaultWorkspaceLayout,
  deserializeWorkspaceLayout,
  loadWorkspaceLayout,
  openTab,
  pruneMissingTargets,
  sanitizeBotAvatarUrl,
  sanitizeBrowserUrl,
  sanitizeProviderId,
  saveWorkspaceLayout,
  serializeWorkspaceLayout,
  wakeDormantTab,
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

describe("WorkspaceLayoutModel persistence & restore aman (O-3, O-5)", () => {
  it("menyimpan dan memuat round-trip via StorageLike mock tanpa DOM", () => {
    const storage = createMemoryStorage();
    let m = applyPreset(
      createDefaultWorkspaceLayout({ initialTab: { id: "c1", kind: "chat", conversationId: "conv-1" } }),
      "2x1",
    );
    m = openTab(m, { id: "f1", kind: "file-preview", filePath: "README.md", color: "blue" }, { groupId: "g1" });

    expect(saveWorkspaceLayout(m, storage)).toBe(true);
    expect(storage.store.has(workspaceLayoutStorageKey(DEFAULT_TEAM_ID))).toBe(true);

    const loaded = loadWorkspaceLayout(storage);
    expect(loaded).toEqual(m);
  });

  it("menangani galat StorageLike dengan aman tanpa melempar error", () => {
    const brokenStorage: StorageLike = {
      getItem() {
        throw new Error("storage blocked");
      },
      setItem() {
        throw new Error("quota exceeded");
      },
    };
    expect(saveWorkspaceLayout(createDefaultWorkspaceLayout(), brokenStorage)).toBe(false);
    expect(loadWorkspaceLayout(brokenStorage)).toEqual(createDefaultWorkspaceLayout());
  });

  it("fallback bersih ke layout default bila JSON korup atau struktur tidak valid", () => {
    const fallback = createDefaultWorkspaceLayout();
    expect(deserializeWorkspaceLayout("")).toEqual(fallback);
    expect(deserializeWorkspaceLayout("{not-json")).toEqual(fallback);
    expect(deserializeWorkspaceLayout(JSON.stringify({ version: 2 }))).toEqual(fallback);
    expect(
      deserializeWorkspaceLayout(
        JSON.stringify({
          version: 1,
          root: { type: "leaf", groupId: "missing" },
          groups: {},
          activeGroupId: "missing",
          preset: "1",
          filledGroupId: null,
        }),
      ),
    ).toEqual(fallback);

    // Lebih dari 4 pane ditolak
    expect(
      deserializeWorkspaceLayout(
        JSON.stringify({
          version: 1,
          root: {
            type: "split",
            direction: "horizontal",
            ratios: [0.2, 0.2, 0.2, 0.2, 0.2],
            children: ["g0", "g1", "g2", "g3", "g4"].map((groupId) => ({ type: "leaf", groupId })),
          },
          groups: Object.fromEntries(
            ["g0", "g1", "g2", "g3", "g4"].map((id) => [
              id,
              { id, tabs: [], activeTabId: null, recentTabIds: [] },
            ]),
          ),
          activeGroupId: "g0",
          preset: "custom",
          filledGroupId: null,
        }),
      ),
    ).toEqual(fallback);
  });

  it("restore aman O-3: terminal dan browser wajib dormant & idle; browser URL berbahaya disanitasi", () => {
    let m = createDefaultWorkspaceLayout({ initialTab: { id: "c1", kind: "chat", conversationId: "conv-1" } });
    m = openTab(m, {
      id: "term-1",
      kind: "terminal",
      shellId: "pwsh",
      title: "PowerShell",
      status: "running",
      dormant: false,
    });
    m = openTab(m, {
      id: "web-ok",
      kind: "browser",
      title: "Docs",
      url: "https://example.com/docs",
      status: "working",
      dormant: false,
    });
    m = openTab(m, {
      id: "web-xss",
      kind: "browser",
      title: "Bad JS",
      url: "javascript:alert(1)",
      status: "running",
    });
    m = openTab(m, {
      id: "web-file",
      kind: "browser",
      title: "Bad File",
      url: "file:///C:/Windows/win.ini",
    });
    m = openTab(m, {
      id: "web-data",
      kind: "browser",
      title: "Bad Data",
      url: "data:text/html,<script>alert(1)</script>",
    });

    const restored = deserializeWorkspaceLayout(serializeWorkspaceLayout(m));
    const tabs = restored.groups.g0?.tabs ?? [];
    const term = tabs.find((t) => t.id === "term-1");
    const webOk = tabs.find((t) => t.id === "web-ok");
    const webXss = tabs.find((t) => t.id === "web-xss");
    const webFile = tabs.find((t) => t.id === "web-file");
    const webData = tabs.find((t) => t.id === "web-data");

    expect(term?.dormant).toBe(true);
    expect(term?.status).toBe("idle");
    expect(webOk?.dormant).toBe(true);
    expect(webOk?.status).toBe("idle");
    expect(webOk?.url).toBe("https://example.com/docs");
    expect(webOk?.title).toBe("Docs");

    expect(webXss?.dormant).toBe(true);
    expect(webXss?.url).toBe(SAFE_NEW_TAB_URL);
    expect(webFile?.url).toBe(SAFE_NEW_TAB_URL);
    expect(webData?.url).toBe(SAFE_NEW_TAB_URL);

    // wakeDormantTab membangunkan tab terminal saat diklik pemilik
    const woken = wakeDormantTab(restored, "g0", "term-1", { status: "running" });
    expect(woken.groups.g0?.tabs.find((t) => t.id === "term-1")?.dormant).toBe(false);
    expect(woken.groups.g0?.tabs.find((t) => t.id === "term-1")?.status).toBe("running");
  });

  it("sanitizeBrowserUrl mengizinkan http/https/works://new-tab dan menolak skema/karakter berbahaya", () => {
    expect(sanitizeBrowserUrl("https://works.local/app?q=1")).toBe("https://works.local/app?q=1");
    expect(sanitizeBrowserUrl("http://127.0.0.1:8000/")).toBe("http://127.0.0.1:8000/");
    expect(sanitizeBrowserUrl("works://new-tab")).toBe(SAFE_NEW_TAB_URL);
    expect(sanitizeBrowserUrl("java\nscript:alert(1)")).toBe(SAFE_NEW_TAB_URL);
    expect(sanitizeBrowserUrl("vbscript:msgbox(1)")).toBe(SAFE_NEW_TAB_URL);
    expect(sanitizeBrowserUrl("not a url")).toBe(SAFE_NEW_TAB_URL);
  });

  it("round-trip providerId & botAvatarUrl aman, kompatibel mundur, dan tolak URL avatar berbahaya (Poin 3 / 2A)", () => {
    let m = createDefaultWorkspaceLayout({
      initialTab: { id: "c1", kind: "chat", providerId: "anthropic", title: "Claude thread" },
    });
    m = openTab(m, {
      id: "b-ok",
      kind: "bot-chat",
      botId: "researcher",
      botAvatarUrl: "data:image/png;base64,AAAA",
    });
    m = openTab(m, {
      id: "b-xss",
      kind: "bot-chat",
      botId: "bad-bot",
      botAvatarUrl: "javascript:alert(1)",
    });

    const restored = deserializeWorkspaceLayout(serializeWorkspaceLayout(m));
    const tabs = restored.groups.g0?.tabs ?? [];
    expect(tabs.find((t) => t.id === "c1")?.providerId).toBe("anthropic");
    expect(tabs.find((t) => t.id === "b-ok")?.botAvatarUrl).toBe("data:image/png;base64,AAAA");
    expect(tabs.find((t) => t.id === "b-xss")?.botAvatarUrl).toBeUndefined();

    expect(sanitizeProviderId(" openai ")).toBe("openai");
    expect(sanitizeProviderId("bad\nline")).toBeUndefined();
    expect(sanitizeBotAvatarUrl("/assets/bot.png")).toBe("/assets/bot.png");
    expect(sanitizeBotAvatarUrl("https://cdn.works.local/bot.webp")).toBe("https://cdn.works.local/bot.webp");
    expect(sanitizeBotAvatarUrl("vbscript:msgbox(1)")).toBeUndefined();
    expect(sanitizeBotAvatarUrl("file:///C:/secret.png")).toBeUndefined();
    expect(sanitizeBotAvatarUrl("data:text/html,<script>1</script>")).toBeUndefined();

    // Snapshot lama tanpa providerId / botAvatarUrl tetap pulih bersih
    const legacy = deserializeWorkspaceLayout(
      JSON.stringify({
        version: 1,
        root: { type: "leaf", groupId: "g0" },
        groups: {
          g0: {
            id: "g0",
            tabs: [{ id: "legacy-1", kind: "chat", title: "Old chat", isPinned: false, color: null, status: "idle" }],
            activeTabId: "legacy-1",
            recentTabIds: ["legacy-1"],
          },
        },
        activeGroupId: "g0",
        preset: "1",
        filledGroupId: null,
      }),
    );
    expect(legacy.groups.g0?.tabs[0]?.providerId).toBeUndefined();
    expect(legacy.groups.g0?.tabs[0]?.botAvatarUrl).toBeUndefined();
  });

  it("pruneMissingTargets membuang tab dengan target hilang dan menjaga MRU + activeTabId valid", () => {
    let m = createDefaultWorkspaceLayout({ initialTab: { id: "blank", kind: "chat", title: "New Chat" } });
    m = openTab(m, { id: "c-keep", kind: "chat", conversationId: "conv-keep" });
    m = openTab(m, { id: "c-gone", kind: "chat", conversationId: "conv-gone" });
    m = openTab(m, { id: "b-gone", kind: "bot-chat", botId: "bot-gone", isPinnedHome: true });
    m = openTab(m, { id: "s-keep", kind: "side-chat", conversationId: "conv-keep", sideChatId: "sc-keep" });
    m = openTab(m, { id: "s-gone", kind: "side-chat", conversationId: "conv-keep", sideChatId: "sc-gone" });
    m = openTab(m, { id: "f-gone", kind: "file-preview", filePath: "/missing.ts" });
    m = openTab(m, { id: "bs-keep", kind: "bot-settings", botId: "bot-keep" });
    m = openTab(m, { id: "term", kind: "terminal", shellId: "pwsh" });
    m = openTab(m, { id: "web", kind: "browser", url: "https://example.com" });

    // Aktifkan tab yang akan dihapus untuk menguji fallback activeTabId ke MRU
    m = {
      ...m,
      groups: {
        ...m.groups,
        g0: {
          ...m.groups.g0!,
          activeTabId: "c-gone",
          recentTabIds: ["blank", "c-keep", "c-gone"],
        },
      },
    };

    const pruned = pruneMissingTargets(m, {
      conversationIds: ["conv-keep"],
      sideChatIds: ["sc-keep"],
      botIds: ["bot-keep"],
      filePaths: ["/exists.ts"],
    });

    const ids = pruned.groups.g0?.tabs.map((t) => t.id);
    expect(ids).toEqual(["blank", "c-keep", "s-keep", "bs-keep", "term", "web"]);
    expect(pruned.groups.g0?.activeTabId).toBe("c-keep");
    expect(pruned.groups.g0?.recentTabIds).toEqual(["blank", "c-keep"]);
  });
});
