// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { markBrowserOpened, setBrowserState, unmarkBrowserOpened } from "@/lib/browser/session";
import type { WorkspaceTab } from "@/lib/workspace";
import { BrowserTabPane } from "./browser-tab-pane";

const sent = vi.fn();
let hasChat = true;
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/components/browser/new-tab-page", () => ({ NewTabPage: () => null }));
vi.mock("@/lib/browser/web-attachment", async (original) => ({
  ...(await original<typeof import("@/lib/browser/web-attachment")>()),
  findTargetSideChat: () => (hasChat ? { groupId: "g", tab: { id: "t", sideChatId: "s" } } : null),
  sendToSideChat: (a: unknown) => (sent(a), hasChat),
}));

let grabListener: ((id: string, r: unknown) => void) | null = null;
const grabStart = vi.fn().mockResolvedValue(undefined);
const grabCancel = vi.fn().mockResolvedValue(undefined);
const base = { url: "https://example.com/", title: "Example", loading: false, canGoBack: false, canGoForward: false, error: null };
const tab = { id: "tp9", kind: "browser", title: "Browser" } as unknown as WorkspaceTab;

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as never;
});
beforeEach(() => {
  hasChat = true;
  sent.mockClear();
  const api: Record<string, unknown> = { grabStart, grabCancel, onGrab: (l: typeof grabListener) => ((grabListener = l), () => (grabListener = null)) };
  (window as unknown as { works: unknown }).works = {
    desktop: { browser: new Proxy(api, { get: (t, k: string) => t[k] ?? (k.startsWith("on") ? () => () => undefined : vi.fn().mockResolvedValue(undefined)) }) },
  };
  markBrowserOpened("tp9");
  setBrowserState("tp9", base);
});
afterEach(() => {
  cleanup();
  unmarkBrowserOpened("tp9");
});

describe("BrowserTabPane Grab (34.9)", () => {
  it("klik Grab memulai, hasil dikirim ke side chat, Esc membatalkan", async () => {
    render(<BrowserTabPane tab={tab} />);
    fireEvent.click(screen.getByRole("button", { name: /Grab page element/ }));
    expect(grabStart).toHaveBeenCalledWith({ tabId: "tp9" });
    await screen.findByRole("status");
    act(() => grabListener?.("tp9", { cancelled: false, selector: "p", width: 1, height: 1, html: "<p>x</p>", truncated: false, url: base.url, screenshot: null }));
    expect(sent).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: /Grab page element/ }));
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(grabCancel).toHaveBeenCalled());
  });
  it("Ctrl+Shift+C memulai Grab; hasil tab lain diabaikan", () => {
    render(<BrowserTabPane tab={tab} />);
    fireEvent.keyDown(window, { key: "C", ctrlKey: true, shiftKey: true });
    expect(grabStart).toHaveBeenCalled();
    act(() => grabListener?.("other", { cancelled: false, selector: "p", width: 1, height: 1, html: "", truncated: false, url: base.url, screenshot: null }));
    expect(sent).not.toHaveBeenCalled();
  });
  it("tanpa side chat: Grab nonaktif", () => {
    hasChat = false;
    render(<BrowserTabPane tab={tab} />);
    expect((screen.getByRole("button", { name: /open a side chat first/ }) as HTMLButtonElement).disabled).toBe(true);
  });
});
