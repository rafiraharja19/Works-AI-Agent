// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notify } from "@/lib/notify";
import { NewTabPage } from "./new-tab-page";
import { HistoryPanel } from "./history-panel";

vi.mock("@/lib/notify", () => ({ notify: { action: vi.fn(), error: vi.fn(), undo: vi.fn() } }));

const browser = {
  history: vi.fn(),
  clearData: vi.fn(),
};

beforeEach(() => {
  browser.history.mockResolvedValue([{ id: "h1", url: "https://example.com/docs", title: "Example docs", at: Date.now() }]);
  browser.clearData.mockResolvedValue({ history: true, cookies: false, cache: true });
  (window as unknown as { works: unknown }).works = { desktop: { browser } };
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  delete (window as unknown as { works?: unknown }).works;
});

const wrap = (node: React.ReactNode) => <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>;

describe("NewTabPage", () => {
  it("menampilkan bagian, Suggested web dari riwayat, tanpa bagian Clear browsing data", async () => {
    const onOpen = vi.fn();
    render(wrap(<NewTabPage tabId="t1" onOpen={onOpen} />));
    expect(screen.getByText("This workspace")).toBeTruthy();
    expect(screen.queryByText("Clear browsing data")).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Clear" })).toBeNull();
    const site = await screen.findByText("Example docs");
    fireEvent.click(site);
    expect(onOpen).toHaveBeenCalledWith("https://example.com/docs");
  });

  it("kartu Suggested: tanpa lencana untuk riwayat, × menghapus satu entri, label ARIA tanpa URL", async () => {
    browser.history.mockImplementation(async (r: { action: string }) => (r.action === "list" ? [{ id: "h1", url: "https://example.com/docs?token=secret#frag", title: "Example docs", at: Date.now() }] : []));
    const { container } = render(wrap(<NewTabPage tabId="t1" onOpen={vi.fn()} />));
    await screen.findByText("Example docs");
    expect(container.querySelector("[data-suggested-badge]")).toBeNull();
    const x = screen.getByRole("button", { name: "Remove Example docs from history" });
    expect(x.getAttribute("aria-label")).not.toMatch(/token|https?:/);
    fireEvent.click(x);
    expect(browser.history).toHaveBeenCalledWith({ action: "remove", id: "h1" });
    await waitFor(() => expect(notify.action).toHaveBeenCalledWith("Removed “Example docs” from history"));
  });

  it("judul riwayat dirender sebagai teks dan keadaan kosong tampil", async () => {
    browser.history.mockResolvedValue([{ id: "h2", url: "https://evil.test/", title: "<img src=x onerror=alert(1)>", at: Date.now() }]);
    const first = render(wrap(<NewTabPage tabId="t1" onOpen={vi.fn()} />));
    await screen.findByText("<img src=x onerror=alert(1)>");
    expect(first.container.querySelector("img[onerror]")).toBeNull();
    first.unmount();
    browser.history.mockResolvedValue([]);
    render(wrap(<NewTabPage tabId="t2" onOpen={vi.fn()} />));
    expect(await screen.findByText(/will show up here/i)).toBeTruthy();
    expect(screen.getAllByText("No working folder").length).toBeGreaterThan(0);
  });

});

describe("HistoryPanel", () => {
  it("memuat daftar, membuka entri, menghapus satu", async () => {
    const onVisit = vi.fn();
    browser.history.mockImplementation(async (r: { action: string }) => (r.action === "list" ? [{ id: "h1", url: "https://example.com/docs", title: "Example docs", at: Date.now() }] : []));
    render(<HistoryPanel open onOpenChange={vi.fn()} onVisit={onVisit} />);
    fireEvent.click(await screen.findByText("Example docs"));
    expect(onVisit).toHaveBeenCalledWith("https://example.com/docs");
    fireEvent.click(screen.getByRole("button", { name: /Remove .*Example docs/i }));
    expect(browser.history).toHaveBeenCalledWith({ action: "remove", id: "h1" });
  });
  it("impor dipindah ke menu ⋯: tanpa tombol/panel impor, hanya hasil + petunjuk di keadaan kosong, History memakai favicon", async () => {
    (window as unknown as { works: unknown }).works = { desktop: { browser, bookmarks: { list: vi.fn().mockResolvedValue({ folders: [], items: [] }) }, cookies: { status: vi.fn() }, historyImport: { status: vi.fn() } } };
    browser.history.mockResolvedValue([]);
    const { unmount } = render(wrap(<NewTabPage tabId="t1" onOpen={vi.fn()} />));
    await screen.findByText("New tab");
    expect(screen.getByText(/open the ⋯ menu and choose Import browser data/)).toBeTruthy();
    for (const label of [/Import browser data$/, /Import history/, /Import cookies/, /Delete imported/]) expect(screen.queryByRole("button", { name: label })).toBeNull();
    expect(screen.queryByText("IMPORT COOKIES")).toBeNull();
    unmount();
  });
});
