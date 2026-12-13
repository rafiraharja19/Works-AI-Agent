import { describe, expect, it } from "vitest";
import {
  CREATE_ROW_STORAGE_KEY,
  DEFAULT_CREATE_ROW_IDS,
  SAFE_NEW_TAB_URL,
  TAB_TYPE_REGISTRY,
  WORKSPACE_TAB_KINDS,
  detectOmniboxFilePath,
  detectOmniboxUrl,
  extractBrowserHostname,
  extractPublicHttpsHostname,
  getTabRegistryEntries,
  getTabRegistryEntry,
  isPublicFaviconHostname,
  loadCreateRowIds,
  registeredTabKinds,
  saveCreateRowIds,
  type StorageLike,
} from "./index";

function memoryStorage(initial: Record<string, string> = {}): StorageLike {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

describe("TabTypeRegistry (Fase 33.4)", () => {
  it("mendaftarkan seluruh 7 jenis tab WORKSPACE_TAB_KINDS serta preset shell & agent CLI", () => {
    expect(registeredTabKinds()).toEqual([...WORKSPACE_TAB_KINDS]);

    const expectedIds = [
      "chat",
      "terminal:pwsh",
      "terminal:git-bash",
      "terminal:cmd",
      "terminal:wsl",
      "terminal:agent-claude",
      "terminal:agent-codex",
      "terminal:agent-gemini",
      "browser",
      "file-preview",
      "side-chat",
      "bot-chat",
      "bot-settings",
    ];
    for (const id of expectedIds) {
      expect(getTabRegistryEntry(id), id).toBeDefined();
    }
  });

  it("isAvailable({ isDesktop }) menyaring item desktop-only vs web-remote", () => {
    const desktopEntries = getTabRegistryEntries({ isDesktop: true }).map((e) => e.id);
    const remoteEntries = getTabRegistryEntries({ isDesktop: false }).map((e) => e.id);

    expect(desktopEntries).toContain("terminal:pwsh");
    expect(desktopEntries).toContain("browser");
    expect(desktopEntries).toContain("terminal:agent-claude");

    expect(remoteEntries).not.toContain("terminal:pwsh");
    expect(remoteEntries).not.toContain("browser");
    expect(remoteEntries).not.toContain("terminal:agent-claude");
    expect(remoteEntries).toContain("chat");
    expect(remoteEntries).toContain("file-preview");
    expect(remoteEntries).toContain("side-chat");
    expect(remoteEntries).toContain("bot-chat");
    expect(remoteEntries).toContain("bot-settings");
  });

  it("createDefault menghasilkan OpenTabInput valid termasuk browser non-dormant dan sanitasi URL", () => {
    for (const entry of TAB_TYPE_REGISTRY) {
      const input = entry.createDefault({
        botId: "bot-1",
        botName: "Planner",
        botAvatarUrl: "/avatars/planner.png",
        filePath: "docs/notes.pdf",
      });
      expect(input.kind).toBe(entry.kind);
      expect(input.title?.trim().length).toBeGreaterThan(0);
    }

    const browserDefault = getTabRegistryEntry("browser")!.createDefault();
    expect(browserDefault).toMatchObject({
      kind: "browser",
      url: SAFE_NEW_TAB_URL,
      dormant: false,
    });

    const browserBadUrl = getTabRegistryEntry("browser")!.createDefault({
      url: "javascript:alert(1)",
    });
    expect(browserBadUrl.url).toBe(SAFE_NEW_TAB_URL);

    const browserGoodUrl = getTabRegistryEntry("browser")!.createDefault({
      url: "https://docs.example.com/guide",
    });
    expect(browserGoodUrl.url).toBe("https://docs.example.com/guide");
    expect(browserGoodUrl.dormant).toBe(false);

    const claudeDefault = getTabRegistryEntry("terminal:agent-claude")!.createDefault();
    expect(claudeDefault).toMatchObject({
      kind: "terminal",
      shellId: "agent-cli",
      agentCliId: "claude",
      dormant: false,
    });

    expect(getTabRegistryEntry("bot-chat")!.canCreate()).toBe(false);
    expect(getTabRegistryEntry("bot-chat")!.canCreate({ botId: "b1" })).toBe(true);
    expect(getTabRegistryEntry("bot-settings")!.canCreate({ botId: "b1" })).toBe(true);
  });

  it("persistensi preferensi baris Create tab memvalidasi JSON dan bertahan lintas reload", () => {
    const store = memoryStorage();
    expect(loadCreateRowIds(store)).toEqual([...DEFAULT_CREATE_ROW_IDS]);

    saveCreateRowIds(["terminal:pwsh", "terminal:wsl", "invalid-id", "terminal:wsl"], store);
    expect(JSON.parse(store.getItem(CREATE_ROW_STORAGE_KEY)!)).toEqual(["terminal:pwsh", "terminal:wsl"]);
    expect(loadCreateRowIds(store)).toEqual(["terminal:pwsh", "terminal:wsl"]);

    const corruptStore = memoryStorage({ [CREATE_ROW_STORAGE_KEY]: "{bad-json" });
    expect(loadCreateRowIds(corruptStore)).toEqual([...DEFAULT_CREATE_ROW_IDS]);
  });

  it("deteksi URL vs path berkas Omnibox serta filter hostname favicon publik", () => {
    expect(detectOmniboxUrl("https://example.com/docs")).toBe("https://example.com/docs");
    expect(detectOmniboxUrl("docs.dev/api")).toBe("https://docs.dev/api");
    expect(detectOmniboxUrl("localhost:3000")).toBe("http://localhost:3000/");
    expect(detectOmniboxUrl("README.md")).toBeNull();
    expect(detectOmniboxUrl("notes.pdf")).toBeNull();

    expect(detectOmniboxFilePath("README.md")).toBe("README.md");
    expect(detectOmniboxFilePath("C:\\work\\spec.pdf")).toBe("C:\\work\\spec.pdf");
    expect(detectOmniboxFilePath("D:/repo/app.tsx")).toBe("D:/repo/app.tsx");
    expect(detectOmniboxFilePath("/tmp/output.log")).toBe("/tmp/output.log");
    expect(detectOmniboxFilePath("https://example.com")).toBeNull();

    expect(isPublicFaviconHostname("example.com")).toBe(true);
    expect(isPublicFaviconHostname("localhost")).toBe(false);
    expect(isPublicFaviconHostname("127.0.0.1")).toBe(false);
    expect(isPublicFaviconHostname("printer.local")).toBe(false);
    expect(extractPublicHttpsHostname("https://docs.python.org/3/")).toBe("docs.python.org");
    expect(extractPublicHttpsHostname("http://example.com")).toBeNull();
    expect(extractBrowserHostname("http://localhost:3000")).toBe("localhost");
  });
});
