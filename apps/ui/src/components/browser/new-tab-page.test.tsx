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
  it("menampilkan bagian, Suggested web dari riwayat, dan impor nonaktif", async () => {
    const onOpen = vi.fn();
    render(wrap(<NewTabPage tabId="t1" onOpen={onOpen} />));
    expect(screen.getByText("This workspace")).toBeTruthy();
    expect(screen.getByText("Clear browsing data")).toBeTruthy();
    expect(screen.getByText(/run separately from your Works data/i)).toBeTruthy();
    const imp = screen.getByRole("button", { name: /Import browser data/ });
    expect((imp as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Phase 34\.10/)).toBeTruthy();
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

  it("Clear hanya mengirim pilihan yang dicentang dan menampilkan konfirmasi", async () => {
    render(wrap(<NewTabPage tabId="t1" onOpen={vi.fn()} />));
    const clear = screen.getByRole("button", { name: "Clear" });
    fireEvent.click(clear);
    expect(browser.clearData).toHaveBeenCalledTimes(1);
    const request = browser.clearData.mock.calls[0]![0] as Record<string, boolean>;
    expect(Object.keys(request).sort()).toEqual(["cache", "cookies", "history"]);
    await waitFor(() => expect(screen.getByText(/cleared/i)).toBeTruthy());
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
});
