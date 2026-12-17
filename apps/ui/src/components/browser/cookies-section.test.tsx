// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COOKIE_IMPORT_EVENT, CookiesSection } from "./cookies-section";

const cookies = { pick: vi.fn(), commit: vi.fn(), cancel: vi.fn(), status: vi.fn(), remove: vi.fn() };
const PREVIEW = {
  status: "preview",
  token: "tok",
  fileName: "cookies.txt",
  size: 38_000,
  total: 35,
  skipped: 4,
  truncated: false,
  domainsTruncated: false,
  domains: [{ domain: "github.com", count: 12 }, { domain: "docs.python.org", count: 3 }, { domain: "bank.example.org", count: 7 }],
};
const wrap = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><CookiesSection /></QueryClientProvider>);

beforeEach(() => {
  Object.values(cookies).forEach((fn) => fn.mockReset());
  cookies.status.mockResolvedValue({ count: 0 });
  (window as unknown as { works: unknown }).works = { desktop: { cookies } };
});
afterEach(() => {
  cleanup();
  delete (window as unknown as { works?: unknown }).works;
});

describe("CookiesSection (34.14)", () => {
  it("tanpa bridge desktop tidak tampil", () => {
    delete (window as unknown as { works?: unknown }).works;
    const { container } = wrap();
    expect(container.firstChild).toBeNull();
  });

  it("pratinjau: semua domain tidak dicentang, tidak ada 'pilih semua', tombol nonaktif; hanya domain terpilih dikirim", async () => {
    cookies.pick.mockResolvedValue(PREVIEW);
    cookies.commit.mockResolvedValue({ imported: 15, skipped: 24, failed: 0, domains: 2 });
    wrap();
    fireEvent.click(await screen.findByRole("button", { name: /Import cookies/ }));
    await screen.findByText(/Cookies are login keys/);
    const boxes = screen.getAllByRole("checkbox") as HTMLInputElement[];
    expect(boxes).toHaveLength(3);
    expect(boxes.every((b) => !b.checked)).toBe(true);
    expect(screen.queryByText(/select all/i)).toBeNull();
    const commit = screen.getByRole("button", { name: "Select sites to import" }) as HTMLButtonElement;
    expect(commit.disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: /github\.com/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /docs\.python\.org/ }));
    fireEvent.click(screen.getByRole("button", { name: "Import 15 cookies from 2 sites" }));
    await waitFor(() => expect(cookies.commit).toHaveBeenCalledWith({ token: "tok", domains: ["github.com", "docs.python.org"] }));
    expect(await screen.findByText(/Imported 15 cookies from 2 sites, skipped 24, failed 0/)).toBeTruthy();
    expect(screen.getByText(/plain text and holds login keys/)).toBeTruthy();
  });

  it("Cancel memanggil cancel dan tidak menulis", async () => {
    cookies.pick.mockResolvedValue(PREVIEW);
    wrap();
    fireEvent.click(await screen.findByRole("button", { name: /Import cookies/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(cookies.cancel).toHaveBeenCalledTimes(1);
    expect(cookies.commit).not.toHaveBeenCalled();
    expect(screen.queryByText(/Cookies are login keys/)).toBeNull();
  });

  it("berkas ditolak menampilkan alasan; galat commit = pesan 'Nothing was imported'", async () => {
    cookies.pick.mockResolvedValueOnce({ status: "rejected", reason: "format" });
    wrap();
    fireEvent.click(await screen.findByRole("button", { name: /Import cookies/ }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/not a cookies\.txt or JSON/);
    cookies.pick.mockResolvedValueOnce(PREVIEW);
    cookies.commit.mockRejectedValue(new Error("x"));
    fireEvent.click(screen.getByRole("button", { name: /Import cookies/ }));
    fireEvent.click(await screen.findByRole("checkbox", { name: /github\.com/ }));
    fireEvent.click(screen.getByRole("button", { name: /Import 12 cookies/ }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Nothing was imported/);
  });

  it("Delete imported data tampil hanya bila ada impor, lalu memanggil remove", async () => {
    cookies.status.mockResolvedValue({ count: 3 });
    cookies.remove.mockResolvedValue({ removed: 3, failed: 0 });
    wrap();
    fireEvent.click(await screen.findByRole("button", { name: "Delete imported data" }));
    await waitFor(() => expect(cookies.remove).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("Imported cookies deleted.")).toBeTruthy();
  });

  it("event dari menu ⋯ memulai alur impor yang sama", async () => {
    cookies.pick.mockResolvedValue({ status: "cancelled" });
    wrap();
    await screen.findByRole("button", { name: /Import cookies/ });
    window.dispatchEvent(new Event(COOKIE_IMPORT_EVENT));
    await waitFor(() => expect(cookies.pick).toHaveBeenCalledTimes(1));
  });
});
