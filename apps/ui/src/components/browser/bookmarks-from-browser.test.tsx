// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BookmarksImport, BookmarksSection } from "./bookmarks-section";

const bookmarks = { pick: vi.fn(), commit: vi.fn(), cancel: vi.fn(), list: vi.fn(), remove: vi.fn(), profiles: vi.fn(), pickProfile: vi.fn() };
const PROFILES = [
  { id: "a1", browser: "chrome", name: "Default" },
  { id: "b2", browser: "firefox", name: "default-release" },
];
const PREVIEW = {
  status: "preview" as const,
  token: "tok",
  fileName: "Chrome · Default",
  browser: "chrome",
  profile: "Default",
  size: 4096,
  total: 4,
  skipped: 1,
  truncated: false,
  folders: [{ id: "f1", name: "Bookmarks bar", parent: null, count: 4 }],
};
const wrap = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><><BookmarksImport /><BookmarksSection onOpen={vi.fn()} /></></QueryClientProvider>);

beforeEach(() => {
  for (const fn of Object.values(bookmarks)) fn.mockReset();
  bookmarks.list.mockResolvedValue({ folders: [], items: [] });
  bookmarks.profiles.mockResolvedValue(PROFILES);
  (window as unknown as { works: unknown }).works = { desktop: { bookmarks } };
});
afterEach(() => {
  cleanup();
  delete (window as unknown as { works?: unknown }).works;
});

const openProfiles = async () => {
  wrap();
  fireEvent.click(await screen.findByText("Import…"));
  fireEvent.click(await screen.findByText("Choose browser"));
  await screen.findByText("Profiles on this Windows account");
};

describe("BookmarksSection: dari browser (34.14c)", () => {
  it("pilihan sumber: dari berkas memanggil pick", async () => {
    bookmarks.pick.mockResolvedValue({ status: "cancelled" });
    wrap();
    fireEvent.click(await screen.findByText("Import…"));
    expect(screen.getByText("Where are the bookmarks?")).toBeTruthy();
    fireEvent.click(screen.getByText("Choose file"));
    await waitFor(() => expect(bookmarks.pick).toHaveBeenCalled());
    expect(bookmarks.pickProfile).not.toHaveBeenCalled();
  });

  it("daftar profil: logo Chrome dan Firefox, tanpa path", async () => {
    await openProfiles();
    expect(document.querySelectorAll("[data-bookmark-profile] svg").length).toBe(2);
    expect(document.querySelector('[data-bookmark-profile="firefox"]')?.textContent).toContain("Firefox");
    expect(document.body.textContent).not.toMatch(/[A-Z]:\\/);
    expect(bookmarks.pickProfile).not.toHaveBeenCalled();
  });

  it("pilih profil: menunggu Windows, lalu pratinjau browser dan impor", async () => {
    let release: (v: unknown) => void = () => undefined;
    bookmarks.pickProfile.mockReturnValue(new Promise((resolve) => (release = resolve)));
    bookmarks.commit.mockResolvedValue({ imported: 4, skipped: 1 });
    await openProfiles();
    fireEvent.click(screen.getAllByText("Choose")[0]);
    expect(await screen.findByText(/Waiting for Windows/)).toBeTruthy();
    expect(bookmarks.pickProfile).toHaveBeenCalledWith({ id: "a1" });
    release(PREVIEW);
    expect(await screen.findByText("Chrome · Default")).toBeTruthy();
    expect(screen.getByText(/The temporary copy was already deleted/)).toBeTruthy();
    fireEvent.click(screen.getByText("Import 4 bookmarks"));
    await waitFor(() => expect(bookmarks.commit).toHaveBeenCalledWith({ token: "tok", folders: ["f1"] }));
    expect(await screen.findByText("Imported 4 bookmarks, skipped 1.")).toBeTruthy();
  });

  it.each([
    ["os-denied", /did not confirm it's you/],
    ["locked", /Close that browser completely/],
  ])("galat %s: pesan jelas, Try again memanggil ulang", async (reason, text) => {
    bookmarks.pickProfile.mockResolvedValueOnce({ status: "error", reason }).mockResolvedValueOnce({ status: "error", reason });
    await openProfiles();
    fireEvent.click(screen.getAllByText("Choose")[0]);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(text);
    fireEvent.click(screen.getByText("Try again"));
    await waitFor(() => expect(bookmarks.pickProfile).toHaveBeenCalledTimes(2));
  });

  it("batal saat menunggu: memanggil cancel dan menutup kartu", async () => {
    bookmarks.pickProfile.mockReturnValue(new Promise(() => undefined));
    await openProfiles();
    fireEvent.click(screen.getAllByText("Choose")[0]);
    await screen.findByText(/Waiting for Windows/);
    fireEvent.click(screen.getByText("Cancel"));
    expect(bookmarks.cancel).toHaveBeenCalled();
    expect(screen.queryByText(/Waiting for Windows/)).toBeNull();
  });

  it("tanpa profil terdeteksi: pesan kosong", async () => {
    bookmarks.profiles.mockResolvedValue([]);
    wrap();
    fireEvent.click(await screen.findByText("Import…"));
    fireEvent.click(await screen.findByText("Choose browser"));
    expect(await screen.findByText(/No browser profiles with bookmarks were found/)).toBeTruthy();
  });
});
