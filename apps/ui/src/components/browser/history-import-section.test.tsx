// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HistoryImportSection } from "./history-import-section";

const api = { profiles: vi.fn(), pickProfile: vi.fn(), commit: vi.fn(), cancel: vi.fn(), status: vi.fn(), remove: vi.fn() };
const PROFILES = [
  { id: "a1", browser: "chrome", name: "Default" },
  { id: "b2", browser: "firefox", name: "default-release" },
];
const PREVIEW = { status: "preview" as const, token: "tok", browser: "chrome", profile: "Default", size: 4096, total: 1234, skipped: 3, truncated: false, limit: 2000, stored: false };
const wrap = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><HistoryImportSection /></QueryClientProvider>);

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset();
  api.profiles.mockResolvedValue(PROFILES);
  api.status.mockResolvedValue({ imported: false });
  (window as unknown as { works: unknown }).works = { desktop: { historyImport: api } };
});
afterEach(() => {
  cleanup();
  delete (window as unknown as { works?: unknown }).works;
});

const openProfiles = async () => {
  wrap();
  fireEvent.click(await screen.findByText("Import history from a browser"));
  await screen.findByText("Profiles on this Windows account");
};

describe("HistoryImportSection (34.14d)", () => {
  it("tanpa jembatan desktop: tidak merender apa pun", () => {
    delete (window as unknown as { works?: unknown }).works;
    const { container } = wrap();
    expect(container.innerHTML).toBe("");
  });

  it("daftar profil: logo, tanpa path, belum membaca apa pun", async () => {
    await openProfiles();
    expect(document.querySelectorAll("[data-history-profile] svg").length).toBe(2);
    expect(document.body.textContent).not.toMatch(/[A-Z]:\\/);
    expect(api.pickProfile).not.toHaveBeenCalled();
  });

  it("pilih profil: menunggu Windows, pratinjau tanpa URL, impor, hasil", async () => {
    let release: (v: unknown) => void = () => undefined;
    api.pickProfile.mockReturnValue(new Promise((resolve) => (release = resolve)));
    api.commit.mockResolvedValue({ imported: 1234, skipped: 3 });
    await openProfiles();
    fireEvent.click(screen.getAllByText("Choose")[0]);
    expect(await screen.findByText(/Waiting for Windows/)).toBeTruthy();
    expect(api.pickProfile).toHaveBeenCalledWith({ id: "a1" });
    expect(api.commit).not.toHaveBeenCalled();
    release(PREVIEW);
    expect(await screen.findByText(/1,234 history entries/)).toBeTruthy();
    expect(screen.getByText(/Query strings and fragments are removed/)).toBeTruthy();
    expect(screen.getByText(/3 skipped: not http or https/)).toBeTruthy();
    fireEvent.click(screen.getByText("Import 1,234 entries"));
    await waitFor(() => expect(api.commit).toHaveBeenCalledWith({ token: "tok" }));
    expect(await screen.findByText("Imported 1,234 history entries, skipped 3.")).toBeTruthy();
  });

  it.each([
    ["os-denied", /did not confirm it's you/],
    ["locked", /Close that browser completely/],
  ])("galat %s: pesan jelas, Try again memanggil ulang", async (reason, text) => {
    api.pickProfile.mockResolvedValue({ status: "error", reason });
    await openProfiles();
    fireEvent.click(screen.getAllByText("Choose")[0]);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(text);
    fireEvent.click(screen.getByText("Try again"));
    await waitFor(() => expect(api.pickProfile).toHaveBeenCalledTimes(2));
  });

  it("batal saat menunggu: memanggil cancel dan menutup kartu", async () => {
    api.pickProfile.mockReturnValue(new Promise(() => undefined));
    await openProfiles();
    fireEvent.click(screen.getAllByText("Choose")[0]);
    await screen.findByText(/Waiting for Windows/);
    fireEvent.click(screen.getByText("Cancel"));
    expect(api.cancel).toHaveBeenCalled();
    expect(screen.queryByText(/Waiting for Windows/)).toBeNull();
  });

  it("Delete imported data: tampil bila ada impor, memanggil remove", async () => {
    api.status.mockResolvedValue({ imported: true });
    api.remove.mockResolvedValue({ removed: 5 });
    wrap();
    fireEvent.click(await screen.findByText("Delete imported data"));
    await waitFor(() => expect(api.remove).toHaveBeenCalled());
    expect(await screen.findByText("Imported history deleted.")).toBeTruthy();
  });

  it("tanpa profil terdeteksi: pesan kosong", async () => {
    api.profiles.mockResolvedValue([]);
    wrap();
    fireEvent.click(await screen.findByText("Import history from a browser"));
    expect(await screen.findByText(/No browser profiles with history were found/)).toBeTruthy();
  });
});
