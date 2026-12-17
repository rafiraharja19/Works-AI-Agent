// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { getBrowserState, isBrowserOpened, wireAgentTab } from "@/lib/browser/session";
import { getWorkspaceLayout } from "@/lib/workspace/store";

afterEach(() => vi.unstubAllGlobals());

describe("wireAgentTab (34.9c)", () => {
  it("shows the tab the main process opened as a browser tab without opening it again", () => {
    let listener: ((tabId: string, state: Record<string, unknown>) => void) | undefined;
    vi.stubGlobal("window", { ...window, works: { desktop: { browser: { onAgentTab: (fn: typeof listener) => ((listener = fn), () => undefined), onState: () => () => undefined, onPopup: () => () => undefined, onDownload: () => () => undefined } } } });
    wireAgentTab();
    expect(listener).toBeTypeOf("function");
    listener?.("agent-abc123abc123", { url: "https://example.com/a", title: "A", loading: true, canGoBack: false, canGoForward: false, error: null, agent: true });
    expect(isBrowserOpened("agent-abc123abc123")).toBe(true); // pane tidak memanggil open()
    expect(getBrowserState("agent-abc123abc123")?.url).toBe("https://example.com/a");
    const tabs = Object.values(getWorkspaceLayout().groups).flatMap((group) => group.tabs);
    expect(tabs.some((tab) => tab.id === "agent-abc123abc123" && tab.kind === "browser")).toBe(true);
  });
});
