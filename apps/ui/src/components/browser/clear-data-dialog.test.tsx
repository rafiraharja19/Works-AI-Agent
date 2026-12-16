// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClearDataDialog } from "./clear-data-dialog";

const browser = { clearData: vi.fn() };

beforeEach(() => {
  browser.clearData.mockResolvedValue({ history: true, cookies: false, cache: false });
  (window as unknown as { works: unknown }).works = { desktop: { browser } };
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const wrap = (node: React.ReactNode) => <QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>;

describe("ClearDataDialog", () => {
  it("menampilkan tiga pilihan dan hanya mengirim pilihan yang dicentang lewat clearData yang ada", async () => {
    render(wrap(<ClearDataDialog open onOpenChange={vi.fn()} />));
    expect(screen.getAllByRole("checkbox")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(browser.clearData).toHaveBeenCalledWith({ history: true, cookies: false, cache: false });
    await waitFor(() => expect(screen.getByText(/cleared history/i)).toBeTruthy());
  });

  it("Clear nonaktif tanpa pilihan, Cancel menutup tanpa menghapus", () => {
    const onOpenChange = vi.fn();
    render(wrap(<ClearDataDialog open onOpenChange={onOpenChange} />));
    fireEvent.click(screen.getByRole("checkbox", { name: "Browsing history" }));
    expect((screen.getByRole("button", { name: "Clear" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(browser.clearData).not.toHaveBeenCalled();
  });

  it("kegagalan menampilkan pesan error", async () => {
    browser.clearData.mockRejectedValue(new Error("x"));
    render(wrap(<ClearDataDialog open onOpenChange={vi.fn()} />));
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/could not clear/i));
  });
});
