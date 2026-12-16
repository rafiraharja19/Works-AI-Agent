// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { markBrowserOpened, setBrowserState, unmarkBrowserOpened } from "@/lib/browser/session";
import type { WorkspaceTab } from "@/lib/workspace";
import { BrowserTabPane } from "./browser-tab-pane";

const navigate = vi.fn();
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }));
vi.mock("@/components/browser/new-tab-page", () => ({ NewTabPage: () => null }));

const api = Object.fromEntries(["open", "navigate", "back", "forward", "reload", "stop", "setBounds", "setVisible", "stopFind", "hardReload", "devtools", "zoom", "viewport", "appearance", "openExternal"].map((k) => [k, vi.fn().mockResolvedValue(undefined)]));
const tab = { id: "tp1", kind: "browser", title: "Browser" } as unknown as WorkspaceTab;
const base = { url: "https://example.com/", title: "Example", loading: false, canGoBack: true, canGoForward: false, error: null };

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});
beforeEach(() => {
  (window as unknown as { works: unknown }).works = { desktop: { browser: new Proxy(api, { get: (t, k: string) => t[k] ?? (k.startsWith("on") ? () => () => undefined : undefined) }) } };
});
afterEach(() => {
  cleanup();
  unmarkBrowserOpened("tp1");
  vi.clearAllMocks();
});

const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;

describe("BrowserTabPane toolbar (34.7d)", () => {
  it("normal: nav aktif sesuai state, Grab nonaktif, kolom alamat berisi URL", () => {
    markBrowserOpened("tp1");
    setBrowserState("tp1", base);
    render(<BrowserTabPane tab={tab} />);
    expect(button("Back").disabled).toBe(false);
    expect(button("Forward").disabled).toBe(true);
    expect(button("Reload").disabled).toBe(false);
    expect(button("Grab page element (open a side chat first)").disabled).toBe(true);
    expect((screen.getByLabelText("Address") as HTMLInputElement).value).toBe("https://example.com/");
    fireEvent.click(button("Back"));
    expect(api.back).toHaveBeenCalledWith({ tabId: "tp1" });
  });

  it("memuat: Reload berganti Stop", () => {
    markBrowserOpened("tp1");
    setBrowserState("tp1", { ...base, loading: true });
    render(<BrowserTabPane tab={tab} />);
    expect(screen.queryByRole("button", { name: "Reload" })).toBeNull();
    fireEvent.click(button("Stop"));
    expect(api.stop).toHaveBeenCalledWith({ tabId: "tp1" });
  });

  it("tanpa halaman: semua nav nonaktif, menu ⋯ tetap ada, kolom alamat kosong dengan placeholder", () => {
    setBrowserState("tp1", { ...base, url: "", canGoBack: false });
    render(<BrowserTabPane tab={tab} />);
    expect(button("Back").disabled && button("Forward").disabled && button("Reload").disabled).toBe(true);
    expect(button("Page tools")).toBeTruthy();
    expect((screen.getByLabelText("Address") as HTMLInputElement).placeholder).toBe("Enter a web address");
  });
});
