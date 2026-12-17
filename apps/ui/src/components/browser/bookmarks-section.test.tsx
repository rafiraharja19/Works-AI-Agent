// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BookmarksSection } from "./bookmarks-section";

const bookmarks = { pick: vi.fn(), commit: vi.fn(), cancel: vi.fn(), list: vi.fn(), remove: vi.fn() };
const PREVIEW = {
  status: "preview" as const,
  token: "tok",
  fileName: "bookmarks.html",
  size: 2048,
  total: 6,
  skipped: 2,
  truncated: false,
  folders: [
    { id: "f1", name: "Bar", parent: null, count: 3 },
    { id: "f2", name: "Python", parent: "f1", count: 2 },
    { id: "f3", name: "Berita", parent: null, count: 1 },
  ],
};
const wrap = (onOpen = vi.fn()) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><BookmarksSection onOpen={onOpen} /></QueryClientProvider>);

beforeEach(() => {
  Object.values(bookmarks).forEach((fn) => fn.mockReset());
  bookmarks.list.mockResolvedValue({ folders: [], items: [] });
  bookmarks.cancel.mockResolvedValue(undefined);
  (window as unknown as { works: unknown }).works = { desktop: { bookmarks } };
});
afterEach(() => {
  cleanup();
  delete (window as unknown as { works?: unknown }).works;
});

describe("BookmarksSection", () => {
  it("tanpa bridge desktop tidak menampilkan apa pun", () => {
    delete (window as unknown as { works?: unknown }).works;
    const { container } = wrap();
    expect(container.firstChild).toBeNull();
  });

  it("pratinjau per folder: hapus centang satu folder, jumlah ikut, impor hanya folder terpilih", async () => {
    bookmarks.pick.mockResolvedValue(PREVIEW);
    bookmarks.commit.mockResolvedValue({ imported: 3, skipped: 3 });
    wrap();
    fireEvent.click(await screen.findByRole("button", { name: /Import browser data/ }));
    expect(await screen.findByRole("button", { name: "Import 6 bookmarks" })).toBeTruthy();
    expect(screen.getByText("2 skipped: not http or https.")).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: "Bar" })); // induk menyeret anak
    expect(await screen.findByRole("button", { name: "Import 1 bookmark" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Import 1 bookmark" }));
    await waitFor(() => expect(bookmarks.commit).toHaveBeenCalledWith({ token: "tok", folders: ["f3"] }));
    expect(await screen.findByText("Imported 3 bookmarks, skipped 3.")).toBeTruthy();
  });

  it("batal: memanggil cancel, tidak commit, kartu hilang", async () => {
    bookmarks.pick.mockResolvedValue(PREVIEW);
    wrap();
    fireEvent.click(await screen.findByRole("button", { name: /Import browser data/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(bookmarks.cancel).toHaveBeenCalled());
    expect(bookmarks.commit).not.toHaveBeenCalled();
    expect(document.querySelector("[data-bookmark-preview]")).toBeNull();
  });

  it("berkas ditolak: pesan galat, tanpa pratinjau", async () => {
    bookmarks.pick.mockResolvedValue({ status: "rejected", reason: "too-large" });
    wrap();
    fireEvent.click(await screen.findByRole("button", { name: /Import browser data/ }));
    expect((await screen.findByRole("alert")).textContent).toContain("larger than 5 MB");
  });

  it("galat simpan: tidak ada yang terimpor", async () => {
    bookmarks.pick.mockResolvedValue(PREVIEW);
    bookmarks.commit.mockRejectedValue(new Error("x"));
    wrap();
    fireEvent.click(await screen.findByRole("button", { name: /Import browser data/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Import 6 bookmarks" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Nothing was imported");
  });

  it("daftar bookmark: judul berbahaya tampil sebagai teks, klik membuka URL, hapus data impor", async () => {
    const evil = "<img src=x onerror=alert(1)><script>alert(2)</script>";
    bookmarks.list.mockResolvedValueOnce({ folders: [{ id: "f1", name: "<b>Bar</b>", parent: null }], items: [{ url: "https://docs.python.org/3/", title: evil, folder: "f1" }] });
    bookmarks.remove.mockResolvedValue({ removed: 1 });
    const onOpen = vi.fn();
    const { container } = wrap(onOpen);
    const item = await screen.findByText(evil);
    expect(container.querySelector("img, script, b")).toBeNull();
    fireEvent.click(item);
    expect(onOpen).toHaveBeenCalledWith("https://docs.python.org/3/");
    bookmarks.list.mockResolvedValue({ folders: [], items: [] });
    fireEvent.click(screen.getByRole("button", { name: "Delete imported data" }));
    await waitFor(() => expect(bookmarks.remove).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText(evil)).toBeNull());
  });
});
