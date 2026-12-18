// @vitest-environment jsdom
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { markBrowserOpened, setBrowserState, unmarkBrowserOpened } from "@/lib/browser/session";
import type { WorkspaceTab } from "@/lib/workspace";
import { BrowserTabPane } from "./browser-tab-pane";

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));

const api = Object.fromEntries(["open", "navigate", "setBounds", "setVisible", "freeze"].map((k) => [k, vi.fn().mockResolvedValue(undefined)]));
const tab = { id: "fz1", kind: "browser", title: "Site", url: "https://example.com/" } as WorkspaceTab;
const base = { url: "https://example.com/", title: "Site", loading: false, canGoBack: false, canGoForward: false, zoom: 1, viewport: "responsive", appearance: "system" } as never;
const SHOT = "data:image/png;base64,AAAA";

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockClear();
  api.freeze.mockResolvedValue(SHOT);
  (window as unknown as { works: unknown }).works = { desktop: { browser: new Proxy(api, { get: (t, k: string) => t[k] ?? (k.startsWith("on") ? () => () => undefined : undefined) }) } };
  markBrowserOpened("fz1");
  setBrowserState("fz1", base);
});
afterEach(() => {
  cleanup();
  unmarkBrowserOpened("fz1");
  document.body.innerHTML = "";
});

const visibleCalls = () => api.setVisible.mock.calls.map(([arg]) => (arg as { visible: boolean }).visible);

describe("BrowserTabPane cuplikan beku (34.17b)", () => {
  it("overlay muncul: cuplikan dipasang dulu, baru view disembunyikan; overlay hilang: view tampil, cuplikan dilepas", async () => {
    const { container } = render(<BrowserTabPane tab={tab} />);
    await waitFor(() => expect(visibleCalls()).toContain(true));
    const menu = document.createElement("div");
    menu.setAttribute("role", "menu");
    document.body.appendChild(menu);
    await waitFor(() => expect(container.querySelector("[data-browser-frozen]")?.getAttribute("src")).toBe(SHOT));
    expect(api.freeze).toHaveBeenCalledWith({ tabId: "fz1" });
    await waitFor(() => expect(visibleCalls().at(-1)).toBe(false));
    expect(container.querySelector("[data-browser-frozen]")).not.toBeNull();
    menu.remove();
    await waitFor(() => expect(container.querySelector("[data-browser-frozen]")).toBeNull());
    expect(visibleCalls().at(-1)).toBe(true);
  });

  it("freeze gagal/null: view tetap disembunyikan tanpa gambar", async () => {
    api.freeze.mockResolvedValue(null);
    const { container } = render(<BrowserTabPane tab={tab} />);
    await waitFor(() => expect(visibleCalls()).toContain(true));
    const menu = document.createElement("div");
    menu.setAttribute("role", "dialog");
    document.body.appendChild(menu);
    await waitFor(() => expect(visibleCalls().at(-1)).toBe(false));
    expect(container.querySelector("[data-browser-frozen]")).toBeNull();
  });

  it("overlay hilang saat cuplikan diambil: view tidak disembunyikan", async () => {
    let resolve!: (v: string) => void;
    api.freeze.mockReturnValue(new Promise((r) => (resolve = r)));
    const { container } = render(<BrowserTabPane tab={tab} />);
    await waitFor(() => expect(visibleCalls()).toContain(true));
    const menu = document.createElement("div");
    menu.setAttribute("role", "menu");
    document.body.appendChild(menu);
    await waitFor(() => expect(api.freeze).toHaveBeenCalled());
    menu.remove();
    await waitFor(() => expect(visibleCalls().filter(Boolean).length).toBeGreaterThan(1));
    resolve(SHOT);
    await new Promise((r) => setTimeout(r, 80));
    expect(visibleCalls().at(-1)).toBe(true);
    expect(container.querySelector("[data-browser-frozen]")).toBeNull();
  });
});
